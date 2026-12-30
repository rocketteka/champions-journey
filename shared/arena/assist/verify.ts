import type { Brain, Challenge, DisciplineId, Trace } from '../core/types.ts'
import { validateBrain } from '../brain.ts'
import type { Debrief } from '../hints.ts'
import { randomFinishes } from '../gen.ts'
import { stepsHome } from '../core/grid.ts'
import { applyCalls, explainCall, type ToolCallLike } from './calls.ts'
import { previewRun, sec, type ArenaSnapshot } from './snapshot.ts'

/**
 * Проверка правки прогоном: Бип не предлагает то, чего не пробовал.
 *
 * Модель предлагает одно правило, и до того, как ребёнок увидит «Да,
 * сделай», воркер применяет его к мозгу из снимка и гоняет заезд на той же
 * карте. Стало хуже или не изменилось ничего — правка не годится, и модель
 * получает второй шанс с объяснением, что именно не сработало. Стало лучше
 * — ребёнок вместе с предложением слышит, что изменится: «робот перестанет
 * биться о стену, но до финиша ещё не доедет». Это дешевле любой
 * дополнительной подсказки модели: ядро считает заезд за миллисекунды и
 * никогда не ошибается в том, что случится.
 *
 * «Лучше» — не только финиш. Правильный первый шаг часто до финиша не
 * доводит: правило про стену убирает удары, а до шипов робот ещё не
 * доехал. Поэтому сравнение по порядку важности: доехал, аварии, съезды,
 * задания, звёзды, удары, пройденный путь, очки — и правка годится, если
 * по первому же отличию стало лучше.
 */

export interface Outcome {
  readonly finished: boolean
  /** Клеток до дома в конце заезда; 0 — доехал, большое число — не дойти. */
  readonly toFinish: number
  readonly ticks: number
  readonly crashes: number
  readonly bumps: number
  readonly off: number
  readonly tasks: number
  readonly stars: number
  readonly starsTotal: number
  readonly dist: number
  readonly score: number
}

export interface FixVerdict {
  readonly ok: boolean
  /** Почему не годится (для модели), или что стало лучше (для лога). */
  readonly note: string
  /** Одной фразой для ребёнка: что изменится, если сказать «да». `null` — сказать нечего. */
  readonly kid: string | null
  readonly before: Outcome | null
  readonly after: Outcome | null
}

/** Задание из снимка: ровно то, чего хватает ядру для заезда. */
export function challengeOf(s: ArenaSnapshot): Challenge {
  const c = s.challenge
  return {
    id: c.id,
    title: c.title,
    discipline: c.discipline as DisciplineId,
    map: [...c.map],
    blocks: c.blocks.map((b) => b.id) as Challenge['blocks'],
    limits: { maxRules: c.maxRules },
    scoring: { ...c.scoring },
    seed: c.seed,
    core: '',
    mapMode: c.mapMode,
    params: { ...c.params },
  }
}

const FAR = 9999

function outcomeOf(d: Debrief, trace: Trace, challenge: Challenge): Outcome {
  const last = trace.frames[trace.frames.length - 1]?.robots[0]
  const dist = trace.outcome.measures[0]?.dist ?? 0
  const home = d.finished || !last ? 0 : stepsHome(challenge.map, challenge.discipline, { x: last.x, y: last.y })
  return {
    finished: d.finished,
    toFinish: d.finished ? 0 : home < 0 ? FAR : home,
    ticks: d.ticks,
    crashes: d.crashes,
    bumps: d.bumps,
    off: d.off,
    tasks: (d.parked ? 1 : 0) + d.delivered,
    stars: d.stars,
    starsTotal: d.starsTotal,
    dist,
    score: d.score,
  }
}

/**
 * Вектор «чем больше, тем лучше» по порядку важности. Близость к финишу в
 * него нарочно не входит: на линии робот, честно повернувший за линией,
 * кончает дальше от флажка, чем робот, проскочивший прямо, — а учит именно
 * первое. Остановку робота ловит отдельная проверка (`immobile`).
 */
function rank(o: Outcome): number[] {
  return [o.finished ? 1 : 0, -o.crashes, -o.off, o.tasks, o.stars, -o.bumps, o.dist, o.score, -o.ticks]
}

/** Робот ехал, а после правки почти не сдвинулся: крутится на месте или встал. Ни один минус от этого не «лечение». */
const immobile = (before: Outcome, after: Outcome): boolean => !after.finished && before.dist >= 2 && after.dist < 2

const WORDS: readonly string[] = ['доехал', 'аварий в шипах', 'съездов с линии', 'заданий', 'звёзд', 'ударов о стену', 'пройдено клеток', 'очков', 'времени']

/** −1 хуже, 0 то же, 1 лучше — по первому отличию. */
function compare(a: Outcome, b: Outcome): { sign: -1 | 0 | 1; what: string } {
  const ra = rank(a)
  const rb = rank(b)
  for (let i = 0; i < ra.length; i++) {
    const x = ra[i] as number
    const y = rb[i] as number
    if (x === y) continue
    return { sign: y > x ? 1 : -1, what: WORDS[i] ?? '' }
  }
  return { sign: 0, what: '' }
}

