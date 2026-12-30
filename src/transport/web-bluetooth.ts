import { OPTIONAL_SERVICES } from '../protocol/prime/messages'
import { DISCOVERY_SERVICES } from '../protocol/lego-services'
import type { DiscoveredCharacteristic, HubTransport } from './types'
import { TransportError } from './types'

/** Нормализуем UUID к нижнему регистру: Chrome возвращает их именно так. */
const key = (uuid: string) => uuid.toLowerCase()

/**
 * Чем один хаб отличается от другого на уровне GATT.
 *
 * Транспорт стал настраиваемым, когда к WeDo 2.0 добавился SPIKE Prime:
 * у них разные сервисы, разные имена в эфире и разный способ записи. Всё
 * остальное — очередь операций, обход характеристик, переподключение —
 * у них общее, и второй копии этого кода не нужно.
 */
export interface WebBluetoothOptions {
  /** Имя в эфире, по префиксу которого предлагаем хаб в диалоге выбора. */
  namePrefix?: string
  /** Всё, к чему полезем: без этого getPrimaryService бросит SecurityError. */
  services: BluetoothServiceUUID[]
  /**
   * Писать без подтверждения даже туда, где характеристика умеет и с ним.
   * SPIKE Prime требует именно write-without-response; WeDo всё равно.
   */
  withoutResponse?: boolean
  /**
   * Показать в диалоге все устройства подряд, а не только подходящие фильтру.
   * Режим разведки: когда список пуст, по нему не отличить «хаб не рекламирует
   * нужный сервис» от «Chrome вообще не видит Bluetooth».
   */
  acceptAll?: boolean
}

/**
 * Умолчание — SPIKE Prime.
 *
 * Префикса имени нет: у Prime имя задаёт хозяин хаба, опоры в нём никакой.
 * Ищем по сервису — он лежит в рекламе. Пишем только без подтверждения, так
 * требует протокол. Список сервисов длиннее фильтра: фильтр стоит по первому,
 * остальные нужны, чтобы в дампе GATT было видно хаб на чужой прошивке.
 */
const PRIME: WebBluetoothOptions = {
  services: [...OPTIONAL_SERVICES, ...DISCOVERY_SERVICES.filter((uuid) => uuid !== OPTIONAL_SERVICES[0])],
  withoutResponse: true,
}

/**
 * Web Bluetooth поверх Chrome. Нужен HTTPS или localhost и жест пользователя
 * на requestDevice — из консоли просто так не вызвать.
 */
export class WebBluetoothTransport implements HubTransport {
  private device: BluetoothDevice | null = null
  private server: BluetoothRemoteGATTServer | null = null
  private chars = new Map<string, BluetoothRemoteGATTCharacteristic>()
  private services = new Map<string, string>()
  private disconnectHandlers: Array<() => void> = []
  private options: WebBluetoothOptions
  /**
   * GATT не терпит двух операций одновременно: вторая падает с
   * «GATT operation already in progress». Выстраиваем всё в одну очередь.
   */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(options: WebBluetoothOptions = PRIME) {
    this.options = options
  }

  /** Разведка: следующий connect() покажет все устройства, а не только наши. */
  scanEverything(on: boolean): void {
    this.options = { ...this.options, acceptAll: on }
  }

  get connected(): boolean {
    return this.server?.connected ?? false
  }

  get deviceName(): string | null {
    return this.device?.name ?? null
  }

