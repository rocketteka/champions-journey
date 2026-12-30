import type { Prog, ProgBlock } from './prog.ts'

/**
 * Симулятор динозавра: мир, робот и исполнитель программы — без DOM.
 *
 * В уроке программа едет на хаб, и мотор крутит настоящие ноги. В школе кода
 * хаба нет: ребёнок учится читать и собирать кубики, а «железо» — это
 * трёхмерный динозавр на экране. Чтобы он двигался честно, здесь то же
 * поведение, что у настоящего рантайма (`editor/runtime.ts`): мотор
 * включается и не выключается сам, «стоп» ловится на каждой паузе, датчик
 * опрашивается с паузой в полсотни миллисекунд. Разница одна: мотор — это
 * число `power`, ладонь перед носом — флаг `hand`, наклон — слово `tilt`.
 *
 * Мир считает **отчёт** прогона: сколько секунд мотор крутился вперёд, был
 * ли «бум» (динозавр шёл в ладонь), остановился ли он, увидев её, звучал ли,
 * что показывал на экране. По отчёту сценарий занятия (`lessons.ts`) решает,
 * куда идти дальше — так же, как разбор заезда на арене.
 *
 * Время — через `Clock`: на странице это настоящие таймеры, в тесте —
 * виртуальные часы, которые прокручивают мир мгновенно. Поэтому один и тот
 * же сценарий проверяется в `node --test` и исполняется на экране.
 */

export type Tilt = 'вперёд' | 'назад' | 'влево' | 'вправо' | 'ровно'

export const TILT_BY_KEY: Readonly<Record<string, Tilt>> = {
  FORWARD: 'вперёд', BACKWARD: 'назад', LEFT: 'влево', RIGHT: 'вправо', NONE: 'ровно',
}

/** Что происходит по ходу прогона: сценарий сам ставит ладонь и наклоняет. */
export interface Cue {
  /** Секунда прогона. */
  readonly at: number
  readonly hand?: boolean
  readonly tilt?: Tilt
  /** Что сказать (страница), — миру это не нужно. */
  readonly say?: string
  /** Куда показать кольцом (страница). */
  readonly point?: string
}

export type Outcome = 'ended' | 'stopped' | 'limit' | 'error'

export interface Report {
  outcome: Outcome
  error: string | null
  /** Длительность прогона. */
  seconds: number
  forwardSec: number
  backwardSec: number
  maxPower: number
  /** Путь вперёд в длинах динозавра: полная мощность — одна длина в секунду. */
  distance: number
  /** Дошёл до цели (`goal`), если она была. */
  reached: boolean
  /** Шёл вперёд в ладонь дольше полсекунды. */
  bumps: number
  /** Ладонь появилась на ходу — и мотор встал в течение секунды. */
  stopsAtHand: number
  /** Ладонь убрали, пока стоял, — и снова пошёл. */
  resumes: number
  sounds: number
  faces: string[]
  /** Сколько секунд мотор крутился при каждом наклоне. */
  tiltMotorSec: Record<Tilt, number>
  /** Сколько раз мощность менялась. */
  powerChanges: number
}

const freshReport = (): Report => ({
  outcome: 'ended', error: null, seconds: 0, forwardSec: 0, backwardSec: 0, maxPower: 0,
  distance: 0, reached: false, bumps: 0, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [],
  tiltMotorSec: { 'вперёд': 0, 'назад': 0, 'влево': 0, 'вправо': 0, 'ровно': 0 }, powerChanges: 0,
})

export interface WorldOptions {
  /** Цель в длинах динозавра впереди. */
  readonly goal?: number
  readonly cues?: readonly Cue[]
  /** Секунда, на которой прогон обрывается сам (виртуальные часы). */
  readonly limit?: number
}

/** Сколько секунд идти в ладонь, чтобы это считалось «бум». */
const BUMP_AFTER = 0.55

