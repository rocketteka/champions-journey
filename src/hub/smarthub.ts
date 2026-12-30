import {
  CHAR_BATTERY_LEVEL,
  CHAR_BATTERY_TYPE,
  CHAR_BUTTON,
  CHAR_FIRMWARE_REVISION,
  CHAR_HIGH_CURRENT,
  CHAR_LOW_VOLTAGE,
  CHAR_PORT_TYPE,
  CHAR_OUTPUT_COMMAND,
  CHAR_SENSOR_VALUE,
} from '../protocol/uuids'
import {
  DeviceType,
  Port,
  deviceName,
  parsePortEvent,
  parseSensorValue,
  toHex,
  type PortNumber,
  type SensorReading,
} from '../protocol/messages'
import { Led, Motor, MotionSensor, Piezo, TiltSensor } from './devices'
import { WEDO_CONNECTION } from '../protocol/uuids'
import type { HubTransport } from '../transport/types'
import { WebBluetoothTransport } from '../transport/web-bluetooth'

export interface AttachedDevice {
  port: PortNumber
  typeId: number
  name: string
}

export type HubEvents = {
  status: (state: 'disconnected' | 'connecting' | 'connected' | 'reconnecting') => void
  ports: (ports: AttachedDevice[]) => void
  battery: (percent: number) => void
  batteryType: (kind: 'AA' | 'аккумулятор') => void
  button: (pressed: boolean) => void
  sensor: (reading: SensorReading) => void
  log: (line: string) => void
  alert: (kind: 'low-voltage' | 'high-current') => void
}

/**
 * Хаб целиком: держит транспорт, знает, что воткнуто в порты, раздаёт устройства.
 * Всё, что выше — редактор и уроки — работает только с этим классом.
 */
export class SmartHub {
  readonly transport: HubTransport
  readonly piezo: Piezo
  readonly led: Led

  private devices = new Map<PortNumber, AttachedDevice>()
  private motors = new Map<PortNumber, Motor>()
  private tilts = new Map<PortNumber, TiltSensor>()
  private motions = new Map<PortNumber, MotionSensor>()
  private readings = new Map<PortNumber, SensorReading>()
  private batteryPercent: number | null = null
  private batteryKind: 'AA' | 'аккумулятор' | null = null
  private firmware: string | null = null
  private listeners: { [K in keyof HubEvents]: Set<HubEvents[K]> } = {
    status: new Set(),
    ports: new Set(),
    battery: new Set(),
    batteryType: new Set(),
    button: new Set(),
    sensor: new Set(),
    log: new Set(),
    alert: new Set(),
  }
  private intentionalDisconnect = false

  constructor(transport: HubTransport = new WebBluetoothTransport(WEDO_CONNECTION)) {
    this.transport = transport
    // Лениво, через ссылку: транспорт подменяется при переезде на iPad.
    this.piezo = new Piezo(() => this.transport)
    this.led = new Led(() => this.transport)
    transport.onDisconnected(() => this.handleDisconnect())
  }

  on<K extends keyof HubEvents>(event: K, cb: HubEvents[K]): () => void {
    this.listeners[event].add(cb)
    return () => this.listeners[event].delete(cb)
  }

  private emit<K extends keyof HubEvents>(event: K, ...args: Parameters<HubEvents[K]>): void {
    for (const cb of this.listeners[event]) (cb as (...a: unknown[]) => void)(...args)
  }

  private log(line: string): void {
    console.log(`[hub] ${line}`)
    this.emit('log', line)
  }

  get connected(): boolean {
    return this.transport.connected
  }

  get name(): string | null {
    return this.transport.deviceName
  }

  /** Заряд в процентах, если хаб успел его отдать. */
  get batteryLevel(): number | null {
    return this.batteryPercent
  }

  /** Что сейчас воткнуто. */
  get ports(): AttachedDevice[] {
    return [...this.devices.values()].sort((a, b) => a.port - b.port)
  }

  async connect(): Promise<void> {
    this.intentionalDisconnect = false
    this.emit('status', 'connecting')
    try {
      await this.transport.connect()
      await this.setup()
      this.emit('status', 'connected')
      this.log(`подключён: ${this.transport.deviceName ?? 'без имени'}`)
    } catch (error) {
      this.intentionalDisconnect = true
      await this.transport.disconnect().catch(() => undefined)
      this.emit('status', 'disconnected')
      throw error
    }
  }

