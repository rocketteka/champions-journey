import type { HubTransport } from '../transport/types'

// Protocol reference: LEGO-Robotics/Node-PoweredUp, WeDo2SmartHub / Device.writeDirect.
export const WEDO_OUTPUT = '00001565-1212-efde-1523-785feabcd123'
export const WEDO_PORT = '00001527-1212-efde-1523-785feabcd123'

/** One motor, deliberately no steering. A cancelled start can never follow its stop. */
export class WedoHub {
  private epoch = 0
  private queue: Promise<void> = Promise.resolve()
  private ports = new Set<number>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly transport: HubTransport
  onChange: () => void = () => undefined
  onError: (error: unknown) => void = () => undefined

  constructor(transport: HubTransport) {
    this.transport = transport
    transport.onDisconnected(() => {
      this.epoch++; clearTimeout(this.timer); this.ports.clear(); this.onChange()
    })
  }
  get connected(): boolean { return this.transport.connected }
  get motorReady(): boolean { return this.connected && this.ports.size === 1 }

  async connect(): Promise<void> {
    await this.transport.connect()
    if (!this.transport.has(WEDO_OUTPUT) || !this.transport.has(WEDO_PORT)) {
      await this.transport.disconnect()
      throw new Error('Подключи хаб WeDo 2.0.')
    }
    await this.transport.subscribe(WEDO_PORT, (data) => {
      if (data.byteLength < 2) return
      const port = data.getUint8(0)
      if (port !== 1 && port !== 2) return
      if (data.getUint8(1) === 1 && data.byteLength >= 4 && data.getUint8(3) === 1) this.ports.add(port)
      else this.ports.delete(port)
      void this.stop().catch(this.onError)
      this.onChange()
    })
    await this.stop()
    this.onChange()
  }
  private enqueue(action: () => Promise<void>): Promise<void> {
    const next = this.queue.then(action)
    this.queue = next.catch(() => undefined)
    return next
  }
  async start(milliseconds = 8000): Promise<void> {
    if (!this.motorReady) throw new Error('Подключи один мотор. Если он уже подключён, вынь и вставь его штекер.')
    const token = ++this.epoch
    clearTimeout(this.timer)
    const port = [...this.ports][0]!
    await this.enqueue(async () => {
      if (token !== this.epoch || !this.motorReady) return
      // Conservative first-lesson power, positive direction only.
      await this.transport.write(WEDO_OUTPUT, new Uint8Array([port, 1, 2, 35]))
      if (token === this.epoch) this.timer = setTimeout(() => { void this.stop().catch(this.onError) }, Math.min(8000, Math.max(200, milliseconds)))
    })
  }
  async stop(): Promise<void> {
    this.epoch++; clearTimeout(this.timer)
    await this.enqueue(async () => {
      if (!this.connected || !this.transport.has(WEDO_OUTPUT)) return
      // Stop both external ports even before device announcements arrive.
      await this.transport.write(WEDO_OUTPUT, new Uint8Array([1, 1, 2, 0]))
      await this.transport.write(WEDO_OUTPUT, new Uint8Array([2, 1, 2, 0]))
    })
  }
  async disconnect(): Promise<void> {
    try { await this.stop() } finally { await this.transport.disconnect() }
  }
}