export class World {
  power = 0
  hand = false
  tilt: Tilt = 'ровно'
  screen: string | null = null
  tone: { freq: number; until: number } | null = null
  distance = 0
  /** Секунды с начала прогона. */
  time = 0
  report: Report = freshReport()
  readonly goal: number | null
  readonly limit: number | null
  onCue: ((cue: Cue) => void) | null = null
  onBump: (() => void) | null = null
  onReach: (() => void) | null = null
  onBeep: ((freq: number, seconds: number) => void) | null = null

  private cues: readonly Cue[]
  private cueAt = 0
  private pushSec = 0
  private bumpedThisHand = false
  private watchStop: number | null = null
  private watchResume: number | null = null

  constructor(options: WorldOptions = {}) {
    this.goal = options.goal ?? null
    this.limit = options.limit ?? null
    this.cues = [...(options.cues ?? [])].sort((a, b) => a.at - b.at)
  }

  /** Новый прогон: мотор стоит, ладони нет, наклон ровный, отчёт чистый. */
  reset(): void {
    this.power = 0
    this.hand = false
    this.tilt = 'ровно'
    this.screen = null
    this.tone = null
    this.distance = 0
    this.time = 0
    this.report = freshReport()
    this.cueAt = 0
    this.pushSec = 0
    this.bumpedThisHand = false
    this.watchStop = null
    this.watchResume = null
  }

  setPower(p: number): void {
    const next = Math.max(-100, Math.min(100, Math.round(p)))
    if (next === this.power) return
    this.power = next
    this.report.powerChanges++
    this.report.maxPower = Math.max(this.report.maxPower, Math.abs(next))
    if (next === 0 && this.watchStop !== null) {
      this.report.stopsAtHand++
      this.watchStop = null
    }
    if (next > 0 && this.watchResume !== null) {
      this.report.resumes++
      this.watchResume = null
    }
  }

  setHand(on: boolean): void {
    if (on === this.hand) return
    this.hand = on
    if (on) {
      if (this.power > 0) this.watchStop = this.time
      this.watchResume = null
    } else {
      this.pushSec = 0
      this.bumpedThisHand = false
      this.watchStop = null
      if (this.power === 0) this.watchResume = this.time
    }
  }

  beep(freq: number, seconds: number): void {
    this.tone = { freq, until: this.time + seconds }
    this.report.sounds++
    this.onBeep?.(freq, seconds)
  }

  show(what: string | null): void {
    this.screen = what
    if (what) this.report.faces.push(what)
  }

  /** Прокрутить мир на `dt` секунд: путь, бум, наблюдения для отчёта. */
  advance(dt: number): void {
    this.time += dt
    this.report.seconds = this.time

    while (this.cueAt < this.cues.length && (this.cues[this.cueAt] as Cue).at <= this.time) {
      const cue = this.cues[this.cueAt++] as Cue
      if (cue.hand !== undefined) this.setHand(cue.hand)
      if (cue.tilt !== undefined) this.tilt = cue.tilt
      this.onCue?.(cue)
    }

    if (this.tone && this.time >= this.tone.until) this.tone = null

    if (this.power > 0) {
      this.report.forwardSec += dt
      this.distance += (this.power / 100) * dt
      this.report.tiltMotorSec[this.tilt] += dt
    } else if (this.power < 0) {
      this.report.backwardSec += dt
      this.distance += (this.power / 100) * dt
      this.report.tiltMotorSec[this.tilt] += dt
    }

    if (this.goal !== null && !this.report.reached && this.distance >= this.goal) {
      this.report.reached = true
      this.onReach?.()
    }

    // В ладонь: полсекунды напора — и «бум», один на каждую ладонь.
    if (this.hand && this.power > 0) {
      this.pushSec += dt
      if (this.pushSec >= BUMP_AFTER && !this.bumpedThisHand) {
        this.bumpedThisHand = true
        this.report.bumps++
        this.onBump?.()
      }
    } else {
      this.pushSec = 0
    }

    // Не остановился за секунду — значит, ладони не заметил.
    if (this.watchStop !== null && this.time - this.watchStop > 1) this.watchStop = null
    if (this.watchResume !== null && this.time - this.watchResume > 1.5) this.watchResume = null
  }
}

