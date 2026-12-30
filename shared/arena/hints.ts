import type { Action, ActionId, Arg, ArenaEvent, Brain, Challenge, CondId, DisciplineId, Measures, Rule, Trace } from './core/types.ts'
import { isPlain } from './core/types.ts'
import { blocksUsed, flatActions, innerConds, ruleText } from './blocks/index.ts'
import { countCells } from './core/grid.ts'
import { needsPick, simulate } from './core/simulate.ts'
import { disciplineById, type Stat } from './disciplines/index.ts'
import { starsOn } from './brain.ts'
import { score } from './scoring.ts'

/**
 * Разбор после заезда: цифры из трассы и одна подсказка из таблицы.
 *
 * Нейросети здесь нет и не будет: разбор обязан быть одинаковым,
 * мгновенным и бесплатным. Подсказка выбирается по числам — сколько раз
 * сработало каждое правило, сколько аварий, сколько звёзд осталось — и
 * читается вслух, поэтому фразы короткие. Где починка — одно правило,
 * подсказка его приносит с собой: кнопка «добавить правило» на разборе.
 */

export interface Hint {
  text: string
  speech: string
  addRule?: Rule
}

export interface Debrief {
  discipline: DisciplineId
  finished: boolean
  seconds: number
  ticks: number
  stars: number
  starsTotal: number
  crashes: number
  bumps: number
  /** Съездов с линии; парковка отстояна и нужна ли; кубиков доставлено и сколько их. */
  off: number
  parked: boolean
  parkNeeded: boolean
  delivered: number
  cubes: number
  /** Главная мера этой игры — для табло разбора. */
  stat: Stat
  used: number[]
  never: number[]
  keyEvent: ArenaEvent | null
  hint: Hint | null
  score: number
}

/** Всё, по чему выбирается подсказка. Считается один раз, строки таблицы только читают. */
interface Stats {
  rules: readonly Rule[]
  used: readonly number[]
  never: readonly number[]
  finished: boolean
  crashes: number
  bumps: number
  stars: number
  starsTotal: number
  /** Индекс первого правила «всегда»; всё ниже него мёртвое. */
  firstAlways: number
  /** Первое правило ниже «всегда», которое от этого страдает («при старте» не страдает — оно читается первым). −1 — нет. */
  deadBelowAlways: number
  allowed: readonly string[]
  penalisesRules: boolean
  stoppedFor: number
  /** Сколько раз робот оказывался в тупике (стены с трёх сторон). */
  deadEnds: number
  /** Самая длинная вертушка: тиков подряд, в которые робот вертелся, не сходя с клетки. */
  spunFor: number
  /** Правила, которые вертели робота в этой вертушке, по порядку появления. */
  spinRules: readonly number[]
  /** Сколько раз робот въехал в клетку, где уже был: катание туда-сюда. */
  revisits: number
  /** Звёзды берутся рукой (в задании есть «взять»). */
  manualPick: boolean
  discipline: DisciplineId
  off: number
  parked: boolean
  parkNeeded: boolean
  delivered: number
  cubes: number
  /** В конце заезда кубик так и остался в руке. */
  carrying: boolean
  /**
   * Из нескольких правил-кандидатов — то, с которым заезд станет лучше
   * (первым сверху). Считается прогоном: таблица не знает карты, а объезд
   * в лабиринте или «слева линия» на повороте направо делают только хуже.
   * Ни одно не помогло — первое разрешённое: подсказка всё равно говорит,
   * куда смотреть. `null` — ни одного разрешённого.
   */
  best(candidates: readonly Rule[]): Rule | null
}

interface Row {
  when(s: Stats): boolean
  text(s: Stats): string
  rule?(s: Stats): Rule | null
}

function condIndex(s: Stats, id: CondId): number {
  return s.rules.findIndex((r) => r.when.id === id)
}

/** Действие есть где угодно в мозге; с вариантом — именно с ним («ехать вперёд медленно»). */
function hasAction(s: Stats, id: ActionId, arg?: Arg): boolean {
  return s.rules.some((r) => flatActions(r.do).some((a) => a.id === id && (arg === undefined || a.arg === arg)))
}

