import type { ArenaEvent, Brain, Cell, Challenge, CondId, Dir, MapData, Measures, Rule, Trace } from '../core/types.ts'
import { TICKS_PER_SECOND, isPlain } from '../core/types.ts'
import { DX, DY, countCells, parseMap, stepsHome } from '../core/grid.ts'
import { needsPick, simulate } from '../core/simulate.ts'
import { ARG_TEXT, BLOCKS, BLOCK_LIST, actionText, blockText, flatActions, ruleText } from '../blocks/index.ts'
import { disciplineById } from '../disciplines/index.ts'
import { validateBrain } from '../brain.ts'
import { debrief, type Debrief } from '../hints.ts'
import { randomFinishes } from '../gen.ts'
import { scoreBreakdown } from '../scoring.ts'
import { addRuleCall, type ToolCallLike } from './calls.ts'

/**
 * Снимок арены для Бипа: задание, мозг, заезд, проблемы, лига.
 *
 * Лежит в ядре, а не рядом с виджетом, потому что его читают трое: браузер
 * (`src/assist/modules/arena.ts`), проверка правок на воркере
 * (`verify.ts`) и `scripts/try-assist.mjs` под node. Форма одна — подсказка
 * воркера от неё не разойдётся.
 *
 * ЗАЕЗД СЧИТАЕТСЯ ЗДЕСЬ, А НЕ БЕРЁТСЯ У СТРАНИЦЫ. Ядро детерминировано:
 * тот же мозг на той же карте даёт ту же трассу, что ребёнок видел на
 * сцене. Поэтому снимок всегда знает, чем кончается текущий мозг, — даже
 * если ребёнок правил его и ещё не жал «Поехали». Страница сообщает только
 * `watched`: смотрел ли ребёнок этот заезд. Иначе половина вопросов
 * приходила бы к модели с «заезда нет», и Бип гадал бы о том, что ядро
 * знает точно.
 *
 * Что уезжает — данные без имени ребёнка: карта, правила, цифры заезда,
 * состояние попытки в лиге (статус и очки, не имя).
 */

export interface LeagueInfo {
  readonly title: string
  readonly week: number
  /** «Приём открыт · осталось 2 ч» — той же строкой, что на экране. */
  readonly state: string
  readonly open: boolean
  readonly signedIn: boolean
  readonly mine: {
    readonly status: string
    readonly score: number | null
    readonly rank: number | null
    readonly attempt: number
    readonly error: string | null
  } | null
}