  /** Подписки и первое чтение. Вызывается и после переподключения. */
  private async setup(): Promise<void> {
    if (!this.transport.has(CHAR_OUTPUT_COMMAND) || !this.transport.has(CHAR_PORT_TYPE)) {
      throw new Error('Нужен хаб WeDo 2.0. Включи его и подключи снова.')
    }
    this.led.resetMode()
    {
      for (const c of this.transport.describe?.() ?? []) {
        console.debug(`[gatt] ${c.service} / ${c.characteristic} [${c.properties.join(', ')}]`)
      }
    }

    // Порты первым делом: события посыплются сразу после подписки,
    // хаб перечислит всё, что в него воткнуто, включая внутренние устройства.
    await this.transport.subscribe(CHAR_PORT_TYPE, (data) => this.handlePortEvent(data))
    await this.transport.subscribe(CHAR_SENSOR_VALUE, (data) => this.handleSensorValue(data))

    if (this.transport.has(CHAR_BUTTON)) {
      await this.transport.subscribe(CHAR_BUTTON, (data) => {
        if (data.byteLength >= 1) this.emit('button', data.getUint8(0) === 1)
      })
    }
    if (this.transport.has(CHAR_LOW_VOLTAGE)) {
      await this.transport.subscribe(CHAR_LOW_VOLTAGE, () => this.emit('alert', 'low-voltage'))
    }
    if (this.transport.has(CHAR_HIGH_CURRENT)) {
      await this.transport.subscribe(CHAR_HIGH_CURRENT, () => this.emit('alert', 'high-current'))
    }
    if (this.transport.has(CHAR_BATTERY_LEVEL)) {
      const level = await this.transport.read(CHAR_BATTERY_LEVEL)
      this.setBattery(level.getUint8(0))
      this.log(`заряд: ${this.batteryPercent}%`)
      await this.transport.subscribe(CHAR_BATTERY_LEVEL, (data) => this.setBattery(data.getUint8(0)))
    }
    if (this.transport.has(CHAR_BATTERY_TYPE)) {
      const value = await this.transport.read(CHAR_BATTERY_TYPE)
      this.batteryKind = value.getUint8(0) === 1 ? 'аккумулятор' : 'AA'
      this.emit('batteryType', this.batteryKind)
    }
    if (this.transport.has(CHAR_FIRMWARE_REVISION)) {
      const value = await this.transport.read(CHAR_FIRMWARE_REVISION)
      this.firmware = new TextDecoder().decode(value).trim()
      this.log(`прошивка: ${this.firmware}`)
    }
  }

  private handlePortEvent(data: DataView): void {
    const event = parsePortEvent(data)
    if (!event) {
      this.log(`порт: непонятный пакет ${toHex(data)}`)
      return
    }
    if (event.kind === 'detached') {
      const gone = this.devices.get(event.port)
      this.devices.delete(event.port)
      this.motors.delete(event.port)
      this.tilts.delete(event.port)
      this.motions.delete(event.port)
      this.readings.delete(event.port)
      this.log(`port ${event.port}: отключено${gone ? ` (${gone.name})` : ''}`)
    } else {
      const name = deviceName(event.typeId)
      this.devices.set(event.port, { port: event.port, typeId: event.typeId, name })
      this.log(`port ${event.port}: ${name}`)
      // Датчик молчит, пока ему не записан режим. Делаем это сразу на подключении,
      // иначе ребёнок втыкает датчик и не понимает, почему ничего не происходит.
      if (event.typeId === DeviceType.TILT || event.typeId === DeviceType.MOTION) {
        void this.enableSensor(event.port, event.typeId).catch((error) =>
          this.log(`port ${event.port}: режим не встал (${String(error)})`),
        )
      }
    }
    this.emit('ports', this.ports)
  }

  private handleSensorValue(data: DataView): void {
    const reading = parseSensorValue(data)
    if (!reading) return
    this.readings.set(reading.port, reading)
    this.emit('sensor', reading)
  }

  private setBattery(percent: number): void {
    this.batteryPercent = percent
    this.emit('battery', percent)
  }