/** Условие с таким вариантом есть где угодно: в шапке или в проверке внутри скрипта. */
function hasCond(s: Stats, id: CondId, arg?: Arg): boolean {
  const fits = (c: { id: CondId; arg?: Arg }): boolean => c.id === id && (arg === undefined || c.arg === arg)
  return s.rules.some((r) => fits(r.when) || innerConds(r.do).some(fits))
}

const plainGame = (s: Stats): boolean => s.discipline === 'race' || s.discipline === 'maze'

/**
 * Робот потерял линию: съехал с неё или уткнулся в стену, не доехав. На
 * повороте у рамки съезда не бывает — робот просто бьётся носом, и без
 * этого случая разбор советовал бы объезжать стену там, где надо
 * повернуть по датчику.
 */
const lineLost = (s: Stats): boolean => s.discipline === 'line' && (s.off > 0 || (!s.finished && s.bumps > 0))

/** Все задания миссии сделаны, но робот так и не вернулся домой. */
function tasksDone(s: Stats): boolean {
  return (!s.parkNeeded || s.parked) && s.delivered === s.cubes
}

function usedAction(s: Stats, id: ActionId): number {
  let n = 0
  s.rules.forEach((r, i) => {
    if (flatActions(r.do).some((a) => a.id === id)) n += s.used[i] ?? 0
  })
  return n
}

/** Правило годится в подсказку, только если все его блоки есть в задании. */
function allowed(s: Stats, rule: Rule): Rule | null {
  return blocksUsed(rule).every((id) => s.allowed.includes(id)) ? rule : null
}

const FORWARD: Rule = { when: { id: 'always' }, do: [{ id: 'forward' }] }
const SPIKE_SLOW: Rule = { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }
const WALL_TURN: Rule = { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }] }
const WALL_TURN_R: Rule = { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] }
/** Объезд через соседнюю дорожку: налево, шаг, направо — дальше «всегда — вперёд» везёт по ней. */
const DETOUR_LEFT: readonly Action[] = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }]
const DETOUR_RIGHT: readonly Action[] = [{ id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }]
const WALL_DETOUR: Rule = { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR_LEFT] }
const WALL_DETOUR_R: Rule = { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR_RIGHT] }
const WALL_EITHER: Rule = {
  when: { id: 'wall', arg: 'ahead' },
  do: [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR_LEFT], else: [...DETOUR_RIGHT] }],
}
/** Чем чинят стену, по порядку предпочтения: умный объезд, простые объезды, повороты. Выбирает прогон (`Stats.best`). */
const WALL_FIXES: readonly Rule[] = [WALL_EITHER, WALL_DETOUR, WALL_DETOUR_R, WALL_TURN_R, WALL_TURN]
const LEFT_HAND: Rule = { when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] }
const STAR_TAKE: Rule = { when: { id: 'star', arg: 'under' }, do: [{ id: 'take' }] }
/** Звезда сбоку: заехать за ней и поехать дальше по той дорожке. */
const STAR_LEFT: Rule = { when: { id: 'star', arg: 'left' }, do: [...DETOUR_LEFT] }
const STAR_RIGHT: Rule = { when: { id: 'star', arg: 'right' }, do: [...DETOUR_RIGHT] }
/** Столько тиков подряд на месте с поворотами — это уже вертушка, а не манёвр. */
const SPIN_TICKS = 8
/** Столько повторно проеханных клеток — это катание туда-сюда, а не объезд. */
const BACK_CELLS = 6
const LINE_AHEAD: Rule = { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] }
const LINE_LEFT: Rule = { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] }
const LINE_RIGHT: Rule = { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] }
const PARK_STOP: Rule = { when: { id: 'park', arg: 'under' }, do: [{ id: 'stop' }] }
const CUBE_TAKE: Rule = { when: { id: 'cube', arg: 'under' }, do: [{ id: 'take' }] }
const BLUE_DROP: Rule = { when: { id: 'blue', arg: 'under' }, do: [{ id: 'drop' }] }

/**
 * Таблица подсказок, сверху вниз, первая подходящая. Порядок — от «робот
 * вообще не едет» к «доехал, но можно лучше»: ребёнку сначала нужен заезд,
 * а полировка потом.
 */
