/**
 * Кодирование и разбор пакетов WeDo 2.0. Чистые функции, про BLE не знают.
 * Байтовые форматы сняты с cpseager/WeDo2-BLE-Protocol (wedo2_summary.txt),
 * заголовки BLED112-донгла из тех дампов сняты, тут только полезная нагрузка.
 */

/** Номера портов хаба. 1 и 2 — внешние разъёмы, 3-6 — внутренние. */
export const Port = {
  A: 1,
  B: 2,
  CURRENT: 3,
  VOLTAGE: 4,
  PIEZO: 5,
  LED: 6,
} as const
export type PortNumber = number

/** TypeID устройства из события Port Type. */
export const DeviceType = {
  MOTOR: 0x01,
  VOLTAGE: 0x14,
  CURRENT: 0x15,
  PIEZO: 0x16,
  RGB: 0x17,
  TILT: 0x22,
  MOTION: 0x23,
  GENERIC: 0x24,
} as const

export const DEVICE_NAMES: Record<number, string> = {
  [DeviceType.MOTOR]: 'motor',
  [DeviceType.VOLTAGE]: 'voltage',
  [DeviceType.CURRENT]: 'current',
  [DeviceType.PIEZO]: 'piezo',
  [DeviceType.RGB]: 'rgb',
  [DeviceType.TILT]: 'tilt',
  [DeviceType.MOTION]: 'motion',
  [DeviceType.GENERIC]: 'generic',
}

export function deviceName(typeId: number): string {
  return DEVICE_NAMES[typeId] ?? `unknown(0x${typeId.toString(16).padStart(2, '0')})`
}

/** Единица измерения в Input Format. */
export const Unit = { RAW: 0x00, PERCENT: 0x01, SI: 0x02, UNKNOWN: 0x03 } as const

/** Режимы датчика наклона. */
export const TiltMode = { ANGLE: 0x00, DIRECTION: 0x01, CRASH: 0x02 } as const
/** Режимы датчика движения. */
export const MotionMode = { DETECT: 0x00, COUNT: 0x01 } as const
/** Режимы светодиода: absolute — задаём RGB, discrete — индекс цвета 0-10. */
export const LedMode = { ABSOLUTE: 0x00, DISCRETE: 0x01 } as const

// ---------------------------------------------------------------- Output

/**
 * Общий вид команды на исполнительное устройство:
 * [порт, команда, длина полезной нагрузки, ...нагрузка]
 */
function output(port: PortNumber, command: number, payload: number[]): Uint8Array {
  return new Uint8Array([port, command, payload.length, ...payload])
}

/**
 * Мотор: один байт мощности, знаковый int8.
 * 0 — стоп, положительное вперёд, отрицательное назад, бит 7 и есть знак.
 * Ниже примерно 15 процентов у мотора мёртвая зона, он не проворачивается.
 */
export function encodeMotorPower(port: PortNumber, power: number): Uint8Array {
  const clamped = Math.max(-100, Math.min(100, Math.round(power)))
  // Direct motor mode (02), as used by Node-PoweredUp Device.writeDirect.
  // Legacy mode 01 uses a different speed encoding; it is not signed percent.
  return new Uint8Array([port, 0x01, 0x02, clamped < 0 ? 256 + clamped : clamped])
}

/** Мотор сырым байтом, для калибровки протокола руками из консоли. */
export function encodeMotorRaw(port: PortNumber, byte: number): Uint8Array {
  return output(port, 0x01, [byte & 0xff])
}

/** Пьезо: частота в герцах и длительность в миллисекундах, оба uint16 LE. */
export function encodePiezoTone(frequencyHz: number, durationMs: number): Uint8Array {
  const f = Math.max(0, Math.min(0xffff, Math.round(frequencyHz)))
  const d = Math.max(0, Math.min(0xffff, Math.round(durationMs)))
  return output(Port.PIEZO, 0x02, [f & 0xff, f >> 8, d & 0xff, d >> 8])
}