  async connect(): Promise<void> {
    if (!navigator.bluetooth) {
      throw new TransportError(
        'В этом браузере нет Web Bluetooth. Нужен Chrome или Edge на десктопе, в Safari его не будет.',
      )
    }

    // Фильтруем по имени и по сервису сразу: часть хабов переименована детьми.
    // Все сервисы, к которым потом полезем, обязаны быть в optionalServices,
    // иначе getPrimaryService бросит SecurityError, а выглядит это как «хаб молчит».
    if (this.options.acceptAll) {
      // Фильтров нет вовсе: показываем всё, что в эфире. Сервисы всё равно
      // обязаны быть перечислены — иначе Chrome их потом не отдаст.
      this.device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: this.options.services,
      })
    } else {
      const filters: BluetoothLEScanFilter[] = [{ services: [this.options.services[0]!] }]
      if (this.options.namePrefix) filters.unshift({ namePrefix: this.options.namePrefix })

      this.device = await navigator.bluetooth.requestDevice({
        filters,
        optionalServices: this.options.services,
      })
    }

    this.device.addEventListener('gattserverdisconnected', this.handleDisconnect)

    const server = await this.device.gatt?.connect()
    if (!server) throw new TransportError('GATT-сервер недоступен')
    this.server = server

    await this.discover()
  }

  /**
   * Обходим всё, что хаб отдаёт, и складываем характеристики в плоскую карту.
   * Так вызывающему коду не надо помнить, что 1560 лежит в 4f0e, а 1527 в 1523,
   * и заодно на первом запуске видно реальный состав прошивки.
   */
  private async discover(): Promise<void> {
    this.chars.clear()
    this.services.clear()
    const services = await this.server!.getPrimaryServices()
    for (const service of services) {
      let list: BluetoothRemoteGATTCharacteristic[]
      try {
        list = await service.getCharacteristics()
      } catch {
        continue // сервис без доступных характеристик, пропускаем
      }
      for (const ch of list) {
        this.chars.set(key(ch.uuid), ch)
        this.services.set(key(ch.uuid), key(service.uuid))
      }
    }
    if (this.chars.size === 0) {
      throw new TransportError('Хаб подключился, но не отдал ни одной характеристики')
    }
  }

  /** Что реально нашлось на хабе. Для лога первого запуска и для отладки прошивок. */
  describe(): DiscoveredCharacteristic[] {
    return [...this.chars.entries()].map(([uuid, ch]) => ({
      service: this.services.get(uuid) ?? '?',
      characteristic: uuid,
      properties: Object.entries(ch.properties)
        .filter(([, on]) => on)
        .map(([name]) => name),
    }))
  }

  has(characteristic: string): boolean {
    return this.chars.has(key(characteristic))
  }

  private require(characteristic: string): BluetoothRemoteGATTCharacteristic {
    const ch = this.chars.get(key(characteristic))
    if (!ch) throw new TransportError(`Характеристика ${characteristic} у этого хаба не найдена`)
    return ch
  }

  /** Все обращения к GATT идут через один хвост промисов. */
  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    const next = this.queue.then(op, op)
    this.queue = next.catch(() => undefined)
    return next
  }

  write(characteristic: string, data: Uint8Array): Promise<void> {
    return this.enqueue(async () => {
      const ch = this.require(characteristic)
      const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
      const noResponse = this.options.withoutResponse && ch.properties.writeWithoutResponse
      if (ch.properties.write && !noResponse) await ch.writeValueWithResponse(buffer)
      else await ch.writeValueWithoutResponse(buffer)
    })
  }

  read(characteristic: string): Promise<DataView> {
    return this.enqueue(() => this.require(characteristic).readValue())
  }

  subscribe(characteristic: string, cb: (data: DataView) => void): Promise<void> {
    return this.enqueue(async () => {
      const ch = this.require(characteristic)
      ch.addEventListener('characteristicvaluechanged', (event) => {
        const value = (event.target as BluetoothRemoteGATTCharacteristic).value
        if (value) cb(value)
      })
      await ch.startNotifications()
    })
  }

  async disconnect(): Promise<void> {
    this.device?.removeEventListener('gattserverdisconnected', this.handleDisconnect)
    if (this.server?.connected) this.server.disconnect()
    this.reset()
    this.disconnectHandlers.forEach((cb) => cb())
  }

  /** Переподключение к уже разрешённому устройству, без нового диалога выбора. */
  async reconnect(): Promise<void> {
    if (!this.device) throw new TransportError('Нечего переподключать: устройство ещё не выбирали')
    const server = await this.device.gatt?.connect()
    if (!server) throw new TransportError('GATT-сервер недоступен')
    this.server = server
    await this.discover()
  }

  onDisconnected(cb: () => void): void {
    this.disconnectHandlers.push(cb)
  }

  private handleDisconnect = () => {
    this.reset()
    this.disconnectHandlers.forEach((cb) => cb())
  }

  private reset(): void {
    this.server = null
    this.chars.clear()
    this.services.clear()
    this.queue = Promise.resolve()
  }
}