const ROWS: readonly Row[] = [
  {
    when: (s) => s.rules.length === 0,
    text: () => 'Мозг пустой. Добавь правило «всегда — ехать вперёд».',
    rule: (s) => allowed(s, FORWARD),
  },
  {
    when: (s) => !s.finished && !hasAction(s, 'forward'),
    text: () => 'Робот не знает, что надо ехать. Добавь «всегда — ехать вперёд».',
    rule: (s) => allowed(s, FORWARD),
  },
  {
    when: (s) => !s.finished && condIndex(s, 'always') < 0 && s.rules.length > 0
      && s.used.every((n) => n === 0),
    text: () => 'Ни одно правило не сработало. Нужно правило «всегда», чтобы робот тронулся.',
    rule: (s) => allowed(s, FORWARD),
  },
  {
    when: (s) => s.deadBelowAlways >= 0,
    text: (s) => `Правило ${s.deadBelowAlways + 1} стоит ниже «всегда» и никогда не сработает. Подними его выше.`,
  },
  {
    when: (s) => s.crashes > 0 && !hasCond(s, 'spike'),
    text: (s) => `Робот влетел в шипы ${times(s.crashes)}. Добавь «впереди шипы — ехать вперёд медленно».`,
    rule: (s) => allowed(s, SPIKE_SLOW),
  },
  {
    when: (s) => s.crashes > 0 && condIndex(s, 'spike') > condIndex(s, 'star') && condIndex(s, 'star') >= 0,
    text: () => 'Робот влетел в шипы по дороге к звезде. Поставь правило про шипы выше правила про звезду.',
  },
  {
    when: (s) => s.crashes > 0 && hasCond(s, 'spike') && !hasAction(s, 'forward', 'slow'),
    text: () => 'Шипы робот видит, но не тормозит. Пусть при шипах едет вперёд медленно.',
    rule: (s) => allowed(s, SPIKE_SLOW),
  },
  // ── вертушка: робот крутится на углу и ничем себя не выдаёт
  {
    when: (s) => !s.finished && s.spunFor >= SPIN_TICKS,
    text: (s) => {
      const which = s.spinRules.map((i) => i + 1)
      const who = which.length >= 2
        ? `правила ${which.slice(0, 2).join(' и ')} поворачивают его в разные стороны`
        : which.length === 1 ? `правило ${which[0]} только поворачивает` : 'его поворачивают, но никуда не везут'
      const fix = s.discipline === 'line' && !hasCond(s, 'line', 'ahead') && allowed(s, LINE_AHEAD) !== null
        ? 'Добавь «впереди линия — ехать вперёд» выше них.'
        : 'Добавь «ехать вперёд» — после поворота робот должен сойти с клетки.'
      return `Робот крутится на месте и никуда не едет: ${who}. ${fix}`
    },
    rule: (s) => (s.discipline === 'line' && !hasCond(s, 'line', 'ahead') ? allowed(s, LINE_AHEAD) : null),
  },
  // ── линия: развернулся и поехал обратно по той же линии
  {
    when: (s) => (s.discipline === 'line' || s.discipline === 'mission') && !s.finished
      && s.revisits >= BACK_CELLS && hasAction(s, 'turn', 'around'),
    text: () => 'Робот развернулся и поехал назад по линии — так он и будет кататься туда-сюда. Столбик надо объезжать, а не разворачиваться перед ним.',
    rule: (s) => s.best(WALL_FIXES),
  },
  // ── линия: съехал — не хватает датчика сбоку или впереди
  {
    when: (s) => lineLost(s) && !hasCond(s, 'line', 'left') && !hasCond(s, 'line', 'right')
      && allowed(s, LINE_LEFT) !== null,
    // Первый поворот бывает в любую сторону; какая поможет сейчас — показывает прогон.
    text: (s) => (s.best([LINE_RIGHT, LINE_LEFT]) === LINE_RIGHT
      ? 'Робот съехал с линии на повороте. Добавь «справа линия — повернуть направо», а потом такое же для «слева».'
      : 'Робот съехал с линии на повороте. Добавь «слева линия — повернуть налево», а потом такое же для «справа».'),
    rule: (s) => s.best([LINE_RIGHT, LINE_LEFT]),
  },
  {
    when: (s) => lineLost(s) && hasCond(s, 'line', 'left') && !hasCond(s, 'line', 'right'),
    text: () => 'Налево робот поворачивает, а направо — нет. Добавь «справа линия — повернуть направо».',
    rule: (s) => allowed(s, LINE_RIGHT),
  },
  {
    when: (s) => lineLost(s) && hasCond(s, 'line', 'right') && !hasCond(s, 'line', 'left'),
    text: () => 'Направо робот поворачивает, а налево — нет. Добавь «слева линия — повернуть налево».',
    rule: (s) => allowed(s, LINE_LEFT),
  },
  {
    when: (s) => s.discipline === 'line' && !s.finished && s.off > 0 && !hasCond(s, 'line', 'ahead') && allowed(s, LINE_AHEAD) !== null,
    text: () => 'Робот не смотрит на линию впереди. Добавь «впереди линия — ехать вперёд» выше «всегда».',
    rule: (s) => allowed(s, LINE_AHEAD),
  },
  {
    when: (s) => s.discipline === 'line' && !s.finished && s.off === 0 && s.bumps === 0 && s.stoppedFor < 20
      && (hasCond(s, 'line', 'left') || hasCond(s, 'line', 'right')) && condIndex(s, 'always') < 0 && !hasCond(s, 'line', 'ahead'),
    text: () => 'Повороты робот видит, а по прямой ехать не умеет. Добавь «впереди линия — ехать вперёд».',
    rule: (s) => allowed(s, LINE_AHEAD),
  },
  // ── стена: датчика нет. Какой объезд поможет, знает только прогон: в
  // лабиринте объезд упирается в стены коридора, у рамки помогает лишь одна сторона.
  {
    // Без блока «стена» правило не собрать: на линии у недели его может не быть, и тогда чинят не стеной, а датчиком линии.
    when: (s) => s.bumps > 0 && !hasCond(s, 'wall', 'ahead') && s.best(WALL_FIXES) !== null,
    text: (s) => `Робот бьётся в стену. Добавь правило «${ruleText(s.best(WALL_FIXES) ?? WALL_TURN).replace(/^Когда /, '')}».`,
    rule: (s) => s.best(WALL_FIXES),
  },
  // ── миссия: задания по одному
  {
    when: (s) => s.discipline === 'mission' && s.parkNeeded && !s.parked && !hasCond(s, 'park') && allowed(s, PARK_STOP) !== null,
    text: () => 'Робот проехал мимо парковки. Добавь «подо мной парковка — стоп»: он постоит, сколько нужно, и поедет дальше.',
    rule: (s) => allowed(s, PARK_STOP),
  },
  {
    when: (s) => s.discipline === 'mission' && s.cubes > 0 && s.delivered < s.cubes && !hasAction(s, 'take') && allowed(s, CUBE_TAKE) !== null,
    text: () => 'Кубик так и лежит. Добавь «подо мной кубик — взять».',
    rule: (s) => allowed(s, CUBE_TAKE),
  },
  {
    when: (s) => s.discipline === 'mission' && s.cubes > 0 && s.delivered < s.cubes && hasAction(s, 'take') && !hasAction(s, 'drop')
      && allowed(s, BLUE_DROP) !== null,
    text: () => 'Кубик в руке, а класть некуда. Добавь «подо мной синяя площадка — положить».',
    rule: (s) => allowed(s, BLUE_DROP),
  },
  {
    when: (s) => s.discipline === 'mission' && s.cubes > 0 && s.carrying && hasAction(s, 'drop'),
    text: () => 'Робот так и возит кубик. Правило про синюю площадку должно стоять выше «всегда», и робот должен на неё заехать.',
  },
  {
    when: (s) => s.discipline === 'mission' && !s.finished && tasksDone(s),
    text: () => 'Все задания сделаны — осталось вернуться домой, на старт. Посмотри повтор: куда робот поехал после последнего задания?',
  },
  {
    when: (s) => !s.finished && s.stoppedFor >= 20,
    text: () => 'Робот остановился и стоит до конца. Правило «стоп» его держит — проверь, когда оно срабатывает.',
  },
  {
    when: (s) => !s.finished && s.bumps >= 3 && hasCond(s, 'wall', 'ahead'),
    text: () => 'Стена не объезжается с этой стороны. Попробуй повернуть в другую.',
  },
  // Кружит — это про гонку и лабиринт: на линии и в миссии повороты по датчикам — работа, а не беда.
  {
    when: (s) => plainGame(s) && !s.finished && (usedAction(s, 'turn') >= 8 || s.deadEnds >= 2) && !hasCond(s, 'free', 'left')
      && allowed(s, LEFT_HAND) !== null,
    text: () => 'Робот кружит и не доезжает. Попробуй правило левой руки: «слева свободно — повернуть налево, ехать вперёд».',
    rule: (s) => allowed(s, LEFT_HAND),
  },
  {
    when: (s) => s.manualPick && s.starsTotal > 0 && s.stars < s.starsTotal && !hasAction(s, 'take'),
    text: () => 'На этой неделе звёзды надо брать рукой. Добавь «подо мной звезда — взять».',
    rule: (s) => allowed(s, STAR_TAKE),
  },
  {
    when: (s) => s.starsTotal > 0 && s.stars === 0 && !hasCond(s, 'star') && allowed(s, STAR_LEFT) !== null,
    text: (s) => (s.best([STAR_LEFT, STAR_RIGHT]) === STAR_RIGHT
      ? 'Звёзды остались на карте. Робот видит звезду сбоку: добавь «справа звезда — повернуть направо, ехать вперёд, повернуть налево», а потом такое же для «слева».'
      : 'Звёзды остались на карте. Робот видит звезду сбоку: добавь «слева звезда — повернуть налево, ехать вперёд, повернуть направо», а потом такое же для «справа».'),
    rule: (s) => s.best([STAR_LEFT, STAR_RIGHT]),
  },
  {
    when: (s) => s.starsTotal > 0 && s.stars < s.starsTotal && hasCond(s, 'star', 'left') && !hasCond(s, 'star', 'right')
      && allowed(s, STAR_RIGHT) !== null,
    text: () => 'Звёзды слева робот берёт, а справа — нет. Добавь «справа звезда — повернуть направо, ехать вперёд, повернуть налево».',
    rule: (s) => allowed(s, STAR_RIGHT),
  },
  {
    when: (s) => !s.finished,
    text: (s) => (s.discipline === 'mission'
      ? 'Миссия не закончена. Посмотри повтор: где робот застрял?'
      : 'До финиша не доехал. Посмотри повтор: где робот застрял?'),
  },
  {
    when: (s) => s.never.length > 0 && s.penalisesRules,
    text: (s) => `Правило ${(s.never[0] as number) + 1} ни разу не пригодилось. Убери его: за лишние правила снимают очки.`,
  },
  {
    when: (s) => s.stars < s.starsTotal && hasCond(s, 'star'),
    text: (s) => `Собрано ${s.stars} из ${s.starsTotal} звёзд. Попробуй поставить правило про звезду выше.`,
  },
  {
    when: (s) => s.crashes > 0,
    text: () => 'Доехал, но шипы всё-таки зацепил. Посмотри повтор: какое правило вело робота в тот момент?',
  },
]