/** Пьезо: заглушить. */
export function encodePiezoStop(): Uint8Array {
  return output(Port.PIEZO, 0x03, [])
}

/** Светодиод индексом из палитры LEGO, 0 выключен, 1-10 цвета. Режим discrete. */
export function encodeLedIndex(index: number): Uint8Array {
  return output(Port.LED, 0x04, [Math.max(0, Math.min(10, Math.round(index)))])
}

/** Светодиод произвольным цветом. Требует предварительного перевода в режим absolute. */
export function encodeLedRgb(r: number, g: number, b: number): Uint8Array {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return output(Port.LED, 0x04, [c(r), c(g), c(b)])
}

// ---------------------------------------------------------------- Input

/**
 * Настройка режима датчика. Без неё нотификации не пойдут — ловушка номер два.
 * [0x01, 0x02, порт, тип, режим, deltaInterval uint32 LE, единица, нотификации]
 */
export function encodeInputFormat(opts: {
  port: PortNumber
  typeId: number
  mode: number
  delta?: number
  unit?: number
  notifications?: boolean
}): Uint8Array {
  const delta = opts.delta ?? 1
  const unit = opts.unit ?? Unit.SI
  const notify = opts.notifications ?? true
  return new Uint8Array([
    0x01,
    0x02,
    opts.port,
    opts.typeId,
    opts.mode,
    delta & 0xff,
    (delta >> 8) & 0xff,
    (delta >> 16) & 0xff,
    (delta >> 24) & 0xff,
    unit,
    notify ? 0x01 : 0x00,
  ])
}

/** Пинок датчику после настройки формата: [0x00, 0x01, порт]. */
export function encodeInputStart(port: PortNumber): Uint8Array {
  return new Uint8Array([0x00, 0x01, port])
}

// ---------------------------------------------------------------- Разбор

export interface PortAttached {
  kind: 'attached'
  port: PortNumber
  connectId: number
  typeId: number
  mode: number
  unit: number
}
export interface PortDetached {
  kind: 'detached'
  port: PortNumber
}
export type PortEvent = PortAttached | PortDetached

/**
 * Событие Port Type.
 * Отключение: [порт, 0x00].
 * Подключение: [порт, 0x01, connectId, typeId, режим, delta, единица, нотификации, ...текущие].
 */
export function parsePortEvent(data: DataView): PortEvent | null {
  if (data.byteLength < 2) return null
  const port = data.getUint8(0)
  const attached = data.getUint8(1)
  if (attached === 0x00) return { kind: 'detached', port }
  if (data.byteLength < 4) return null
  return {
    kind: 'attached',
    port,
    connectId: data.getUint8(2),
    typeId: data.getUint8(3),
    mode: data.byteLength > 4 ? data.getUint8(4) : 0,
    unit: data.byteLength > 6 ? data.getUint8(6) : Unit.UNKNOWN,
  }
}

export interface SensorReading {
  port: PortNumber
  unit: number
  /** Значение как float32 LE, если пакет достаточной длины. */
  value: number | null
  /** Сырые байты после заголовка: на случай режимов, где приходит не один float. */
  raw: Uint8Array
}

/**
 * Нотификация Sensor Value: [единица, порт, ...значение].
 * В режиме SI значение это float32 LE. В сырых режимах бывает иначе,
 * поэтому raw отдаём всегда.
 */
export function parseSensorValue(data: DataView): SensorReading | null {
  if (data.byteLength < 2) return null
  const raw = new Uint8Array(data.buffer.slice(data.byteOffset + 2, data.byteOffset + data.byteLength))
  return {
    unit: data.getUint8(0),
    port: data.getUint8(1),
    value: data.byteLength >= 6 ? data.getFloat32(2, true) : null,
    raw,
  }
}

export function toHex(data: DataView | Uint8Array): string {
  const bytes = data instanceof DataView ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : data
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ')
}