export interface ArenaSnapshot {
  readonly challenge: {
    readonly id: string
    readonly title: string
    readonly discipline: string
    /** Что в этой игре надо сделать, словами дисциплины. */
    readonly goal: string
    readonly mapMode: 'fixed' | 'random'
    readonly params: Record<string, number>
    readonly map: readonly string[]
    readonly seed: number
    readonly size: { readonly w: number; readonly h: number }
    /** Разрешённые блоки: id, подпись и варианты словами — модель отвечает id, а говорит словами. */
    readonly blocks: readonly { id: string; text: string; args: readonly string[] }[]
    /** Блоки этой игры, которых в задании НЕТ: их нельзя ни предлагать, ни обещать. */
    readonly missing: readonly { id: string; text: string }[]
    readonly maxRules: number
    readonly scoring: Record<string, number>
    /** Звёзды берутся блоком «взять», а не сами при въезде. */
    readonly starsByHand: boolean
    /** Что есть на карте: звёзд, шипов, столбиков внутри рамки, клеток линии, парковок, кубиков, синих площадок. */
    readonly cells: { stars: number; spikes: number; pillars: number; line: number; park: number; cubes: number; blue: number }
    readonly hasFinish: boolean
  }
  readonly brain: {
    readonly rules: readonly {
      readonly i: number
      readonly text: string
      readonly when: { id: string; arg?: string }
      /** Обычное действие — `{ id, arg? }`; управление — `{ text }` словами. */
      readonly do: readonly ({ readonly id: string; readonly arg?: string } | { readonly text: string })[]
    }[]
    /** Мозг как есть — для прогона правки на воркере. */
    readonly raw: Brain
    readonly count: number
    readonly limit: number
    readonly full: boolean
    /** Что с мозгом не так по устройству, без заезда: мёртвые правила, датчики, которым на этой карте нечего видеть. */
    readonly notes: readonly string[]
  }
  readonly run: {
    /** Ребёнок видел этот заезд на сцене (жал «Поехали» и мозг с тех пор не менял). */
    readonly watched: boolean
    readonly finished: boolean
    readonly ticks: number
    readonly seconds: number
    readonly stars: number
    readonly starsTotal: number
    readonly crashes: number
    readonly bumps: number
    readonly score: number
    /** Главная мера игры словами: «съездов: 2», «задания: 1 из 2». */
    readonly stat: string
    readonly off: number
    readonly parked: boolean
    readonly delivered: number
    readonly used: readonly number[]
    readonly never: readonly number[]
    readonly keyEvent: string | null
    /** Правило, которое вело робота в ключевой момент (индекс), или −1. */
    readonly ruleAtKey: number
    /** Табличная подсказка ядра. Модель её видит, но не обязана повторять. */
    readonly hint: string | null
    /** Правило из подсказки ядра словами, если подсказка приносит его с собой. */
    readonly hintRule: string | null
    /** То же правило готовым вызовом `add_rule`: модель и локальный Бип предлагают его как есть. */
    readonly hintCall: ToolCallLike | null
    /** Где робот кончил заезд и что вокруг. */
    readonly end: {
      readonly x: number
      readonly y: number
      readonly facing: string
      readonly under: string
      readonly ahead: string
      readonly left: string
      readonly right: string
      /** Клеток до финиша (дома) в обход стен; −1 — не дойти или финиша нет. */
      readonly toFinish: number
      /** Пройдено клеток за заезд. */
      readonly moved: number
    }
    /** События заезда по порядку, словами с секундами. */
    readonly story: readonly string[]
    /** Из чего сложились очки. */
    readonly breakdown: string
    /** Случайная карта: сколько из пробных карт мозг проходит. */
    readonly random: { finished: number; total: number } | null
  } | null
  /** Сколько раз ребёнок запускал этот же мозг, не меняя его. */
  readonly runsSinceEdit: number
  readonly problems: readonly string[]
  readonly league: LeagueInfo | null
}

// ─── слова ───────────────────────────────────────────────────────────────────

/** «1,2 с» — секунды с одним знаком, запятая по-русски. */
export function sec(tick: number): string {
  const whole = Math.floor(tick / TICKS_PER_SECOND)
  const tenth = tick % TICKS_PER_SECOND
  return `${whole},${tenth} с`
}

/** «на 1,2 с влетел в шипы» — событие словами. */
export function eventText(e: ArenaEvent | null): string | null {
  if (!e) return null
  const at = `на ${sec(e.tick)}`
  switch (e.kind) {
    case 'crash': return `${at} влетел в шипы на полной скорости`
    case 'bump': return `${at} ударился о стену`
    case 'finish': return `${at} доехал до финиша`
    case 'stall': return `${at} встал и больше не поехал — заезд окончен`
    case 'timeout': return `${at} время вышло`
    case 'star': return `${at} взял звезду`
    case 'stop': return `${at} остановился`
    case 'off': return `${at} съехал с линии`
    case 'park': return `${at} отстоял парковку`
    case 'grab': return `${at} схватил кубик`
    case 'drop': return `${at} положил кубик мимо площадки`
    case 'deliver': return `${at} доставил кубик на синюю площадку`
    default: return `${at} ${e.kind}`
  }
}

const CELL_WORD: Readonly<Record<Cell, string>> = {
  '#': 'стена',
  '.': 'пусто',
  S: 'старт',
  F: 'финиш',
  '*': 'звезда',
  '^': 'шипы',
  '-': 'линия',
  P: 'парковка',
  R: 'кубик',
  B: 'синяя площадка',
}