function times(n: number): string {
  if (n === 1) return 'один раз'
  if (n >= 2 && n <= 4) return `${n} раза`
  return `${n} раз`
}

/** Чем больше, тем лучше, по порядку важности: доехал, аварии, съезды, задания, звёзды, удары, путь, время. */
function rank(m: Measures, finished: boolean): number[] {
  return [finished ? 1 : 0, -m.crashes, -m.off, m.parked + m.delivered, m.stars, -m.bumps, m.dist, -m.ticks]
}

function better(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number
    const y = b[i] as number
    if (x !== y) return x > y
  }
  return false
}

function stats(args: { brain: Brain; trace: Trace; robot: number; challenge: Challenge }): Stats {
  const { brain, trace, robot, challenge } = args
  const m = trace.outcome.measures[robot]
  const used = trace.outcome.used[robot] ?? []
  const never: number[] = []
  brain.rules.forEach((_, i) => {
    if ((used[i] ?? 0) === 0) never.push(i)
  })
  let stoppedFor = 0
  const f = trace.fired[robot]
  if (f) {
    for (let t = trace.ticks; t >= 1; t--) {
      const k = f[t] as number
      const first = brain.rules[k]?.do[0]
      if (k < 0 || !first || !isPlain(first) || first.id !== 'stop') break
      stoppedFor++
    }
  }
  const deadEnds = countDeadEnds(trace, robot, challenge.map)
  const spin = countSpin(trace, robot)
  const revisits = countRevisits(trace, robot)
  const last = trace.frames[trace.frames.length - 1]?.robots[robot]
  const zero: Measures = { finished: 0, ticks: trace.ticks, stars: 0, crashes: 0, bumps: 0, rules: 0, dist: 0, off: 0, parked: 0, delivered: 0 }
  const current = rank(m ?? zero, last?.finished ?? false)
  const best = (candidates: readonly Rule[]): Rule | null => {
    const ok = candidates.filter((r) => blocksUsed(r).every((id) => challenge.blocks.includes(id)))
    let win: Rule | null = null
    let winRank: readonly number[] = current
    for (const r of ok) {
      const next: Brain = { v: 3, rules: [r, ...brain.rules] }
      if (next.rules.length > challenge.limits.maxRules) continue
      let t: Trace
      try {
        t = simulate(challenge, [next])
      } catch {
        continue
      }
      const mm = t.outcome.measures[0]
      if (!mm) continue
      // Правило, после которого робот встал или крутится, — не подсказка, даже если минусов стало меньше.
      if (mm.finished !== 1 && (m?.dist ?? 0) >= 2 && mm.dist < 2) continue
      const rr = rank(mm, mm.finished === 1)
      if (better(rr, winRank)) {
        win = r
        winRank = rr
      }
    }
    return win ?? ok[0] ?? null
  }
  return {
    best,
    rules: brain.rules,
    used,
    never,
    finished: (m?.finished ?? 0) === 1,
    crashes: m?.crashes ?? 0,
    bumps: m?.bumps ?? 0,
    stars: m?.stars ?? 0,
    starsTotal: starsOn(challenge.map),
    firstAlways: brain.rules.findIndex((r) => r.when.id === 'always'),
    deadBelowAlways: deadBelowAlways(brain),
    allowed: challenge.blocks,
    penalisesRules: (challenge.scoring.rules ?? 0) < 0,
    stoppedFor,
    deadEnds,
    spunFor: spin.ticks,
    spinRules: spin.rules,
    revisits,
    manualPick: needsPick(challenge),
    discipline: challenge.discipline,
    off: m?.off ?? 0,
    parked: (m?.parked ?? 0) === 1,
    parkNeeded: countCells(challenge.map, 'P') > 0,
    delivered: m?.delivered ?? 0,
    cubes: countCells(challenge.map, 'R'),
    carrying: last?.carrying ?? false,
  }
}

