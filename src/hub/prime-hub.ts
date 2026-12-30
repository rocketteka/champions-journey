import { FrameReader, pack } from '../protocol/prime/cobs'
import {
  CHAR_RX,
  CHAR_TX,
  MessageId,
  ProgramAction,
  clearSlotRequest,
  crc32,
  deviceLabel,
  deviceNotificationRequest,
  deviceUuidRequest,
  getHubNameRequest,
  infoRequest,
  parseMessage,
  portLetter,
  programFlowRequest,
  startFileUploadRequest,
  toHex,
  transferChunkRequest,
  tunnelMessage,
  type DeviceState,
  type PrimeMessage,
} from '../protocol/prime/messages'
import { SERVICE_NAMES } from '../protocol/lego-services'
import type { HubTransport } from '../transport/types'
import { WebBluetoothTransport } from '../transport/web-bluetooth'

/** Что воткнуто в порт прямо сейчас. */
export interface AttachedDevice {
  port: number
  /** 'A'..'F' — так порт подписан на самом хабе, цифрами его никто не зовёт. */
  letter: string
  kind: DeviceState['kind']
  name: string
  state: DeviceState
}

export type PrimeEvents = {
  status: (state: 'disconnected' | 'connecting' | 'connected' | 'reconnecting') => void
  ports: (ports: AttachedDevice[]) => void
  battery: (percent: number) => void
  /** Ориентация хаба: наклон и грань, которая смотрит вверх. */
  imu: (state: Extract<DeviceState, { kind: 'imu' }>) => void
  /** print() из программы на хабе. Единственный способ узнать, что там внутри. */
  console: (text: string) => void
  program: (running: boolean) => void
  log: (line: string) => void
}

/** Слот, в котором живёт наша программа. Двадцать слотов, 0-19. */
export const DEFAULT_SLOT = 0

/**
 * Хаб SPIKE Prime целиком.
 *
 * Устроен принципиально иначе, чем SmartHub для WeDo, и это не наш выбор.
 * У WeDo есть характеристика Output Command: пишешь в неё байты — мотор
 * крутится. У Prime такой команды нет вообще: официальный протокол умеет
 * рассказывать про датчики, заливать файлы и запускать программы, а моторы
 * крутит программа, которая лежит на самом хабе.
 *
 * Отсюда два следствия, которые видно снаружи:
 *
 * 1. Датчики читаются даром и сразу — DeviceNotification идёт сам, без всякой
 *    программы. Их даже настраивать не надо, в отличие от WeDo, где датчик
 *    молчит, пока ему не записан режим.
 * 2. Любое движение — это залить программу и запустить её. Секунда на заливку,
 *    дальше хаб работает сам. Живой «пульт» — отдельная история, см.
 *    docs/SPIKE-PRIME.md.
 */
export class PrimeHub {
  readonly transport: HubTransport

  private reader = new FrameReader()
  private waiters: Array<{ id: number; resolve: (m: PrimeMessage) => void; reject: (e: Error) => void; timer: number }> = []
  private devices = new Map<number, AttachedDevice>()
  private batteryPercent: number | null = null
  private info: Extract<PrimeMessage, { kind: 'info' }> | null = null
  private hubName: string | null = null
  private running = false
  private intentionalDisconnect = false
  /**
   * До ответа на InfoRequest размер пакета неизвестен, а писать уже надо.
   * 20 байт — минимум, который обязан принять любой BLE-стек (MTU 23 минус
   * три служебных). Заведомо мало и заведомо работает.
   */
  private maxPacketSize = 20
  private maxChunkSize = 512

  private listeners: { [K in keyof PrimeEvents]: Set<PrimeEvents[K]> } = {
    status: new Set(), ports: new Set(), battery: new Set(), imu: new Set(),
    console: new Set(), program: new Set(), log: new Set(),
  }

  // Умолчание транспорта — браузерное. На iPad вместо него приезжает
  // NativeBridgeTransport: настроены они одинаково, см. web-bluetooth.ts.
  constructor(transport: HubTransport = new WebBluetoothTransport()) {
    this.transport = transport
    transport.onDisconnected(() => this.handleDisconnect())
  }

  on<K extends keyof PrimeEvents>(event: K, cb: PrimeEvents[K]): () => void {
    this.listeners[event].add(cb)
    return () => this.listeners[event].delete(cb)
  }

  private emit<K extends keyof PrimeEvents>(event: K, ...args: Parameters<PrimeEvents[K]>): void {
    for (const cb of this.listeners[event]) (cb as (...a: unknown[]) => void)(...args)
  }

  private log(line: string): void {
    console.log(`[prime] ${line}`)
    this.emit('log', line)
  }

