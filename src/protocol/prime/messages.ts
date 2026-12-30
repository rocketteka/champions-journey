/**
 * Сообщения SPIKE Prime: кодирование, разбор, константы.
 * Чистые функции, про BLE ничего не знают. Форматы сняты с официальной
 * документации LEGO (lego.github.io/spike-prime-docs, раздел Messages)
 * и эталонной реализации в том же репозитории.
 *
 * Главное, что надо знать про этот протокол и чего нет в WeDo: команды
 * «крутить мотор» тут не существует. Хаб умеет отдавать телеметрию и
 * запускать программы, а моторы крутит программа, лежащая на самом хабе.
 * Почему так и что мы с этим делаем — docs/SPIKE-PRIME.md.
 */

// ------------------------------------------------------------------ сервис

/** Сервис хаба. Он же лежит в рекламе, по нему и фильтруем при выборе. */
export const SERVICE_PRIME = '0000fd02-0000-1000-8000-00805f9b34fb'
/** Пишем сюда, всегда write-without-response. */
export const CHAR_RX = '0000fd02-0001-1000-8000-00805f9b34fb'
/** Слушаем отсюда, notify. */
export const CHAR_TX = '0000fd02-0002-1000-8000-00805f9b34fb'

export const OPTIONAL_SERVICES: BluetoothServiceUUID[] = [SERVICE_PRIME]

// ------------------------------------------------------------- перечисления

/** Порты хаба: шесть штук, A..F. Их шесть, а не два — ради этого всё и затевалось. */
export const HubPort = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 } as const
export type PortNumber = number
export const PORT_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const
export const portLetter = (port: number): string => PORT_LETTERS[port] ?? `?${port}`

/** Типы моторов, как их называет хаб в телеметрии. */
export const MotorType = { MEDIUM: 0x30, LARGE: 0x31, SMALL: 0x41 } as const
export const MOTOR_NAMES: Record<number, string> = {
  [MotorType.MEDIUM]: 'средний мотор',
  [MotorType.LARGE]: 'большой мотор',
  [MotorType.SMALL]: 'малый мотор',
}

/** Палитра датчика цвета. -1 (0xFF) — «не понял, что вижу». */
export const Color = {
  BLACK: 0, MAGENTA: 1, PURPLE: 2, BLUE: 3, AZURE: 4, TURQUOISE: 5,
  GREEN: 6, YELLOW: 7, ORANGE: 8, RED: 9, WHITE: 10, UNKNOWN: -1,
} as const
export const COLOR_NAMES: Record<number, string> = {
  0: 'чёрный', 1: 'малиновый', 2: 'фиолетовый', 3: 'синий', 4: 'голубой',
  5: 'бирюзовый', 6: 'зелёный', 7: 'жёлтый', 8: 'оранжевый', 9: 'красный',
  10: 'белый', [-1]: 'не понял',
}

/** Грань хаба, смотрящая вверх. */
export const HubFace = { TOP: 0, FRONT: 1, RIGHT: 2, BOTTOM: 3, BACK: 4, LEFT: 5 } as const
export const FACE_NAMES: Record<number, string> = {
  0: 'верх', 1: 'перёд', 2: 'право', 3: 'низ', 4: 'зад', 5: 'лево',
}

/** Что сделать с программой в слоте. */
export const ProgramAction = { START: 0x00, STOP: 0x01 } as const

/** Ответ хаба на запрос. */
export const ResponseStatus = { ACK: 0x00, NACK: 0x01 } as const

/** Чем кончает мотор движение. */
export const MotorEndState = {
  COAST: 0, BRAKE: 1, HOLD: 2, CONTINUE: 3, SMART_COAST: 4, SMART_BRAKE: 5, DEFAULT: -1,
} as const