/** Первое правило под «всегда», которому от этого плохо: «при старте» читается первым и не в счёт. */
function deadBelowAlways(brain: Brain): number {
  const first = brain.rules.findIndex((r) => r.when.id === 'always')
  if (first < 0) return -1
  for (let i = first + 1; i < brain.rules.length; i++) {
    if (brain.rules[i]?.when.id !== 'start') return i
  }
  return -1
}

/**
 * Вертушка: робот крутится на месте. Самая длинная череда тиков подряд, в
 * которые он менял направление и не сходил с клетки, и правила, которые
 * его в это время вертели.
 *
 * Это самая непонятная беда из всех: робот не бьётся, не съезжает, ничего
 * не роняет — он просто вертится на углу до конца времени, и разбор без
 * этой меры говорил «посмотри повтор, где робот застрял», хотя тот не
 * застрял. Обычно вертушка — это два поворота, которые тянут робота в
 * разные стороны, и ни одного «ехать вперёд» выше них.
 */
function countSpin(trace: Trace, robot: number): { ticks: number; rules: readonly number[] } {
  const fired = trace.fired[robot]
  let best = 0
  let bestRules: number[] = []
  let run = 0
  let rules: number[] = []
  for (let k = 1; k < trace.frames.length; k++) {
    const a = trace.frames[k - 1]?.robots[robot]
    const b = trace.frames[k]?.robots[robot]
    if (!a || !b) break
    if (a.x === b.x && a.y === b.y && a.dir !== b.dir) {
      run++
      const r = fired?.[trace.frames[k]?.tick ?? -1] ?? -1
      if (r >= 0 && !rules.includes(r)) rules.push(r)
    } else if (a.x !== b.x || a.y !== b.y) {
      run = 0
      rules = []
    }
    if (run > best) {
      best = run
      bestRules = [...rules]
    }
  }
  return { ticks: best, rules: bestRules }
}