  /**
   * Всё, что хаб про себя рассказал, одним текстом.
   * Нужно, чтобы снимать состояние с чужой машины без девтулзов.
   */
  diagnostics(): string {
    const lines: string[] = []
    lines.push(`хаб: ${this.name ?? 'без имени'}`)
    lines.push(`прошивка: ${this.firmware ?? 'не отдал'}`)
    lines.push(`заряд: ${this.batteryPercent ?? '?'}% (${this.batteryKind ?? 'тип неизвестен'})`)
    lines.push('')
    lines.push('порты:')
    if (this.ports.length === 0) lines.push('  пусто')
    for (const d of this.ports) {
      lines.push(`  port ${d.port}: ${d.name} (0x${d.typeId.toString(16).padStart(2, '0')})`)
    }
    lines.push('')
    lines.push('значения датчиков:')
    if (this.readings.size === 0) lines.push('  ничего не приходило')
    for (const [port, r] of [...this.readings].sort((a, b) => a[0] - b[0])) {
      lines.push(`  port ${port}: unit ${r.unit} value ${r.value} raw ${toHex(r.raw)}`)
    }
    lines.push('')
    lines.push('характеристики, найденные на хабе:')
    const found = this.transport.describe?.()
    if (found) {
      for (const c of found) {
        lines.push(`  ${c.service} / ${c.characteristic} [${c.properties.join(', ')}]`)
      }
    } else {
      lines.push('  транспорт не умеет describe')
    }
    return lines.join('\n')
  }

  /** Последнее значение с порта. Датчик должен быть включён через enable(). */
  reading(port: PortNumber): SensorReading | undefined {
    return this.readings.get(port)
  }

  // ------------------------------------------------------------- устройства

  /** Первый порт с устройством нужного типа. */
  private findPort(typeId: number): PortNumber | null {
    for (const d of this.devices.values()) if (d.typeId === typeId) return d.port
    return null
  }

  /** Мотор. Без аргумента — первый найденный. */
  motor(port?: PortNumber): Motor {
    const p = port ?? this.findPort(DeviceType.MOTOR)
    if (p == null) throw new Error('Мотор не найден: воткни его в порт 1 или 2')
    let motor = this.motors.get(p)
    if (!motor) {
      motor = new Motor(() => this.transport, p)
      this.motors.set(p, motor)
    }
    return motor
  }

  tilt(port?: PortNumber): TiltSensor {
    const p = port ?? this.findPort(DeviceType.TILT)
    if (p == null) throw new Error('Датчик наклона не найден')
    let sensor = this.tilts.get(p)
    if (!sensor) {
      sensor = new TiltSensor(() => this.transport, p)
      this.tilts.set(p, sensor)
    }
    return sensor
  }

  motion(port?: PortNumber): MotionSensor {
    const p = port ?? this.findPort(DeviceType.MOTION)
    if (p == null) throw new Error('Датчик движения не найден')
    let sensor = this.motions.get(p)
    if (!sensor) {
      sensor = new MotionSensor(() => this.transport, p)
      this.motions.set(p, sensor)
    }
    return sensor
  }

  /** Включить датчик на порту в режиме по умолчанию. */
  async enableSensor(port: PortNumber, typeId: number): Promise<void> {
    if (typeId === DeviceType.TILT) await this.tilt(port).enable(0)
    if (typeId === DeviceType.MOTION) await this.motion(port).enable()
  }

  /** Включить все воткнутые датчики. Полезно после переподключения. */
  async enableSensors(): Promise<void> {
    for (const device of this.devices.values()) {
      await this.enableSensor(device.port, device.typeId)
    }
  }

  /** Всё замолчало и остановилось. Кнопка «стоп» в редакторе дёргает это. */
  async stopAll(): Promise<void> {
    if (!this.connected) return
    for (const port of [Port.A, Port.B]) {
      const device = this.devices.get(port)
      if (device?.typeId === DeviceType.MOTOR) await this.motor(port).stop().catch(() => undefined)
    }
    await this.piezo.stop().catch(() => undefined)
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true
    this.emit('status', 'disconnected')
    await this.stopAll().catch(() => undefined)
    await this.transport.disconnect()
  }

  /** Обрыв связи: чистим состояние и пробуем вернуться, если это не мы отключились. */
  private handleDisconnect(): void {
    this.devices.clear()
    this.motors.clear()
    this.tilts.clear()
    this.motions.clear()
    this.readings.clear()
    this.batteryPercent = null
    this.batteryKind = null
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
}