  get connected(): boolean { return this.transport.connected }
  get name(): string | null { return this.hubName ?? this.transport.deviceName }
  get batteryLevel(): number | null { return this.batteryPercent }
  get firmware(): string | null { return this.info?.firmware ?? null }
  get programRunning(): boolean { return this.running }
  get ports(): AttachedDevice[] { return [...this.devices.values()].sort((a, b) => a.port - b.port) }

  // ---------------------------------------------------------- подключение

  async connect(): Promise<void> {
    this.intentionalDisconnect = false
    this.emit('status', 'connecting')
    try {
      await this.transport.connect()
      await this.setup()
      this.emit('status', 'connected')
      this.log(`подключён: ${this.name ?? 'без имени'}`)
    } catch (error) {
      // Рукопожатие могло упасть уже после того, как GATT поднялся: не тот хаб,
      // старая прошивка. Транспорт в этом случае надо закрыть руками, иначе
      // устройство останется занятым и следующая попытка будет странной.
      await this.transport.disconnect().catch(() => undefined)
      this.emit('status', 'disconnected')
      throw error
    }
  }

  /** Подписка, рукопожатие и запуск телеметрии. Повторяется после обрыва. */
  private async setup(intervalMs = 100): Promise<void> {
    this.reader.reset()

    // Состав GATT — первым делом и всегда, ещё до рукопожатия. Если выбран не
    // тот хаб или прошивка старая, дальше всё упадёт, и единственное, что
    // скажет почему, — вот этот список.
    const found = this.transport.describe?.() ?? []
    for (const service of new Set(found.map((c) => c.service))) {
      const known = SERVICE_NAMES[service]
      this.log(`сервис ${service}${known ? ` — ${known}` : ''}`)
    }
    if (!this.transport.has(CHAR_TX)) {
      throw new Error(
        'У этого устройства нет характеристики SPIKE Prime (fd02...0002). ' +
          'Либо выбран не тот хаб, либо на нём прошивка 1.x или 2.x — смотри сервисы в логе выше.',
      )
    }

    await this.transport.subscribe(CHAR_TX, (data) => this.receive(data))

    // InfoRequest — обязательно первым: до его ответа мы не знаем, какими
    // кусками нам разрешено писать, и большая заливка уйдёт в никуда.
    const info = await this.request(infoRequest(), MessageId.INFO_RESPONSE)
    if (info.kind !== 'info') throw new Error('хаб ответил на InfoRequest чем-то не тем')
    this.info = info
    this.maxPacketSize = info.maxPacketSize
    this.maxChunkSize = info.maxChunkSize
    this.log(`прошивка ${info.firmware}, RPC ${info.rpc}, пакет ${info.maxPacketSize}, чанк ${info.maxChunkSize}`)

    try {
      const named = await this.request(getHubNameRequest(), MessageId.GET_HUB_NAME_RESPONSE)
      if (named.kind === 'hubName' && named.name) {
        this.hubName = named.name
        this.log(`имя хаба: ${named.name}`)
      }
    } catch {
      // Имя — украшение. Не отдал, ну и ладно.
    }

    await this.request(deviceNotificationRequest(intervalMs), MessageId.DEVICE_NOTIFICATION_RESPONSE)
    this.log(`телеметрия каждые ${intervalMs} мс`)
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true
    await this.stopProgram().catch(() => undefined)
    await this.transport.disconnect()
  }

