import type { Frame, Trace } from './types.ts'

/**
 * Хэш трассы: одно короткое число на весь заезд. По нему тест детерминизма
 * сравнивает два прогона, а облачная функция — свой пересчёт с присланным.
 * FNV-1a на 32 битах, числа подмешиваются по байтам без промежуточной
 * строки: строка на 300 кадров была бы мегабайтом мусора.
 */
export function traceHash(trace: Trace): string {
  let h = 0x811c9dc5
  const mix = (n: number): void => {
    for (let i = 0; i < 4; i++) {
      h ^= (n >>> (i * 8)) & 0xff
      h = Math.imul(h, 0x01000193) >>> 0
    }
  }
  mix(trace.ticks)
  for (const frame of trace.frames) {
    mix(frame.tick)
    for (const r of frame.robots) {
      mix(r.x)
      mix(r.y)
      mix(r.dir)
      // Кубик в руке — бит в той же связке флагов: у заездов без кубиков хэш
      // остаётся тем же, что был до миссий.
      mix((r.busy ? 1 : 0) | (r.stun ? 2 : 0) | (r.finished ? 4 : 0) | (r.carrying ? 8 : 0))
      mix(r.stars)
      mix(r.rule)
    }
    for (const list of frame.taken) for (const idx of list) mix(idx)
    for (const list of frame.objects) for (const idx of list) mix(idx)
  }
  const KIND = { star: 1, crash: 2, bump: 3, finish: 4, stop: 5, timeout: 6, stall: 7, off: 8, park: 9, grab: 10, drop: 11, deliver: 12 }
  for (const e of trace.events) {
    mix(e.tick)
    mix(e.robot)
    mix(KIND[e.kind])
  }
  return h.toString(16).padStart(8, '0')
}

/** Кадр по тику с зажимом в границы: перемотка не должна уметь выйти за трассу. */
export function frameAt(trace: Trace, tick: number): Frame {
  const last = trace.frames.length - 1
  const i = tick < 0 ? 0 : tick > last ? last : tick
  return trace.frames[i] as Frame
}
