import { ruleText, TICKS_PER_SECOND, type ArenaEvent, type Brain, type Frame, type Trace } from '../../shared/arena/index'
import type { ArenaView } from './render/view'
import { sfx } from '../ui/sound'

/**
 * Показ заезда: трасса из ядра → кадры в картинке.
 *
 * Ядро отдало кадр на тик, десять в секунду. Между кадрами картинка едет
 * плавно: у показа своя дробная позиция в тиках, и на каждом кадре экрана
 * он отдаёт картинке два соседних кадра трассы и долю пути между ними.
 * Целые числа ядра при этом не тронуты — дробь живёт только здесь.
 *
 * Перемотка — это другое число в `pos`, и назад она стоит столько же, сколько
 * вперёд: мир уже посчитан целиком. Поэтому шаг по тикам и «в начало» —
 * по строчке.
 *
 * Сочность привязана к входу в тик: искры за звезду, тряска за шипы и
 * конфетти на финише проигрываются, когда показ переступает границу тика
 * вперёд. При перемотке они молчат — иначе прыжок в конец давал бы залп
 * из всех событий заезда разом.
 *
 * Последние две секунды перед финишем своего робота идут замедленно, как
 * повтор в спорте: ребёнок должен увидеть, как именно он доехал.
 */

export interface Player {
  play(): void
  pause(): void
  toggle(): void
  step(delta: 1 | -1): void
  seek(tick: number): void
  setSpeed(x: 1 | 2): void
  readonly tick: number
  readonly playing: boolean
  destroy(): void
}

export interface PlayerOptions {
  readonly trace: Trace
  readonly view: ArenaView
  /** Мозги в том же порядке, что роботы в трассе; облачко берёт текст правила отсюда. */
  readonly brains: readonly Brain[]
  /** Вход в тик: какое правило рулит своим роботом (−1 — никакое). */
  onTick?(tick: number, rule: number): void
  onEnd?(): void
}

/** Сколько тиков перед финишем показывать замедленно и во сколько раз. */
const SLOW_TICKS = 20
const SLOW_RATE = 0.4

export function createPlayer(opts: PlayerOptions): Player {
  const { trace, view, brains } = opts
  const last = trace.ticks

  // События по тику, чтобы на входе в тик не перебирать весь список.
  const byTick: ArenaEvent[][] = []
  for (const e of trace.events) (byTick[e.tick] ??= []).push(e)

  const finish0 = trace.events.find((e) => e.kind === 'finish' && e.robot === 0)?.tick ?? null

  let pos = 0
  let tick = -1
  let speed: 1 | 2 = 1
  let playing = false
  let raf = 0
  let lastNow = 0
  let bubble: string | null = null
  let destroyed = false

  const frame = (t: number): Frame => trace.frames[Math.min(Math.max(t, 0), last)] ?? trace.frames[0]!

  /** Облачко над своим роботом: правило, которое им сейчас рулит. */
  function speakBubble(f: Frame): void {
    const r = f.robots[0]
    const rule = r ? r.rule : -1
    const r0 = rule >= 0 ? brains[0]?.rules[rule] : undefined
    // Оглушённым роботом не правит ни одно правило, и пустое облачко в этот
    // момент читается как «показ сломался». Говорим, что случилось.
    const text = r?.stun ? 'Ой, шипы!' : r0 ? ruleText(r0) : null
    if (text === bubble) return
    bubble = text
    view.bubble(0, text)
  }

  /**
   * Сочность и звук за события тика. Свой робот — всё; призраки — только
   * финиш: тряска камеры за чужие шипы сбивала бы с толку, а как соперник
   * пересёк черту, увидеть надо.
   */
  function fx(t: number): void {
    for (const e of byTick[t] ?? []) {
      if (e.robot !== 0 && e.kind !== 'finish') continue
      view.fx(e)
      if (e.robot !== 0) continue
      if (e.kind === 'star') sfx('ok')
      else if (e.kind === 'crash') sfx('nope')
      else if (e.kind === 'bump') sfx('tap')
      else if (e.kind === 'finish') sfx('win')
      else if (e.kind === 'off') sfx('nope')
      else if (e.kind === 'park' || e.kind === 'grab' || e.kind === 'deliver') sfx('ok')
      else if (e.kind === 'drop') sfx('tap')
    }
  }

  function enter(t: number, withFx: boolean): void {
    tick = t
    const f = frame(t)
    if (withFx) fx(t)
    speakBubble(f)
    const r = f.robots[0]
    opts.onTick?.(t, r ? r.rule : -1)
  }

  function draw(): void {
    const t = Math.floor(pos)
    const f = frame(t)
    const next = t < last ? frame(t + 1) : null
    view.show(f, next, Math.min(pos - t, 0.999))
  }

  function stopLoop(): void {
    cancelAnimationFrame(raf)
    raf = 0
  }

  function loop(now: number): void {
    if (!playing || destroyed) return
    const dt = Math.min((now - lastNow) / 1000, 0.1)
    lastNow = now
    const t = Math.floor(pos)
    const slow = finish0 !== null && t >= finish0 - SLOW_TICKS && t < finish0 ? SLOW_RATE : 1
    pos += dt * TICKS_PER_SECOND * speed * slow

    if (pos >= last) {
      pos = last
      // Пересечённые тики проигрываются каждый: иначе при ×2 звезда между
      // кадрами экрана пропадала бы без искр.
      for (let k = tick + 1; k <= last; k += 1) enter(k, true)
      draw()
      playing = false
      stopLoop()
      opts.onEnd?.()
      return
    }

    const nt = Math.floor(pos)
    for (let k = tick + 1; k <= nt; k += 1) enter(k, true)
    draw()
    raf = requestAnimationFrame(loop)
  }

  function play(): void {
    if (destroyed) return
    if (pos >= last) {
      pos = 0
      tick = -1
    }
    if (playing) return
    playing = true
    lastNow = performance.now()
    if (tick < 0) enter(0, true)
    draw()
    stopLoop()
    raf = requestAnimationFrame(loop)
  }

  function pause(): void {
    playing = false
    stopLoop()
  }

  function seek(t: number): void {
    if (destroyed) return
    const c = Math.min(Math.max(Math.floor(t), 0), last)
    pos = c
    enter(c, false)
    draw()
  }

  // Стартовый кадр показываем сразу: роботы на старте до нажатия «play».
  enter(0, false)
  draw()

  return {
    play,
    pause,
    toggle() {
      if (playing) pause()
      else play()
    },
    step(delta) {
      pause()
      seek(Math.floor(pos) + delta)
      sfx('step')
    },
    seek,
    setSpeed(x) {
      speed = x
    },
    get tick() {
      return Math.floor(pos)
    },
    get playing() {
      return playing
    },
    destroy() {
      destroyed = true
      pause()
      view.bubble(0, null)
    },
  }
}
