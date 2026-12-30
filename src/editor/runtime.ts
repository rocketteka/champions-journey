import { DeviceType } from '../protocol/messages'
import type { SmartHub } from '../hub/smarthub'

/**
 * Библиотека `robot` — единственное, что видит программа ребёнка,
 * собранная из блоков или написанная руками.
 *
 * Правила, которым тут всё подчиняется:
 * - имена читаемые, их не стыдно показать в справке и в уроке;
 * - всё, что дёргает железо, асинхронное: BLE-запись возвращает промис;
 * - каждый метод проверяет флаг останова, поэтому «Стоп» работает и в
 *   рукописном коде, где нет служебных вызовов подсветки;
 * - датчика нет — не падаем, возвращаем нейтральное значение.
 */

export class ProgramAborted extends Error {
  constructor() {
    super('Программа остановлена')
    this.name = 'ProgramAborted'
  }
}

/** Наклон, как его видит ребёнок. */
export type Tilt = 'вперёд' | 'назад' | 'влево' | 'вправо' | 'ровно'

const LED_NAMES = [
  'выключить', 'розовый', 'фиолетовый', 'синий', 'голубой',
  'бирюзовый', 'зелёный', 'жёлтый', 'оранжевый', 'красный', 'белый',
] as const

/** Ноты одной октавы, чтобы в коде можно было писать словом, а не частотой. */
export const NOTES: Record<string, number> = {
  'до': 262, 'ре': 294, 'ми': 330, 'фа': 349, 'соль': 392, 'ля': 440, 'си': 494,
}

export class Robot {
  /** Наклон считается наклоном начиная с этого значения по оси. */
  static TILT_THRESHOLD = 30
  /** Ближе этого «что-то близко». Шкала датчика движения примерно 0-10. */
  static NEAR_THRESHOLD = 5

  private currentSpeed = 60
  private direction: 1 | -1 = 1
  private signal: AbortSignal | null = null
  private warned = new Set<string>()

  constructor(private hub: SmartHub, private onWarning: (message: string) => void) {}

  /** Новый запуск: настройки по умолчанию, свежий сигнал останова. */
  reset(signal: AbortSignal): void {
    this.currentSpeed = 60
    this.direction = 1
    this.signal = signal
    this.warned.clear()
  }

  /** Каждый публичный метод начинается с этого: иначе «Стоп» не поймать. */
  private checkAborted(): void {
    if (this.signal?.aborted) throw new ProgramAborted()
  }

  private motor() {
    this.checkAborted()
    try {
      return this.hub.motor()
    } catch {
      throw new Error('Мотор не воткнут. Вставь его в порт 1 или 2 и запусти снова.')
    }
  }

  // ----------------------------------------------------------------- мотор

  /** Скорость от 0 до 100. Ниже 15 мотор не проворачивается. */
  async speed(value: number): Promise<void> {
    this.checkAborted()
    this.currentSpeed = Math.max(0, Math.min(100, Number(value) || 0))
    if (this.motor().power !== 0) await this.on()
  }

  /** Крутить вперёд. Можно сразу задать скорость: robot.forward(80). */
  async forward(value?: number): Promise<void> {
    if (value != null) this.currentSpeed = Math.max(0, Math.min(100, Number(value) || 0))
    this.direction = 1
    await this.on()
  }

  /** Крутить назад. */
  async backward(value?: number): Promise<void> {
    if (value != null) this.currentSpeed = Math.max(0, Math.min(100, Number(value) || 0))
    this.direction = -1
    await this.on()
  }

  /** Включить мотор с текущей скоростью и направлением. */
  async on(): Promise<void> {
    await this.motor().run(this.currentSpeed * this.direction)
  }

  /** Остановить мотор. */
  async off(): Promise<void> {
    await this.motor().stop()
  }

  /** То же, что off. Так привычнее тем, кто писал на Scratch. */
  async stop(): Promise<void> {
    await this.off()
  }

  // ----------------------------------------------------------------- пауза