const DIR_WORD: readonly string[] = ['вверх карты', 'вправо', 'вниз карты', 'влево']

function cellWord(map: MapData, x: number, y: number, taken: ReadonlySet<number>): string {
  const w = map[0]?.length ?? 0
  if (x < 0 || y < 0 || y >= map.length || x >= w) return 'край карты'
  const c = (map[y]?.charAt(x) ?? '#') as Cell
  if (c === '*' && taken.has(y * w + x)) return 'пусто (звезда уже взята)'
  return CELL_WORD[c] ?? c
}

/** Столбики — стены внутри рамки: те, что робот может встретить по дороге. */
function pillars(map: MapData): number {
  let n = 0
  for (let y = 1; y < map.length - 1; y++) {
    const row = map[y] as string
    for (let x = 1; x < row.length - 1; x++) if (row.charAt(x) === '#') n++
  }
  return n
}

const SCORE_WORD: Readonly<Record<string, string>> = {
  finished: 'финиш',
  stars: 'звёзды',
  parked: 'парковка',
  delivered: 'доставка',
  crashes: 'шипы',
  bumps: 'удары о стену',
  off: 'съезды с линии',
  ticks: 'время (за каждую десятую секунды)',
  dist: 'клетки',
  rules: 'правила',
}

function breakdownText(m: Measures, scoring: Challenge['scoring'], total: number): string {
  const rows = scoreBreakdown(m, scoring).filter((r) => r.value !== 0)
  const sign = (n: number): string => (n > 0 ? `+${n}` : String(n))
  const parts = rows.map((r) => `${SCORE_WORD[r.id] ?? r.id} ${r.value} × ${sign(r.weight)} = ${sign(r.points)}`)
  return `${parts.join('; ')}${parts.length ? ' → ' : ''}итого ${total}${total === 0 && rows.some((r) => r.points < 0) ? ' (ниже нуля не бывает)' : ''}`
}

// ─── что не так с мозгом по устройству ───────────────────────────────────────

/** Условие, которому на этой карте нечего видеть: слово, почему; `null` — может сработать. */
function unreachable(c: CondId, cells: ArenaSnapshot['challenge']['cells'], hasFinish: boolean, discipline: string): string | null {
  switch (c) {
    case 'star':
      return cells.stars === 0 ? 'на карте нет звёзд' : null
    case 'spike':
      return cells.spikes === 0 ? 'на карте нет шипов' : null
    case 'line':
      return cells.line === 0 && discipline !== 'mission' ? 'на карте нет линии' : null
    case 'park':
      return cells.park === 0 ? 'на карте нет парковки' : null
    case 'cube':
    case 'carrying':
      return cells.cubes === 0 ? 'на карте нет кубиков' : null
    case 'blue':
      return cells.cubes === 0 ? 'на карте нет кубиков' : cells.blue === 0 ? 'на карте нет синей площадки' : null
    case 'finish':
      return hasFinish ? null : 'на карте нет финиша'
    default:
      // Стены и «свободно» есть у любой карты (рамка), «всегда» и «при старте» срабатывают сами.
      return null
  }
}