/** Идентификаторы сообщений. */
export const MessageId = {
  INFO_REQUEST: 0x00,
  INFO_RESPONSE: 0x01,
  START_FIRMWARE_UPLOAD_REQUEST: 0x0a,
  START_FIRMWARE_UPLOAD_RESPONSE: 0x0b,
  START_FILE_UPLOAD_REQUEST: 0x0c,
  START_FILE_UPLOAD_RESPONSE: 0x0d,
  TRANSFER_CHUNK_REQUEST: 0x10,
  TRANSFER_CHUNK_RESPONSE: 0x11,
  BEGIN_FIRMWARE_UPDATE_REQUEST: 0x14,
  BEGIN_FIRMWARE_UPDATE_RESPONSE: 0x15,
  SET_HUB_NAME_REQUEST: 0x16,
  SET_HUB_NAME_RESPONSE: 0x17,
  GET_HUB_NAME_REQUEST: 0x18,
  GET_HUB_NAME_RESPONSE: 0x19,
  DEVICE_UUID_REQUEST: 0x1a,
  DEVICE_UUID_RESPONSE: 0x1b,
  PROGRAM_FLOW_REQUEST: 0x1e,
  PROGRAM_FLOW_RESPONSE: 0x1f,
  PROGRAM_FLOW_NOTIFICATION: 0x20,
  CONSOLE_NOTIFICATION: 0x21,
  DEVICE_NOTIFICATION_REQUEST: 0x28,
  DEVICE_NOTIFICATION_RESPONSE: 0x29,
  TUNNEL_MESSAGE: 0x32,
  DEVICE_NOTIFICATION: 0x3c,
  CLEAR_SLOT_REQUEST: 0x46,
  CLEAR_SLOT_RESPONSE: 0x47,
} as const

/** Подсообщения внутри DeviceNotification. */
export const DeviceMessageId = {
  BATTERY: 0x00,
  IMU: 0x01,
  MATRIX_5X5: 0x02,
  MOTOR: 0x0a,
  FORCE: 0x0b,
  COLOR: 0x0c,
  DISTANCE: 0x0d,
  MATRIX_3X3: 0x0e,
} as const

/** Длина подсообщения вместе с байтом типа. Нужна, чтобы шагать по пачке. */
const DEVICE_MESSAGE_SIZE: Record<number, number> = {
  [DeviceMessageId.BATTERY]: 2,
  [DeviceMessageId.IMU]: 21,
  [DeviceMessageId.MATRIX_5X5]: 26,
  [DeviceMessageId.MOTOR]: 12,
  [DeviceMessageId.FORCE]: 4,
  [DeviceMessageId.COLOR]: 9,
  [DeviceMessageId.DISTANCE]: 4,
  [DeviceMessageId.MATRIX_3X3]: 11,
}

// -------------------------------------------------------------------- CRC32

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[i] = c >>> 0
  }
  return table
})()

/**
 * Тот же CRC32, что у zlib, но с добиванием нулями до кратности `align`.
 * Выравнивание — не украшение: хаб считает так же и на невыровненных данных
 * не сойдётся, а скажет он об этом невнятным NACK на первый же чанк.
 */
export function crc32(data: Uint8Array, seed = 0, align = 4): number {
  const remainder = data.length % align
  const padded =
    remainder === 0
      ? data
      : (() => {
          const p = new Uint8Array(data.length + (align - remainder))
          p.set(data)
          return p
        })()
  let crc = (seed ^ 0xffffffff) >>> 0
  for (const byte of padded) crc = (CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)) >>> 0
  return (crc ^ 0xffffffff) >>> 0
}

// ----------------------------------------------------------------- кодировка

const enc = new TextEncoder()
const dec = new TextDecoder()

/** Мелкий помощник: собрать сообщение из кусков. */
function bytes(...parts: Array<number | Uint8Array>): Uint8Array {
  const flat: number[] = []
  for (const part of parts) {
    if (typeof part === 'number') flat.push(part & 0xff)
    else flat.push(...part)
  }
  return Uint8Array.from(flat)
}

const u16 = (value: number): Uint8Array => Uint8Array.from([value & 0xff, (value >>> 8) & 0xff])
const u32 = (value: number): Uint8Array =>
  Uint8Array.from([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff])

/** Первое, что уходит в хаб после подключения. */
export const infoRequest = (): Uint8Array => bytes(MessageId.INFO_REQUEST)

/** Как часто хаб рассказывает про порты и датчики. 0 — выключить. */
export const deviceNotificationRequest = (intervalMs: number): Uint8Array =>
  bytes(MessageId.DEVICE_NOTIFICATION_REQUEST, u16(intervalMs))

/** Запустить или остановить программу в слоте. */
export const programFlowRequest = (action: number, slot: number): Uint8Array =>
  bytes(MessageId.PROGRAM_FLOW_REQUEST, action, slot)

/** Начало заливки файла: имя, слот и CRC всего файла целиком. */
export function startFileUploadRequest(name: string, slot: number, crc: number): Uint8Array {
  const encoded = enc.encode(name)
  return bytes(MessageId.START_FILE_UPLOAD_REQUEST, encoded, 0x00, slot, u32(crc))
}

/** Кусок файла. CRC накопительный: от всего, что уже ушло, включая этот кусок. */
export const transferChunkRequest = (runningCrc: number, payload: Uint8Array): Uint8Array =>
  bytes(MessageId.TRANSFER_CHUNK_REQUEST, u32(runningCrc), u16(payload.length), payload)

