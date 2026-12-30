import { CHAR_INPUT_COMMAND, CHAR_OUTPUT_COMMAND } from '../protocol/uuids'
import {
  DeviceType,
  LedMode,
  MotionMode,
  Port,
  TiltMode,
  Unit,
  encodeInputFormat,
  encodeInputStart,
  encodeLedIndex,
  encodeLedRgb,
  encodeMotorPower,
  encodeMotorRaw,
  encodePiezoStop,
  encodePiezoTone,
  type PortNumber,
} from '../protocol/messages'
import type { HubTransport } from '../transport/types'

/**
 * Ссылка на транспорт, а не сам транспорт.
 *
 * Устройство обязано спрашивать транспорт в момент записи, а не запоминать его
 * при создании. По плану переезда на iPad WebBluetoothTransport меняется на
 * NativeBridgeTransport — устройство, захватившее старый объект, тихо перестало
 * бы работать, и искали бы это долго.
 */
type TransportRef = () => HubTransport

/** Что умеет любое устройство: писать команды и настраивать себе режим. */
class Device {
  constructor(private ref: TransportRef, readonly port: PortNumber) {}

  protected out(data: Uint8Array): Promise<void> {
    return this.ref().write(CHAR_OUTPUT_COMMAND, data)
  }

  protected in(data: Uint8Array): Promise<void> {
    return this.ref().write(CHAR_INPUT_COMMAND, data)
  }
}

export class Motor extends Device {
  private current = 0

  /** Мощность от -100 до 100. Ниже примерно 15 мотор не проворачивается. */
  async run(power: number): Promise<void> {
    this.current = Math.max(-100, Math.min(100, Math.round(power)))
    await this.out(encodeMotorPower(this.port, this.current))
  }

  async stop(): Promise<void> {
    this.current = 0
    await this.out(encodeMotorPower(this.port, 0))
  }

  /** Тот же ход, направление обратное. */
  async reverse(): Promise<void> {
    await this.run(-this.current)
  }

  get power(): number {
    return this.current
  }

  /** Сырой байт мощности. Нужен, чтобы проверить кодировку на живом моторе. */
  async raw(byte: number): Promise<void> {
    await this.out(encodeMotorRaw(this.port, byte))
  }
}

export class TiltSensor extends Device {
  /** По умолчанию режим направления наклона. ANGLE даёт угол. */
  async enable(mode: number = TiltMode.DIRECTION): Promise<void> {
    await this.in(encodeInputFormat({ port: this.port, typeId: DeviceType.TILT, mode, unit: Unit.RAW }))
    await this.in(encodeInputStart(this.port))
  }
}

export class MotionSensor extends Device {
  /** DETECT — расстояние до препятствия, COUNT — счётчик срабатываний. */
  async enable(mode: number = MotionMode.DETECT): Promise<void> {
    await this.in(encodeInputFormat({ port: this.port, typeId: DeviceType.MOTION, mode }))
    await this.in(encodeInputStart(this.port))
  }
}

export class Piezo extends Device {
  constructor(ref: TransportRef) {
    super(ref, Port.PIEZO)
  }

  /** Тон заданной частоты. Промис резолвится сразу, хаб пищит сам. */
  async play(frequencyHz: number, durationMs: number): Promise<void> {
    await this.out(encodePiezoTone(frequencyHz, durationMs))
  }

  /** Тон и ожидание, пока он доиграет. Для блоков редактора. */
  async playAndWait(frequencyHz: number, durationMs: number): Promise<void> {
    await this.play(frequencyHz, durationMs)
    await new Promise((resolve) => setTimeout(resolve, durationMs))
  }

  async stop(): Promise<void> {
    await this.out(encodePiezoStop())
  }
}

/** Палитра LEGO для режима discrete. */
export const LED_COLORS = [
  'выключен',
  'розовый',
  'фиолетовый',
  'синий',
  'голубой',
  'бирюзовый',
  'зелёный',
  'жёлтый',
  'оранжевый',
  'красный',
  'белый',
] as const

export class Led extends Device {
  private mode: number | null = null

  constructor(ref: TransportRef) {
    super(ref, Port.LED)
  }

  resetMode(): void { this.mode = null }

  private async setMode(mode: number): Promise<void> {
    if (this.mode === mode) return
    await this.in(
      encodeInputFormat({
        port: Port.LED,
        typeId: DeviceType.RGB,
        mode,
        unit: Unit.RAW,
        notifications: true,
      }),
    )
    this.mode = mode
  }

  /** Цвет по индексу палитры: 0 выключен, 1-10 цвета. */
  async color(index: number): Promise<void> {
    await this.setMode(LedMode.DISCRETE)
    await this.out(encodeLedIndex(index))
  }

  /** Произвольный цвет. Хаб надо сначала перевести в absolute, это делается тут. */
  async rgb(r: number, g: number, b: number): Promise<void> {
    await this.setMode(LedMode.ABSOLUTE)
    await this.out(encodeLedRgb(r, g, b))
  }

  async off(): Promise<void> {
    await this.color(0)
  }
}