/** Сколько раз робот въехал в клетку, где уже был: катание туда-сюда по одной дороге. */
function countRevisits(trace: Trace, robot: number): number {
  const seen = new Set<number>()
  let n = 0
  let prev = -1
  for (const f of trace.frames) {
    const r = f.robots[robot]
    if (!r) break
    const at = r.y * 1000 + r.x
    if (at === prev) continue
    if (seen.has(at)) n++
    else seen.add(at)
    prev = at
  }
  return n
}

/** Сколько раз за заезд робот въезжал в клетку, где стены с трёх сторон, кроме той, откуда приехал. */
function countDeadEnds(trace: Trace, robot: number, map: readonly string[]): number {
  const h = map.length
  const w = map[0]?.length ?? 0
  const wall = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || map[y]?.charAt(x) === '#'
  let n = 0
  let lastCell = -1
  for (const frame of trace.frames) {
    const r = frame.robots[robot]
    if (!r) continue
    const cell = r.y * w + r.x
    if (cell === lastCell) continue
    lastCell = cell
    let open = 0
    if (!wall(r.x + 1, r.y)) open++
    if (!wall(r.x - 1, r.y)) open++
    if (!wall(r.x, r.y + 1)) open++
    if (!wall(r.x, r.y - 1)) open++
    if (open === 1 && map[r.y]?.charAt(r.x) !== 'S' && map[r.y]?.charAt(r.x) !== 'F') n++
  }
  return n
}