export function brainNotes(brain: Brain, c: Challenge, cells: ArenaSnapshot['challenge']['cells'], hasFinish: boolean): string[] {
  const out: string[] = []
  const rules = brain.rules
  const firstAlways = rules.findIndex((r) => r.when.id === 'always')
  rules.forEach((r, i) => {
    const n = i + 1
    if (firstAlways >= 0 && i > firstAlways && r.when.id !== 'start') {
      out.push(`правило ${n} стоит ниже «всегда» (правило ${firstAlways + 1}) и не сработает никогда`)
      return
    }
    const why = unreachable(r.when.id, cells, hasFinish, c.discipline)
    if (why) out.push(`правило ${n} «${blockText(r.when.id, r.when.arg)}» не сработает никогда: ${why}`)
    const acts = flatActions(r.do)
    if (r.when.id === 'always' && acts.length === 1 && (acts[0]?.id === 'stop' || acts[0]?.id === 'wait')) {
      out.push(`правило ${n} «всегда — ${blockText(acts[0].id)}»: робот стоит с первой секунды, и через 3 секунды заезд кончается`)
    }
    if (acts.some((a) => a.id === 'drop') && cells.cubes === 0) out.push(`правило ${n}: кубиков на карте нет, «положить» ничего не делает`)
    if (acts.some((a) => a.id === 'take') && !needsPick(c) && cells.cubes === 0) out.push(`правило ${n}: в этом задании звёзды берутся сами при въезде, «взять» лишний`)
    if (r.when.id === 'wall' && r.when.arg !== 'ahead' && acts.some((a) => a.id === 'turn')) {
      out.push(`правило ${n}: шапка «${blockText(r.when.id, r.when.arg)}» — стена сбоку, а не впереди; в стену впереди робот упирается, и ловит это «впереди стена»`)
    }
  })
  if (rules.length > 0 && rules.every((r) => r.when.id === 'start')) {
    out.push('в мозге только «при старте»: когда его шаги кончатся, роботу нечего делать, и заезд закончится')
  }
  const forwardish = rules.some((r) => flatActions(r.do).some((a) => a.id === 'forward'))
  if (rules.length > 0 && !forwardish) out.push('ни в одном правиле нет «ехать вперёд»: роботу нечем ехать')
  if (rules.length > 0 && !rules.some((r) => r.when.id === 'always' || r.when.id === 'start')) {
    out.push('нет правила «всегда»: если ни одно условие не подошло, робот стоит')
  }
  return out
}

// ─── снимок ──────────────────────────────────────────────────────────────────

function ruleView(r: Rule, i: number): ArenaSnapshot['brain']['rules'][number] {
  return {
    i,
    text: ruleText(r),
    when: r.when.arg ? { id: r.when.id, arg: r.when.arg } : { id: r.when.id },
    // Обычное действие — как есть; управление — словами: Бипу важно, что там,
    // а перестраивать «если» по кусочкам он не умеет и не должен.
    do: r.do.map((a) => (isPlain(a) ? (a.arg ? { id: a.id, arg: a.arg } : { id: a.id }) : { text: actionText(a) })),
  }
}

/** Разбор и трасса текущего мозга; `null`, если мозг не годится для заезда. */
export function previewRun(challenge: Challenge, brain: Brain): { trace: Trace; debrief: Debrief } | null {
  if (validateBrain(brain, challenge).length > 0) return null
  try {
    const trace = simulate(challenge, [brain])
    return { trace, debrief: debrief({ brain, trace, robot: 0, challenge }) }
  } catch {
    return null
  }
}