  private handleDisconnect(): void {
    this.devices.clear()
    this.batteryPercent = null
    this.running = false
    this.reader.reset()
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.timer)
      w.reject(new Error('связь с хабом оборвалась'))
    }
    this.emit('ports', [])
    if (this.intentionalDisconnect) {
      this.emit('status', 'disconnected')
      this.log('отключён')
      return
    }
    this.log('связь оборвалась, пробую вернуться')
    this.emit('status', 'reconnecting')
    void this.tryReconnect()
  }

  private async tryReconnect(attempt = 1): Promise<void> {
    const maxAttempts = 5
    if (this.intentionalDisconnect) return
    await new Promise((resolve) => setTimeout(resolve, Math.min(500 * attempt, 3000)))
    if (this.intentionalDisconnect) return
    try {
      const again = this.transport.reconnect?.bind(this.transport)
      if (!again) throw new Error('этот транспорт не умеет переподключаться')
      await again()
      await this.setup()
      this.emit('status', 'connected')
      this.log('связь восстановлена')
    } catch {
      if (attempt >= maxAttempts) {
        this.emit('status', 'disconnected')
        this.log('переподключиться не вышло, жми «Подключить»')
        return
      }
      await this.tryReconnect(attempt + 1)
    }
  }

  // ------------------------------------------------------------- обмен

  /**
   * Отправка одного сообщения.
   *
   * Кадр режется на куски по maxPacketSize, потому что на той стороне стоит
   * ограничение на размер одной записи, а не на размер сообщения: хаб склеит
   * куски сам по завершающему 0x02. Резать надо обязательно — программа на
   * пару килобайт в один пакет не влезает никогда.
   */
  private async send(message: Uint8Array): Promise<void> {
    const frame = pack(message)
    for (let offset = 0; offset < frame.length; offset += this.maxPacketSize) {
      await this.transport.write(CHAR_RX, frame.subarray(offset, offset + this.maxPacketSize))
    }
  }

  /** Отправить и дождаться ответа с нужным идентификатором. */
  private request(message: Uint8Array, expect: number, timeoutMs = 5000): Promise<PrimeMessage> {
    return new Promise<PrimeMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.timer !== timer)
        reject(new Error(`хаб не ответил на 0x${message[0]?.toString(16)} за ${timeoutMs} мс`))
      }, timeoutMs) as unknown as number
      this.waiters.push({ id: expect, resolve, reject, timer })
      void this.send(message).catch((error) => {
        clearTimeout(timer)
        this.waiters = this.waiters.filter((w) => w.timer !== timer)
        reject(error)
      })
    })
  }

  /** Нотификация с хаба: собираем кадры и разбираем каждый. */
  private receive(data: DataView): void {
    for (const raw of this.reader.push(data)) {
      // Кривой кадр не должен ронять сессию: логируем и живём дальше.
      let message: PrimeMessage
      try {
        message = parseMessage(raw)
      } catch (error) {
        this.log(`кадр не разобрался (${String(error)}): ${toHex(raw)}`)
        message = { kind: 'unknown', id: raw[0] ?? -1, raw }
      }
      this.dispatch(message, raw)
    }
  }

  private dispatch(message: PrimeMessage, raw: Uint8Array): void {
    // Сначала ждущие: ответ на запрос никого больше не касается.
    const id = raw[0]
    const index = this.waiters.findIndex((w) => w.id === id)
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1)
      clearTimeout(waiter!.timer)
      waiter!.resolve(message)
      return
    }

    switch (message.kind) {
      case 'devices':
        this.applyDeviceStates(message.states)
        break
      case 'console':
        // Хаб шлёт строку как есть, без перевода строки в конце.
        this.emit('console', message.text)
        break
      case 'programFlow':
        this.running = message.running
        this.emit('program', message.running)
        this.log(message.running ? 'программа пошла' : 'программа встала')
        break
      case 'unknown':
        this.log(`непонятное сообщение: ${toHex(message.raw)}`)
        break
      default:
        break
    }
  }

  /**
   * Хаб присылает полный срез: всё, что воткнуто, в каждой пачке.
   * Поэтому карту портов не правим по кусочкам, а собираем заново — иначе
   * выдернутый датчик остался бы висеть в списке навсегда.
   */
  private applyDeviceStates(states: DeviceState[]): void {
    const next = new Map<number, AttachedDevice>()
    for (const state of states) {
      if (state.kind === 'battery') {
        if (state.percent !== this.batteryPercent) {
          this.batteryPercent = state.percent
          this.emit('battery', state.percent)
        }
        continue
      }
      if (state.kind === 'imu') { this.emit('imu', state); continue }
      if (state.kind === 'matrix5x5') continue // экран хаба, не порт
      next.set(state.port, {
        port: state.port,
        letter: portLetter(state.port),
        kind: state.kind,
        name: deviceLabel(state),
        state,
      })
    }

    const before = [...this.devices.keys()].sort().join(',')
    const after = [...next.keys()].sort().join(',')
    this.devices = next
    // Событие «порты» — только когда состав действительно изменился: телеметрия
    // приходит десять раз в секунду, и перерисовывать по ней список нечего.
    if (before !== after) {
      for (const d of next.values()) this.log(`порт ${d.letter}: ${d.name}`)
      this.emit('ports', this.ports)
    }
  }

  /** Последнее состояние порта. */
  device(port: number): AttachedDevice | undefined {
    return this.devices.get(port)
  }

  /** Первый порт, где сидит устройство такого рода. */
  findPort(kind: DeviceState['kind']): number | null {
    for (const d of this.devices.values()) if (d.kind === kind) return d.port
    return null
  }

  // --------------------------------------------------------- программы

  /**
   * Залить файл в слот. Имя видно в приложении LEGO, слот — номер ячейки.
   *
   * CRC накопительный и считается с выравниванием по четыре байта: хаб делает
   * так же, и на невыровненных данных не сойдётся. Ошибка выглядит как NACK
   * на первый же чанк и ничего про причину не говорит.
   */
  async upload(source: string, slot = DEFAULT_SLOT, name = 'program.py'): Promise<void> {
    const data = new TextEncoder().encode(source)
    const start = await this.request(startFileUploadRequest(name, slot, crc32(data)), MessageId.START_FILE_UPLOAD_RESPONSE)
    if (start.kind === 'status' && !start.ok) throw new Error('хаб отказался принимать файл')

    let runningCrc = 0
    for (let offset = 0; offset < data.length; offset += this.maxChunkSize) {
      const chunk = data.subarray(offset, offset + this.maxChunkSize)
      runningCrc = crc32(chunk, runningCrc)
      const ack = await this.request(transferChunkRequest(runningCrc, chunk), MessageId.TRANSFER_CHUNK_RESPONSE, 10000)
      if (ack.kind === 'status' && !ack.ok) {
        throw new Error(`хаб отверг кусок на ${offset} байте: не сошлась CRC`)
      }
    }
    this.log(`залито ${data.length} байт в слот ${slot}`)
  }

  async startProgram(slot = DEFAULT_SLOT): Promise<void> {
    await this.request(programFlowRequest(ProgramAction.START, slot), MessageId.PROGRAM_FLOW_RESPONSE)
  }

  async stopProgram(slot = DEFAULT_SLOT): Promise<void> {
    await this.request(programFlowRequest(ProgramAction.STOP, slot), MessageId.PROGRAM_FLOW_RESPONSE)
  }

  async clearSlot(slot = DEFAULT_SLOT): Promise<void> {
    await this.request(clearSlotRequest(slot), MessageId.CLEAR_SLOT_RESPONSE)
  }

  /** Залить и сразу запустить. Обычный путь «ребёнок нажал „Запустить“». */
  async run(source: string, slot = DEFAULT_SLOT, name = 'program.py'): Promise<void> {
    await this.upload(source, slot, name)
    await this.startProgram(slot)
  }

  /**
   * Произвольные байты в сторону программы, которая крутится на хабе.
   * Ответа на это сообщение нет — ни ACK, ни эха, поэтому и ждать нечего.
   */
  async tunnel(payload: Uint8Array | string): Promise<void> {
    const data = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload
    await this.send(tunnelMessage(data))
  }

  /** Всё встало: программа снята, моторы обесточены вместе с ней. */
  async stopAll(): Promise<void> {
    if (!this.connected) return
    await this.stopProgram().catch(() => undefined)
  }

  /**
   * Всё, что хаб про себя рассказал, одним текстом.
   * Нужно, чтобы снимать состояние с чужой машины без девтулзов.
   */
  async diagnostics(): Promise<string> {
    const lines: string[] = []
    lines.push(`хаб: ${this.name ?? 'без имени'}`)
    lines.push(`прошивка: ${this.info?.firmware ?? 'не отдал'} (RPC ${this.info?.rpc ?? '?'})`)
    lines.push(`заряд: ${this.batteryPercent ?? '?'}%`)
    lines.push(`пакет ${this.maxPacketSize} байт, чанк ${this.maxChunkSize} байт`)
    try {
      const uuid = await this.request(deviceUuidRequest(), MessageId.DEVICE_UUID_RESPONSE, 2000)
      if (uuid.kind === 'deviceUuid') lines.push(`uuid: ${uuid.uuid}`)
    } catch {
      lines.push('uuid: не ответил')
    }
    lines.push('')
    lines.push('порты:')
    if (this.ports.length === 0) lines.push('  пусто')
    for (const d of this.ports) lines.push(`  ${d.letter}: ${d.name} — ${describeState(d.state)}`)
    lines.push('')
    lines.push('характеристики, найденные на хабе:')
    for (const c of this.transport.describe?.() ?? []) {
      lines.push(`  ${c.service} / ${c.characteristic} [${c.properties.join(', ')}]`)
    }
    return lines.join('\n')
  }
}

/** Человеческое описание состояния порта — для диагностики и для бенча. */
export function describeState(state: DeviceState): string {
  switch (state.kind) {
    case 'motor':
      return `угол ${state.absolutePosition}°, счётчик ${state.position}, скорость ${state.speed}`
    case 'force':
      return `${state.value}%${state.pressed ? ', нажат' : ''}`
    case 'color':
      return `цвет ${state.color}, rgb ${state.r}/${state.g}/${state.b}`
    case 'distance':
      return state.distance < 0 ? 'пусто' : `${state.distance} мм`
    case 'matrix3x3':
      return state.pixels.join(',')
    case 'battery':
      return `${state.percent}%`
    case 'imu':
      return `рыскание ${state.yaw}, тангаж ${state.pitch}, крен ${state.roll}`
    case 'matrix5x5':
      return state.pixels.join(',')
  }
}