/** Одна подсказка или ничего: значит, заезд чистый, и хвалить будет Бип. */
export function pickHint(args: { brain: Brain; trace: Trace; robot: number; challenge: Challenge }): Hint | null {
  const s = stats(args)
  for (const row of ROWS) {
    if (!row.when(s)) continue
    const text = row.text(s)
    const rule = row.rule ? row.rule(s) : null
    return rule ? { text, speech: text, addRule: rule } : { text, speech: text }
  }
  return null
}

/** Момент, где всё решилось: первая авария, иначе съезд с линии, иначе удар, иначе финиш или конец времени. */
function keyEvent(trace: Trace, robot: number): ArenaEvent | null {
  const mine = trace.events.filter((e) => e.robot === robot)
  for (const kind of ['crash', 'off', 'bump', 'finish', 'stall', 'timeout'] as const) {
    const e = mine.find((x) => x.kind === kind)
    if (e) return e
  }
  return null
}

export function debrief(args: { brain: Brain; trace: Trace; robot: number; challenge: Challenge }): Debrief {
  const { trace, robot, challenge } = args
  const s = stats(args)
  const m = trace.outcome.measures[robot]
  const ticks = m?.ticks ?? trace.ticks
  const d = disciplineById(challenge.discipline)
  const zero = { finished: 0, ticks, stars: 0, crashes: 0, bumps: 0, rules: 0, dist: 0, off: 0, parked: 0, delivered: 0 }
  return {
    discipline: challenge.discipline,
    finished: s.finished,
    seconds: Math.floor(ticks / 10),
    ticks,
    stars: s.stars,
    starsTotal: s.starsTotal,
    crashes: s.crashes,
    bumps: s.bumps,
    off: s.off,
    parked: s.parked,
    parkNeeded: s.parkNeeded,
    delivered: s.delivered,
    cubes: s.cubes,
    stat: d ? d.stat(m ?? zero, challenge.map) : { kind: 'stars', value: s.stars, total: s.starsTotal, label: 'звёзды' },
    used: [...s.used],
    never: [...s.never],
    keyEvent: keyEvent(trace, robot),
    hint: pickHint(args),
    score: m ? score(m, challenge.scoring) : 0,
  }
}