export const clearSlotRequest = (slot: number): Uint8Array =>
  bytes(MessageId.CLEAR_SLOT_REQUEST, slot)

export const getHubNameRequest = (): Uint8Array => bytes(MessageId.GET_HUB_NAME_REQUEST)

export const deviceUuidRequest = (): Uint8Array => bytes(MessageId.DEVICE_UUID_REQUEST)

/** Произвольные байты в программу, которая крутится на хабе. */
export const tunnelMessage = (payload: Uint8Array): Uint8Array =>
  bytes(MessageId.TUNNEL_MESSAGE, u16(payload.length), payload)

// -------------------------------------------------------------------- разбор

export interface MotorState {
  kind: 'motor'
  port: number
  motorType: number
  /** Угол в пределах оборота, -180..179. */
  absolutePosition: number
  /** Приложенная мощность, -10000..10000. */
  power: number
  /** Скорость в процентах, -100..100. */
  speed: number
  /** Накопленный угол с момента включения, может быть каким угодно большим. */
  position: number
}
export interface ForceState { kind: 'force'; port: number; value: number; pressed: boolean }
export interface ColorState { kind: 'color'; port: number; color: number; r: number; g: number; b: number }
export interface DistanceState { kind: 'distance'; port: number; /** мм, 40..2000; -1 если пусто */ distance: number }
export interface Matrix3x3State { kind: 'matrix3x3'; port: number; pixels: number[] }
export interface BatteryState { kind: 'battery'; percent: number }
export interface ImuState {
  kind: 'imu'
  faceUp: number
  yawFace: number
  yaw: number; pitch: number; roll: number
  accelX: number; accelY: number; accelZ: number
  gyroX: number; gyroY: number; gyroZ: number
}
export interface Matrix5x5State { kind: 'matrix5x5'; pixels: number[] }

/** Всё, что приезжает в одной пачке телеметрии. */
export type DeviceState =
  | MotorState | ForceState | ColorState | DistanceState
  | Matrix3x3State | BatteryState | ImuState | Matrix5x5State

export type PrimeMessage =
  | { kind: 'info'; rpc: string; firmware: string; maxPacketSize: number; maxMessageSize: number; maxChunkSize: number; productGroup: number }
  | { kind: 'status'; id: number; ok: boolean; extra: Uint8Array }
  | { kind: 'console'; text: string }
  | { kind: 'programFlow'; running: boolean }
  | { kind: 'devices'; states: DeviceState[] }
  | { kind: 'hubName'; name: string }
  | { kind: 'deviceUuid'; uuid: string }
  | { kind: 'tunnel'; payload: Uint8Array }
  | { kind: 'unknown'; id: number; raw: Uint8Array }

const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)

/** Разобрать одно распакованное сообщение хаба. */
export function parseMessage(data: Uint8Array): PrimeMessage {
  if (data.length === 0) return { kind: 'unknown', id: -1, raw: data }
  const v = view(data)
  const id = data[0]!

  switch (id) {
    case MessageId.INFO_RESPONSE: {
      if (data.length < 17) break
      return {
        kind: 'info',
        rpc: `${v.getUint8(1)}.${v.getUint8(2)}.${v.getUint16(3, true)}`,
        firmware: `${v.getUint8(5)}.${v.getUint8(6)}.${v.getUint16(7, true)}`,
        maxPacketSize: v.getUint16(9, true),
        maxMessageSize: v.getUint16(11, true),
        maxChunkSize: v.getUint16(13, true),
        productGroup: v.getUint16(15, true),
      }
    }
    case MessageId.CONSOLE_NOTIFICATION:
      return { kind: 'console', text: dec.decode(data.subarray(1)).replace(/\0+$/g, '') }
    case MessageId.PROGRAM_FLOW_NOTIFICATION:
      // Поле называется stop: 0 — программа пошла, 1 — встала.
      return { kind: 'programFlow', running: data[1] === ProgramAction.START }
    case MessageId.DEVICE_NOTIFICATION: {
      if (data.length < 3) break
      const size = v.getUint16(1, true)
      return { kind: 'devices', states: parseDeviceStates(data.subarray(3, 3 + size)) }
    }
    case MessageId.GET_HUB_NAME_RESPONSE:
      return { kind: 'hubName', name: dec.decode(data.subarray(1)).replace(/\0+$/g, '') }
    case MessageId.DEVICE_UUID_RESPONSE:
      return {
        kind: 'deviceUuid',
        uuid: [...data.subarray(1, 17)].map((b) => b.toString(16).padStart(2, '0')).join(''),
      }
    case MessageId.TUNNEL_MESSAGE: {
      if (data.length < 3) break
      return { kind: 'tunnel', payload: data.subarray(3, 3 + v.getUint16(1, true)) }
    }
    case MessageId.INFO_REQUEST:
      // 0x00 в качестве ответа не приходит: это наш же запрос, эхо не бывает.
      break
    default:
      break
  }

  // Все *Response устроены одинаково: [id, статус] и, может быть, хвост.
  if (data.length >= 2 && (id & 1) === 1) {
    return { kind: 'status', id, ok: data[1] === ResponseStatus.ACK, extra: data.subarray(2) }
  }
  return { kind: 'unknown', id, raw: data }
}