function outcomeText(o: Outcome): string {
  const parts = [o.finished ? `доехал за ${sec(o.ticks)}` : 'не доехал']
  if (o.crashes) parts.push(`аварий ${o.crashes}`)
  if (o.bumps) parts.push(`ударов ${o.bumps}`)
  if (o.off) parts.push(`съездов ${o.off}`)
  if (o.starsTotal) parts.push(`звёзд ${o.stars} из ${o.starsTotal}`)
  parts.push(`очков ${o.score}`)
  return parts.join(', ')
}

/** Что ребёнок услышит вместе с предложением: только то, что стало лучше. */
export function kidText(before: Outcome | null, after: Outcome): string {
  const good: string[] = []
  if (after.finished && (!before || !before.finished)) good.push(`робот доедет до финиша за ${sec(after.ticks)}`)
  if (before && before.crashes > 0 && after.crashes === 0) good.push('перестанет влетать в шипы')
  else if (before && after.crashes < before.crashes) good.push('реже будет влетать в шипы')
  if (before && before.off > 0 && after.off === 0) good.push('перестанет съезжать с линии')
  else if (before && after.off < before.off) good.push('реже будет съезжать с линии')
  if (before && before.bumps > 0 && after.bumps === 0) good.push('перестанет биться о стену')
  else if (before && after.bumps < before.bumps) good.push('будет меньше биться о стену')
  if (before && after.tasks > before.tasks) good.push(after.tasks === 1 ? 'сделает задание' : `сделает заданий: ${after.tasks}`)
  if (before && after.stars > before.stars) good.push(`возьмёт звёзд: ${after.stars} из ${after.starsTotal}`)
  if (before && after.finished && before.finished && after.ticks < before.ticks) good.push(`доедет быстрее: за ${sec(after.ticks)}`)
  if (before && !after.finished && after.toFinish < before.toFinish && good.length === 0) good.push('проедет дальше, чем сейчас')
  if (before && after.score > before.score && good.length === 0) good.push(`очков станет ${after.score} вместо ${before.score}`)
  if (!before && !after.finished) good.push('робот поедет')
  if (good.length === 0) return ''
  const tail = !after.finished && good.every((g) => !g.startsWith('робот доедет')) ? ', но до финиша ещё не доедет' : ''
  return `Проверил: ${good.slice(0, 2).join(', ')}${tail}.`
}

/**
 * Прогнать правку. `ok: false` — не предлагать; `note` объясняет модели,
 * что случилось, её же словами про заезд.
 */
export function verifyCalls(s: ArenaSnapshot, calls: readonly ToolCallLike[]): FixVerdict {
  const challenge = challengeOf(s)
  const brain: Brain = s.brain.raw
  const preBefore = previewRun(challenge, brain)
  const before = preBefore ? outcomeOf(preBefore.debrief, preBefore.trace, challenge) : null

  let next: Brain
  try {
    next = applyCalls(brain, calls)
  } catch (err) {
    return { ok: false, note: `правка не применяется: ${err instanceof Error ? err.message : String(err)}`, kid: null, before, after: null }
  }
  const bad = validateBrain(next, challenge)
  if (bad.length > 0) return { ok: false, note: `после правки мозг не годится: ${bad.join('; ')}`, kid: null, before, after: null }

  const preAfter = previewRun(challenge, next)
  if (!preAfter) return { ok: false, note: 'после правки заезд не считается', kid: null, before, after: null }
  const after = outcomeOf(preAfter.debrief, preAfter.trace, challenge)
  const what = calls.map((c) => `«${explainCall(brain, c)}»`).join(', ')

  if (!before) {
    // До правки мозг не годился для заезда — любая годная правка уже шаг вперёд.
    return { ok: true, note: `до правки заезда не было; после: ${outcomeText(after)}`, kid: kidText(null, after) || null, before, after }
  }

  let note = `до правки: ${outcomeText(before)}; после ${what}: ${outcomeText(after)}`
  if (immobile(before, after)) return { ok: false, note: `${note} — робот ПЕРЕСТАЛ ЕХАТЬ (крутится на месте или стоит). Предложи другое или объясни словами без правки`, kid: null, before, after }
  const cmp = compare(before, after)
  if (challenge.mapMode === 'random') {
    const rb = randomFinishes(challenge, brain)
    const ra = randomFinishes(challenge, next)
    note += `; на пробных случайных картах доезжает ${ra.finished} из ${ra.total} (было ${rb.finished})`
  }
  if (cmp.sign < 0) return { ok: false, note: `${note} — стало ХУЖЕ (${cmp.what}). Предложи другое или объясни словами без правки`, kid: null, before, after }
  if (cmp.sign === 0) {
    // Ничего не поменялось. Убрать лишнее правило при штрафе — всё равно польза; остальное — пустая правка.
    const cleanup = calls.every((c) => c.tool === 'remove_rule') && (s.challenge.scoring.rules ?? 0) < 0
    if (cleanup) return { ok: true, note: `${note} — заезд тот же, правил меньше`, kid: 'Проверил: заезд не изменится, а лишнего правила не будет.', before, after }
    return { ok: false, note: `${note} — НИЧЕГО не изменилось: правка не про эту беду. Предложи другое или объясни словами без правки`, kid: null, before, after }
  }
  return { ok: true, note: `${note} — лучше (${cmp.what})`, kid: kidText(before, after) || null, before, after }
}
