/**
 * Обрамление пакетов SPIKE Prime: COBS в варианте LEGO.
 *
 * Почему «в варианте LEGO», а не обычный COBS: классический COBS прячет только
 * нулевой байт, а тут прятать надо три — 0x00, 0x01 и 0x02, потому что 0x01 и
 * 0x02 работают разделителями кадра (0x01 — начало срочного сообщения,
 * 0x02 — конец любого). Поверх этого всё ещё раз XOR'ится тройкой, чтобы в
 * эфир не уходили управляющие символы.
 *
 * Порт эталонной реализации LEGO (spike-prime-docs/examples/python/cobs.py),
 * байт в байт. Трогать формулы тут нельзя: хаб молча выбросит кадр, и снаружи
 * это выглядит как «хаб подключился и молчит».
 *
 * Именование: модуль зовётся `prime`, а не `spike`, потому что в docs/ слово
 * SPIKE уже занято разведками (STUDIO-SPIKE, 3D-PRINT-SPIKE — это «спайк»
 * в смысле исследования, а не LEGO SPIKE).
 */

/** Конец кадра. Он же — начало обычного (несрочного) сообщения. */
export const DELIMITER = 0x02
/** Начало срочного сообщения. Хаб его шлёт, мы — нет. */
export const PRIORITY_DELIMITER = 0x01
const NO_DELIMITER = 0xff
const COBS_CODE_OFFSET = DELIMITER
const MAX_BLOCK_SIZE = 84
const XOR = 0x03

/** COBS-кодирование: прячем 0x00, 0x01 и 0x02. */
function encode(data: Uint8Array): number[] {
  const buffer: number[] = []
  let codeIndex = 0
  let block = 0

  const beginBlock = () => {
    codeIndex = buffer.length
    buffer.push(NO_DELIMITER)
    block = 1
  }

  beginBlock()
  for (const byte of data) {
    if (byte > DELIMITER) {
      buffer.push(byte)
      block += 1
    }
    if (byte <= DELIMITER || block > MAX_BLOCK_SIZE) {
      if (byte <= DELIMITER) {
        buffer[codeIndex] = byte * MAX_BLOCK_SIZE + block + COBS_CODE_OFFSET
      }
      beginBlock()
    }
  }
  buffer[codeIndex] = block + COBS_CODE_OFFSET
  return buffer
}

/** Обратное преобразование. */
function decode(data: Uint8Array): Uint8Array {
  const buffer: number[] = []

  /** Из кодового байта достаём спрятанное значение и длину следующего блока. */
  const unescape = (code: number): [number | null, number] => {
    if (code === NO_DELIMITER) return [null, MAX_BLOCK_SIZE + 1]
    let value = Math.floor((code - COBS_CODE_OFFSET) / MAX_BLOCK_SIZE)
    let block = (code - COBS_CODE_OFFSET) % MAX_BLOCK_SIZE
    if (block === 0) {
      block = MAX_BLOCK_SIZE
      value -= 1
    }
    return [value, block]
  }

  if (data.length === 0) return new Uint8Array(0)
  let [value, block] = unescape(data[0]!)
  for (let i = 1; i < data.length; i++) {
    const byte = data[i]!
    block -= 1
    if (block > 0) {
      buffer.push(byte)
      continue
    }
    if (value !== null) buffer.push(value)
    ;[value, block] = unescape(byte)
  }
  return Uint8Array.from(buffer)
}

/** Сообщение → кадр, готовый к записи в RX-характеристику. */
export function pack(data: Uint8Array): Uint8Array {
  const buffer = encode(data)
  for (let i = 0; i < buffer.length; i++) buffer[i] = buffer[i]! ^ XOR
  buffer.push(DELIMITER) // сам разделитель не XOR'ится
  return Uint8Array.from(buffer)
}

/** Кадр (уже без завершающего 0x02 внутри — он тут отрезается) → сообщение. */
export function unpack(frame: Uint8Array): Uint8Array {
  if (frame.length === 0) return new Uint8Array(0)
  const start = frame[0] === PRIORITY_DELIMITER ? 1 : 0
  const end = frame[frame.length - 1] === DELIMITER ? frame.length - 1 : frame.length
  const unframed = new Uint8Array(Math.max(0, end - start))
  for (let i = 0; i < unframed.length; i++) unframed[i] = frame[start + i]! ^ XOR
  return decode(unframed)
}

/**
 * Сборщик кадров из нотификаций BLE.
 *
 * Эталонный пример LEGO кадры не собирает: он проверяет, что пакет кончается
 * на 0x02, и ругается, если нет. Нам так нельзя. MTU в Chrome бывает 23 байта,
 * а DeviceNotification с шестью портами в сотню байт не влезает — без сборки
 * телеметрия просто не приходила бы, и выглядело бы это как «датчики молчат».
 */
export class FrameReader {
  private buffer: number[] = []

  /** Скормить очередную нотификацию, забрать все целые сообщения. */
  push(chunk: DataView | Uint8Array): Uint8Array[] {
    const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    const out: Uint8Array[] = []
    for (const byte of bytes) {
      if (byte === DELIMITER) {
        // Пустой кадр — это просто «тишина между сообщениями», не ошибка.
        if (this.buffer.length > 0) out.push(unpack(Uint8Array.from(this.buffer)))
        this.buffer = []
        continue
      }
      this.buffer.push(byte)
    }
    return out
  }

  reset(): void {
    this.buffer = []
  }
}