/**
 * Пачка телеметрии — это подсообщения подряд, без разделителей.
 * Шагаем по ним по таблице длин; на незнакомом типе останавливаемся, потому
 * что длину неизвестного подсообщения угадать нельзя, а разъехавшись на байт,
 * дальше читаешь мусор и веришь ему.
 */
export function parseDeviceStates(payload: Uint8Array): DeviceState[] {
  const states: DeviceState[] = []
  const v = view(payload)
  let offset = 0

  while (offset < payload.length) {
    const type = payload[offset]!
    const size = DEVICE_MESSAGE_SIZE[type]
    if (!size || offset + size > payload.length) break
    const at = offset

    switch (type) {
      case DeviceMessageId.BATTERY:
        states.push({ kind: 'battery', percent: v.getUint8(at + 1) })
        break
      case DeviceMessageId.IMU:
        states.push({
          kind: 'imu',
          faceUp: v.getUint8(at + 1),
          yawFace: v.getUint8(at + 2),
          yaw: v.getInt16(at + 3, true),
          pitch: v.getInt16(at + 5, true),
          roll: v.getInt16(at + 7, true),
          accelX: v.getInt16(at + 9, true),
          accelY: v.getInt16(at + 11, true),
          accelZ: v.getInt16(at + 13, true),
          gyroX: v.getInt16(at + 15, true),
          gyroY: v.getInt16(at + 17, true),
          gyroZ: v.getInt16(at + 19, true),
        })
        break
      case DeviceMessageId.MATRIX_5X5:
        states.push({ kind: 'matrix5x5', pixels: [...payload.subarray(at + 1, at + 26)] })
        break
      case DeviceMessageId.MOTOR:
        states.push({
          kind: 'motor',
          port: v.getUint8(at + 1),
          motorType: v.getUint8(at + 2),
          absolutePosition: v.getInt16(at + 3, true),
          power: v.getInt16(at + 5, true),
          speed: v.getInt8(at + 7),
          position: v.getInt32(at + 8, true),
        })
        break
      case DeviceMessageId.FORCE:
        states.push({
          kind: 'force',
          port: v.getUint8(at + 1),
          value: v.getUint8(at + 2),
          pressed: v.getUint8(at + 3) !== 0,
        })
        break
      case DeviceMessageId.COLOR:
        states.push({
          kind: 'color',
          port: v.getUint8(at + 1),
          color: v.getInt8(at + 2),
          r: v.getUint16(at + 3, true),
          g: v.getUint16(at + 5, true),
          b: v.getUint16(at + 7, true),
        })
        break
      case DeviceMessageId.DISTANCE:
        states.push({
          kind: 'distance',
          port: v.getUint8(at + 1),
          distance: v.getInt16(at + 2, true),
        })
        break
      case DeviceMessageId.MATRIX_3X3:
        states.push({
          kind: 'matrix3x3',
          port: v.getUint8(at + 1),
          pixels: [...payload.subarray(at + 2, at + 11)],
        })
        break
    }
    offset += size
  }
  return states
}

/** Человеческое имя того, что воткнуто в порт. Для лога и диагностики. */
export function deviceLabel(state: DeviceState): string {
  switch (state.kind) {
    case 'motor': return MOTOR_NAMES[state.motorType] ?? `мотор 0x${state.motorType.toString(16)}`
    case 'force': return 'датчик силы'
    case 'color': return 'датчик цвета'
    case 'distance': return 'датчик расстояния'
    case 'matrix3x3': return 'матрица 3x3'
    default: return state.kind
  }
}

/** Байты в hex — для лога, когда протокол ведёт себя не так, как в документации. */
export const toHex = (data: Uint8Array | DataView): string => {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ')
}