function runView(c: Challenge, brain: Brain, watched: boolean): ArenaSnapshot['run'] {
  const pre = previewRun(c, brain)
  if (!pre) return null
  const { trace, debrief: d } = pre
  const last = trace.frames[trace.frames.length - 1]
  const robot = last?.robots[0]
  const taken = new Set<number>(last?.taken[0] ?? [])
  const x = robot?.x ?? 0
  const y = robot?.y ?? 0
  const dir = (robot?.dir ?? 1) as Dir
  const left = ((dir + 3) % 4) as Dir
  const right = ((dir + 1) % 4) as Dir
  const key = d.keyEvent
  const frameAtKey = key ? trace.frames[key.tick] : null
  const mine = trace.events.filter((e) => e.robot === 0)
  const story = mine.slice(0, 12).map((e) => eventText(e) as string)
  if (mine.length > 12) story.push(`…и ещё ${mine.length - 12}`)
  const m = trace.outcome.measures[0]
  return {
    watched,
    finished: d.finished,
    ticks: d.ticks,
    seconds: d.seconds,
    stars: d.stars,
    starsTotal: d.starsTotal,
    crashes: d.crashes,
    bumps: d.bumps,
    score: d.score,
    stat: `${d.stat.label}: ${d.stat.value}${d.stat.total === null ? '' : ` из ${d.stat.total}`}`,
    off: d.off,
    parked: d.parked,
    delivered: d.delivered,
    used: [...d.used],
    never: [...d.never],
    keyEvent: eventText(key),
    ruleAtKey: frameAtKey?.robots[0]?.rule ?? -1,
    hint: d.hint?.text ?? null,
    hintRule: d.hint?.addRule ? ruleText(d.hint.addRule) : null,
    hintCall: d.hint?.addRule ? addRuleCall(d.hint.addRule) : null,
    end: {
      x,
      y,
      facing: DIR_WORD[dir] ?? '?',
      under: cellWord(c.map, x, y, taken),
      ahead: cellWord(c.map, x + (DX[dir] as number), y + (DY[dir] as number), taken),
      left: cellWord(c.map, x + (DX[left] as number), y + (DY[left] as number), taken),
      right: cellWord(c.map, x + (DX[right] as number), y + (DY[right] as number), taken),
      toFinish: d.finished ? 0 : stepsHome(c.map, c.discipline, { x, y }),
      moved: m?.dist ?? 0,
    },
    story,
    breakdown: m ? breakdownText(m, c.scoring, d.score) : `итого ${d.score}`,
    random: c.mapMode === 'random' ? randomFinishes(c, brain) : null,
  }
}

export function arenaSnapshot(args: {
  challenge: Challenge
  brain: Brain
  /** Ребёнок видел заезд этого мозга на сцене. */
  watched: boolean
  problems: readonly string[]
  runsSinceEdit?: number
  league?: LeagueInfo | null
}): ArenaSnapshot {
  const { challenge: c, brain, watched, problems } = args
  const cells = {
    stars: countCells(c.map, '*'),
    spikes: countCells(c.map, '^'),
    pillars: pillars(c.map),
    line: countCells(c.map, '-'),
    park: countCells(c.map, 'P'),
    cubes: countCells(c.map, 'R'),
    blue: countCells(c.map, 'B'),
  }
  let size = { w: c.map[0]?.length ?? 0, h: c.map.length }
  let hasFinish = countCells(c.map, 'F') > 0
  try {
    const p = parseMap(c.map)
    size = { w: p.w, h: p.h }
    hasFinish = p.finish !== null
  } catch {
    /* сломанная карта — снимок всё равно нужен, чтобы Бип сказал об этом */
  }
  const allowed = new Set<string>(c.blocks)
  return {
    challenge: {
      id: c.id,
      title: c.title,
      discipline: c.discipline,
      goal: disciplineById(c.discipline)?.goal ?? '',
      mapMode: c.mapMode ?? 'fixed',
      params: { ...((c.params as Record<string, number> | undefined) ?? {}) },
      map: [...c.map],
      seed: c.seed,
      size,
      blocks: c.blocks.map((id) => ({
        id,
        text: blockText(id),
        args: (BLOCKS[id].args ?? []).map((a) => `${a} (${ARG_TEXT[id]?.[a] ?? a})`),
      })),
      missing: BLOCK_LIST.filter((b) => b.worksIn.includes(c.discipline) && !allowed.has(b.id)).map((b) => ({ id: b.id, text: blockText(b.id) })),
      maxRules: c.limits.maxRules,
      scoring: { ...(c.scoring as Record<string, number>) },
      starsByHand: needsPick(c),
      cells,
      hasFinish,
    },
    brain: {
      rules: brain.rules.map(ruleView),
      raw: { v: 3, rules: brain.rules.map((r) => ({ when: { ...r.when }, do: [...r.do] })) },
      count: brain.rules.length,
      limit: c.limits.maxRules,
      full: brain.rules.length >= c.limits.maxRules,
      notes: brainNotes(brain, c, cells, hasFinish),
    },
    run: runView(c, brain, watched),
    runsSinceEdit: args.runsSinceEdit ?? 0,
    problems: [...problems],
    league: args.league ?? null,
  }
}