// ─── часы ────────────────────────────────────────────────────────────────────

export class Aborted extends Error {
  readonly outcome: Outcome

  constructor(outcome: Outcome) {
    super(outcome === 'stopped' ? 'Программа остановлена' : 'Время вышло')
    this.name = 'Aborted'
    this.outcome = outcome
  }
}

export interface Clock {
  sleep(ms: number, signal: AbortSignal): Promise<void>
}

const abortOutcome = (signal: AbortSignal): Outcome => (signal.reason === 'limit' ? 'limit' : 'stopped')

/** Настоящие таймеры — для страницы. Мир при этом крутит сама страница. */
export const realClock: Clock = {
  sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Aborted(abortOutcome(signal)))
        return
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort)
        resolve()
      }, Math.max(0, ms))
      const onAbort = (): void => {
        clearTimeout(timer)
        reject(new Aborted(abortOutcome(signal)))
      }
      signal.addEventListener('abort', onAbort, { once: true })
    })
  },
}

/**
 * Виртуальные часы — для теста: «поспать» значит прокрутить мир вперёд
 * шагами по `step` секунд, мгновенно. Предел `world.limit` обрывает прогон
 * так же, как на странице это делает таймер.
 */
export function virtualClock(world: World, step = 0.05): Clock {
  return {
    async sleep(ms, signal) {
      let left = ms / 1000
      do {
        if (signal.aborted) throw new Aborted(abortOutcome(signal))
        if (world.limit !== null && world.time >= world.limit) throw new Aborted('limit')
        const dt = Math.min(step, left)
        world.advance(dt)
        left -= dt
        await Promise.resolve()
      } while (left > 1e-9)
    },
  }
}

// ─── робот ───────────────────────────────────────────────────────────────────

/** Та же библиотека, что видит программа на настоящем хабе, только мир — на экране. */
export class SimRobot {
  private speedValue = 60
  private dir: 1 | -1 = 1
  private signal: AbortSignal = new AbortController().signal
  private world: World
  private clock: Clock

  constructor(world: World, clock: Clock) {
    this.world = world
    this.clock = clock
  }

  reset(signal: AbortSignal): void {
    this.speedValue = 60
    this.dir = 1
    this.signal = signal
  }

  private check(): void {
    if (this.signal.aborted) throw new Aborted(abortOutcome(this.signal))
  }

  private apply(): void {
    this.world.setPower(this.speedValue * this.dir)
  }

  async speed(value: number): Promise<void> {
    this.check()
    this.speedValue = Math.max(0, Math.min(100, Number(value) || 0))
    if (this.world.power !== 0) this.apply()
  }

  async forward(): Promise<void> {
    this.check()
    this.dir = 1
    this.apply()
  }

  async backward(): Promise<void> {
    this.check()
    this.dir = -1
    this.apply()
  }

  async on(): Promise<void> {
    this.check()
    this.apply()
  }

  async off(): Promise<void> {
    this.check()
    this.world.setPower(0)
  }

  wait(seconds: number): Promise<void> {
    this.check()
    return this.clock.sleep((Number(seconds) || 0) * 1000, this.signal)
  }

  /** Звук блокирует программу на свою длину — как `sound.beep` на хабе. */
  async sound(freq: number, seconds: number): Promise<void> {
    this.check()
    const s = Math.max(0.1, Number(seconds) || 0)
    this.world.beep(freq, s)
    await this.wait(s)
  }

  async screen(what: string): Promise<void> {
    this.check()
    this.world.show(what === 'OFF' ? null : what)
  }

  tilt(): Tilt {
    return this.world.tilt
  }

  isNear(): boolean {
    return this.world.hand
  }

  isFar(): boolean {
    return !this.world.hand
  }

  private async until(ready: () => boolean): Promise<void> {
    while (!ready()) await this.wait(0.05)
    this.check()
  }

