import type { DiscoveredCharacteristic, HubTransport } from './types'
import { TransportError } from './types'
import { OPTIONAL_SERVICES } from '../protocol/prime/messages'
import { DISCOVERY_SERVICES } from '../protocol/lego-services'

/**
 * Транспорт для iPad и iPhone.
 *
 * Web Bluetooth в Safari нет и не будет — Apple заявила, что реализовывать не
 * собирается. Зато нативному коду CoreBluetooth доступен полностью, ровно как
 * родному приложению WeDo. Поэтому редактор целиком живёт в WKWebView, а вниз,
 * к железу, ходит через мост: JS зовёт Swift, Swift говорит с хабом.
 *
 * Меняется только этот файл. Мотор, датчики, блоки и уроки ничего не знают.
 *
 * Какой именно хаб искать, Swift не решает: список сервисов, префикс имени и
 * способ записи приезжают отсюда, из TypeScript. Так добавление SPIKE Prime
 * не потребовало ни строчки в Swift, кроме чтения этих трёх полей, и не может
 * разъехаться с браузерной версией — источник один.
 */

/** Ответ моста. Swift кладёт сюда либо data, либо error. */
interface BridgeReply {
  error?: string
  name?: string
  value?: string
  found?: DiscoveredCharacteristic[]
}

/** Чем один хаб отличается от другого. Совпадает по смыслу с WebBluetoothOptions. */
export interface NativeBridgeOptions {
  namePrefix?: string
  services: string[]
  withoutResponse?: boolean
}

/** Умолчание — SPIKE Prime, ровно как в браузерном транспорте. */
const PRIME: NativeBridgeOptions = {
  services: [...OPTIONAL_SERVICES, ...DISCOVERY_SERVICES.filter((uuid) => uuid !== OPTIONAL_SERVICES[0])] as string[],
  withoutResponse: true,
}

const key = (uuid: string) => uuid.toLowerCase()

function decode(base64: string): DataView {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new DataView(bytes.buffer)
}

function encode(data: Uint8Array): string {
  let binary = ''
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Есть ли под нами нативная оболочка. По этому же признаку main.ts выбирает транспорт. */
export function hasNativeBridge(): boolean {
  return typeof window.webkit?.messageHandlers?.robolabHub?.postMessage === 'function'
}

export class NativeBridgeTransport implements HubTransport {
  private name: string | null = null
  private online = false
  private found: DiscoveredCharacteristic[] = []
  private available = new Set<string>()
  private listeners = new Map<string, Array<(data: DataView) => void>>()
  private disconnectHandlers: Array<() => void> = []
  private options: NativeBridgeOptions
  private writeQueue: Promise<unknown> = Promise.resolve()
  private connectionEpoch = 0

  constructor(options: NativeBridgeOptions = PRIME) {
    this.options = options
    // Мост живёт дольше транспорта: вешаем приём один раз и навсегда.
    window.__robolabHub = {
      onNotify: (characteristic, base64) => {
        const cbs = this.listeners.get(key(characteristic))
        if (!cbs) return
        const view = decode(base64)
        for (const cb of cbs) cb(view)
      },
      onDisconnected: () => {
        this.online = false
        this.connectionEpoch++
        this.writeQueue = Promise.resolve()
        this.listeners.clear()
        for (const cb of this.disconnectHandlers) cb()
      },
    }
  }

  get connected(): boolean {
    return this.online
  }

  get deviceName(): string | null {
    return this.name
  }

  private async call(method: string, args: Record<string, unknown> = {}): Promise<BridgeReply> {
    const handler = window.webkit?.messageHandlers?.robolabHub
    if (!handler) throw new TransportError('нативный мост недоступен: приложение собрано неправильно')

    let reply: BridgeReply
    try {
      reply = (await handler.postMessage({ method, ...args })) as BridgeReply
    } catch (err) {
      // Swift отдал ошибку через replyHandler — WebKit превращает её в reject.
      throw new TransportError(err instanceof Error ? err.message : String(err), err)
    }
    if (reply?.error) throw new TransportError(reply.error)
    return reply ?? {}
  }

  async connect(): Promise<void> {
    if (this.online) return
    this.listeners.clear()
    const reply = await this.call('connect', {
      services: this.options.services.map(key),
      namePrefix: this.options.namePrefix ?? '',
    })
    this.name = reply.name ?? null
    this.found = reply.found ?? []
    this.available = new Set(this.found.map((c) => key(c.characteristic)))
    this.online = true

    if (this.available.size === 0) {
      throw new TransportError('Хаб подключился, но не отдал ни одной характеристики')
    }
  }

  /** Тот же хаб без нового выбора: Swift помнит найденный peripheral. */
  async reconnect(): Promise<void> {
    await this.connect()
  }

  async disconnect(): Promise<void> {
    this.online = false
    this.connectionEpoch++
    await this.call('disconnect')
  }

  async write(characteristic: string, data: Uint8Array): Promise<void> {
    const epoch = this.connectionEpoch
    const encoded = encode(data)
    const next = this.writeQueue.then(async () => {
      if (!this.online || epoch !== this.connectionEpoch) throw new TransportError('Хаб отключён')
      await this.call('write', {
        characteristic: key(characteristic),
        data: encoded,
        noResponse: this.options.withoutResponse === true,
      })
    })
    this.writeQueue = next.catch(() => undefined)
    await next
  }

  async read(characteristic: string): Promise<DataView> {
    const reply = await this.call('read', { characteristic: key(characteristic) })
    if (reply.value === undefined) throw new TransportError(`пустой ответ на чтение ${characteristic}`)
    return decode(reply.value)
  }

  async subscribe(characteristic: string, cb: (data: DataView) => void): Promise<void> {
    const uuid = key(characteristic)
    const existing = this.listeners.get(uuid)
    if (existing) {
      // Подписка на стороне Swift уже включена, добавляем только слушателя.
      existing.push(cb)
      return
    }
    this.listeners.set(uuid, [cb])
    await this.call('subscribe', { characteristic: uuid })
  }

  has(characteristic: string): boolean {
    return this.available.has(key(characteristic))
  }

  describe(): DiscoveredCharacteristic[] {
    return this.found
  }

  onDisconnected(cb: () => void): void {
    this.disconnectHandlers.push(cb)
  }
}