  /** Пауза в секундах. Прерывается кнопкой «Стоп», а не досиживает до конца. */
  wait(seconds: number): Promise<void> {
    this.checkAborted()
    const signal = this.signal
    return new Promise((resolve, reject) => {
      const timer = setTimeout(done, Math.max(0, (Number(seconds) || 0) * 1000))
      function done() {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        resolve()
      }
      function onAbort() {
        clearTimeout(timer)
        reject(new ProgramAborted())
      }
      signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  // ------------------------------------------------------------ звук и свет

  /** Звук: частота в герцах или название ноты, длительность в секундах. */
  async sound(note: number | string, seconds = 0.5): Promise<void> {
    this.checkAborted()
    const frequency = typeof note === 'string' ? (NOTES[note] ?? 440) : note
    await this.hub.piezo.play(frequency, (Number(seconds) || 0) * 1000)
  }

  /** Лампочка: номер цвета 0-10 или название, например robot.led('красный'). */
  async led(color: number | string): Promise<void> {
    this.checkAborted()
    const index = typeof color === 'string' ? LED_NAMES.indexOf(color as never) : Number(color)
    if (index < 0) throw new Error(`Нет такого цвета: ${color}. Смотри справку.`)
    await this.hub.led.color(index)
  }

  // ------------------------------------------------------------- датчики

  private axes(): { x: number; y: number } | null {
    const port = this.hub.ports.find((d) => d.typeId === DeviceType.TILT)?.port
    if (port == null) return null
    const reading = this.hub.reading(port)
    if (!reading || reading.raw.length < 2) return null
    const signed = (byte: number) => (byte > 127 ? byte - 256 : byte)
    return { x: signed(reading.raw[0]!), y: signed(reading.raw[1]!) }
  }

  /** Куда наклонён датчик: 'вперёд', 'назад', 'влево', 'вправо' или 'ровно'. */
  tilt(): Tilt {
    const axes = this.axes()
    if (!axes) {
      this.warnOnce('tilt', 'Датчик наклона молчит. Воткнут ли он в порт?')
      return 'ровно'
    }
    const t = Robot.TILT_THRESHOLD
    if (axes.y > t) return 'вперёд'
    if (axes.y < -t) return 'назад'
    if (axes.x > t) return 'вправо'
    if (axes.x < -t) return 'влево'
    return 'ровно'
  }

  tiltForward(): boolean { return this.tilt() === 'вперёд' }
  tiltBackward(): boolean { return this.tilt() === 'назад' }
  tiltLeft(): boolean { return this.tilt() === 'влево' }
  tiltRight(): boolean { return this.tilt() === 'вправо' }
  tiltNone(): boolean { return this.tilt() === 'ровно' }

  /** Расстояние с датчика движения, примерно от 0 до 10. Датчика нет — 10. */
  distance(): number {
    const port = this.hub.ports.find((d) => d.typeId === DeviceType.MOTION)?.port
    if (port == null) {
      this.warnOnce('motion', 'Датчик движения молчит. Воткнут ли он в порт?')
      return 10
    }
    const reading = this.hub.reading(port)
    if (!reading) return 10
    if (reading.value != null && Number.isFinite(reading.value)) return reading.value
    return reading.raw.length > 0 ? reading.raw[0]! : 10
  }

  isNear(): boolean { return this.distance() < Robot.NEAR_THRESHOLD }
  isFar(): boolean { return this.distance() >= Robot.NEAR_THRESHOLD }

  // ------------------------------------------------------------- ожидание

  /**
   * Ждать, пока условие не станет истинным.
   *
   * Пауза между проверками обязательна: показания приходят нотификациями BLE,
   * а без паузы цикл не отдаёт управление и они просто не успевают дойти —
   * программа зависла бы навсегда. Заодно на этой же паузе ловится «Стоп».
   */
  private async until(ready: () => boolean): Promise<void> {
    while (!ready()) await this.wait(0.05)
    this.checkAborted()
  }

  /** Ждать, пока датчик наклона не окажется в этом положении. */
  waitTilt(direction: Tilt): Promise<void> {
    return this.until(() => this.tilt() === direction)
  }

  /** Ждать, пока перед датчиком движения что-нибудь не появится. */
  waitNear(): Promise<void> {
    return this.until(() => this.isNear())
  }

  /** Ждать, пока перед датчиком движения не станет пусто. */
  waitFar(): Promise<void> {
    return this.until(() => this.isFar())
  }

  /** Заряд хаба в процентах. */
  battery(): number {
    return this.hub.batteryLevel ?? 0
  }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return
    this.warned.add(key)
    this.onWarning(message)
  }
}