  waitTilt(t: Tilt): Promise<void> {
    return this.until(() => this.world.tilt === t)
  }

  waitNear(): Promise<void> {
    return this.until(() => this.world.hand)
  }

  waitFar(): Promise<void> {
    return this.until(() => !this.world.hand)
  }
}

// ─── исполнитель ─────────────────────────────────────────────────────────────

export interface RunOptions {
  readonly world: World
  readonly clock: Clock
  readonly signal: AbortSignal
  /** Блок начал исполняться — подсветить на холсте. */
  readonly highlight?: (id: string | null) => void
}

const num = (v: string | number | undefined, fallback: number): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Исполняет дерево программы: те же кубики, тот же порядок, что генератор
 * урока превращает в код для хаба. Возвращает отчёт мира — мотор в конце
 * всегда выключен, как `stopAll()` у настоящего хаба.
 */
export async function runProgram(prog: Prog, options: RunOptions): Promise<Report> {
  const { world, clock, signal } = options
  const robot = new SimRobot(world, clock)
  world.reset()
  robot.reset(signal)

  const step = async (b: ProgBlock): Promise<void> => {
    if (signal.aborted) throw new Aborted(abortOutcome(signal))
    options.highlight?.(b.id ?? null)
    await Promise.resolve()
  }
  const loop = (): Promise<void> => clock.sleep(10, signal)

  const exec = async (nodes: Prog): Promise<void> => {
    for (const b of nodes) {
      await step(b)
      const f = b.fields
      switch (b.type) {
        case 'robolab_motor_on':
          if (f.STATE === 'OFF') await robot.off()
          else await robot.on()
          break
        case 'robolab_motor_speed':
          await robot.speed(num(f.SPEED, 60))
          break
        case 'robolab_motor_direction':
          if (f.DIRECTION === 'BACKWARD') await robot.backward()
          else await robot.forward()
          break
        case 'robolab_motor_for':
          if (f.DIRECTION === 'BACKWARD') await robot.backward()
          else await robot.forward()
          await robot.wait(num(f.SECONDS, 1))
          await robot.off()
          break
        case 'robolab_wait':
          await robot.wait(num(f.SECONDS, 1))
          break
        case 'robolab_repeat': {
          const times = Math.max(0, Math.round(num(f.TIMES, 1)))
          for (let i = 0; i < times; i++) {
            await exec(b.body)
            await loop()
          }
          break
        }
        case 'robolab_forever':
          for (;;) {
            await exec(b.body)
            await loop()
          }
        case 'robolab_if_tilt':
          if (robot.tilt() === (TILT_BY_KEY[String(f.TILT)] ?? 'ровно')) await exec(b.body)
          break
        case 'robolab_wait_tilt':
          await robot.waitTilt(TILT_BY_KEY[String(f.TILT)] ?? 'ровно')
          break
        case 'robolab_if_distance':
          if (f.DISTANCE === 'NEAR' ? robot.isNear() : robot.isFar()) await exec(b.body)
          break
        case 'robolab_wait_distance':
          if (f.DISTANCE === 'NEAR') await robot.waitNear()
          else await robot.waitFar()
          break
        case 'robolab_sound':
          await robot.sound(num(f.NOTE, 440), num(f.SECONDS, 0.5))
          break
        case 'robolab_screen':
          await robot.screen(String(f.WHAT ?? 'OFF'))
          break
        default:
          // Кнопка, датчик цвета, лампочка WeDo — их в школе кода нет; пропускаем.
          break
      }
    }
  }

  try {
    await exec(prog)
    world.report.outcome = 'ended'
  } catch (error) {
    if (error instanceof Aborted) {
      world.report.outcome = error.outcome
    } else {
      world.report.outcome = 'error'
      world.report.error = error instanceof Error ? error.message : String(error)
    }
  } finally {
    world.setPower(0)
    world.tone = null
    options.highlight?.(null)
  }
  return world.report
}
