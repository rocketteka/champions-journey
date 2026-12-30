/**
 * Арена: общие типы ядра.
 *
 * Это контракт между тремя местами, которые импортируют одно и то же ядро:
 * редактором ребёнка (мгновенный прогон), страницей записи по ссылке
 * (пересчёт) и облачной функцией (проверка счёта). Поэтому здесь нет ничего
 * про DOM, про Firestore и про картинку — только данные и целые числа.
 *
 * Как всё это устроено целиком — docs/ARENA-RACE-TECH.md.
 */

export type DisciplineId = 'race' | 'maze' | 'line' | 'mission' | 'sumo' | 'clean' | 'football'

/** Все игры разом — для блоков, которые работают везде: «всегда», «ехать вперёд», «если». */
export const EVERY_GAME: readonly DisciplineId[] = ['race', 'maze', 'line', 'mission', 'sumo', 'clean', 'football']

/** Север, восток, юг, запад. Север — вверх по карте (меньший `y`). */
export type Dir = 0 | 1 | 2 | 3

/** Тиков на клетку: быстро / медленно. */
export type Pace = 2 | 4

export const TICKS_PER_SECOND = 10
export const MAX_TICKS = 300
export const PACE_FAST: Pace = 2
export const PACE_SLOW: Pace = 4
/** Сколько тиков робот оглушён, въехав в шипы на быстром ходу. */
export const STUN_TICKS = 10
/**
 * Сколько тиков все недоехавшие роботы могут стоять на месте, прежде чем
 * ядро закончит заезд само. Робот, упёршийся в стену или вставший по «стоп»,
 * не должен держать запись триста тиков: судья и зритель ждут одинаково.
 */
export const STALL_TICKS = 30

/**
 * Настройки игры, которые задаёт организатор сверх карты. Всё целое и с
 * потолком: правила базы проверяют то же самое.
 */
export interface ChallengeParams {
  /** Миссия: сколько секунд робот должен простоять на парковке. */
  readonly park?: number
  /** Случайная линия: сколько столбиков поставить на линию (объезжать). */
  readonly obstacles?: number
  /** Случайная линия: сколько разрывов сделать в линии (проехать прямо). */
  readonly gaps?: number
}

export const PARAMS = {
  parkDefault: 2,
  parkMin: 1,
  parkMax: 10,
  obstaclesMax: 5,
  gapsMax: 5,
} as const

export const PARAM_KEYS: readonly (keyof ChallengeParams)[] = ['park', 'obstacles', 'gaps']

// ───────────────────────────────────────────────────────────────── мозг

/**
 * Куда смотрит датчик: клетка впереди, слева, справа или под роботом.
 * Это первый список датчика «[впереди] [стена]»; второй — что там лежит.
 */
export type Side = 'ahead' | 'left' | 'right' | 'under'
export const SIDES: readonly Side[] = ['ahead', 'left', 'right', 'under']

/**
 * Что датчик умеет увидеть в клетке. Одна вещь — один блок, и она читается
 * с любой стороны: «впереди стена», «слева стена», «подо мной звезда».
 * Стена и «свободно» под роботом смысла не имеют — у этих блоков нет `under`.
 */
export type Thing = 'wall' | 'free' | 'spike' | 'star' | 'line' | 'cube' | 'park' | 'blue' | 'finish'
export const THINGS: readonly Thing[] = ['wall', 'free', 'spike', 'star', 'line', 'cube', 'park', 'blue', 'finish']

/** Условия: две шапки без датчика, датчики «где × что» и память робота («везу кубик»). */
export type CondId = 'start' | 'always' | Thing | 'carrying'
/** Действия — команды мотору и руке, каждая на одну клетку или один тик. */
export type ActionId = 'forward' | 'turn' | 'stop' | 'wait' | 'take' | 'drop'
/** Управление внутри скрипта: «если», «если — иначе», «повторить N раз», «пока не». */
export type ControlId = 'if' | 'if-else' | 'repeat' | 'until'
export type BlockId = CondId | ActionId | ControlId

/** Варианты блоков: сторона у датчика, сторона у поворота (и «кругом»), темп у «ехать вперёд». */
export type Arg = Side | 'around' | 'fast' | 'slow'

export interface Cond {
  readonly id: CondId
  readonly arg?: Arg
}

/** Обычное действие: блок-действие из реестра и его вариант. */
export interface PlainAction {
  readonly id: ActionId
  readonly arg?: Arg
}

/** «Если проверка — то …, иначе …». Без `else` — блок «если», с ним — «если — иначе». */
export interface IfAction {
  readonly if: Cond
  readonly then: readonly Action[]
  readonly else?: readonly Action[]
}

/** «Повторить N раз: …», N от 1 до `MAX_REPEAT`. */
export interface RepeatAction {
  readonly repeat: number
  readonly do: readonly Action[]
}

/** «Пока не проверка: …» — проверяется перед каждым кругом. */
export interface UntilAction {
  readonly until: Cond
  readonly do: readonly Action[]
}

/**
 * Шаг скрипта: действие или управление. Управление — это то, что делает
 * мозг гибким: «стена впереди — если свободно слева, обойти слева, иначе
 * справа» нельзя выразить ни порядком правил, ни аргументом.
 */
export type Action = PlainAction | IfAction | RepeatAction | UntilAction

export const isPlain = (a: Action): a is PlainAction => 'id' in a
export const isIf = (a: Action): a is IfAction => 'if' in a
export const isRepeat = (a: Action): a is RepeatAction => 'repeat' in a
export const isUntil = (a: Action): a is UntilAction => 'until' in a

/**
 * Правило — скрипт, как в Scratch: шапка «когда» и столбик шагов под ней.
 * Одно обычное действие исполняется как раньше — тик за тиком, пока условие
 * держит. Всё остальное (два и больше действий, «если», «повторить») идёт по
 * очереди до конца, каждое действие целиком («ехать вперёд» — на одну
 * клетку), и пока скрипт не кончился, робот правила не читает. Проверки
 * внутри скрипта («если», «пока не») смотрят на свежие ощущения в тот тик,
 * когда до них дошла очередь.
 */
export interface Rule {
  readonly when: Cond
  readonly do: readonly Action[]
}

/**
 * Мозг: список правил сверху вниз, срабатывает первое подходящее. Правил не
 * больше `limits.maxRules`, шагов в одном списке — не больше `MAX_ACTIONS`,
 * вложенность — не глубже `MAX_DEPTH`.
 *
 * Версия 3 — словарь «где × что»: датчик с двумя списками вместо двадцати
 * условий с именами, шесть действий вместо двенадцати. Первая и вторая
 * версии читаются `normalizeBrain` и переводятся на этот словарь.
 */
export interface Brain {
  readonly v: 3
  readonly rules: readonly Rule[]
}

/**
 * Потолок шагов в одном списке (в правиле, в «то», в «иначе», в теле повтора).
 * Восемь — чтобы объезд столбика с возвратом на свою полосу (налево, шаг,
 * направо, шаг, шаг, направо, шаг, налево) влезал целиком, раз готового
 * блока «обойти» больше нет.
 */
export const MAX_ACTIONS = 8
/** Насколько глубоко можно вкладывать управление: «если» в «повторить» в правиле — три. */
export const MAX_DEPTH = 3
/** «Повторить N раз»: N не больше этого. */
export const MAX_REPEAT = 10

// ───────────────────────────────────────────────────────────────── карта

/**
 * Клетка карты. `#` стена, `.` пусто, `S` старт, `F` финиш, `*` звезда,
 * `^` шипы, `-` линия, `P` парковка, `R` красный кубик (лежит на клетке),
 * `B` синяя площадка, куда кубик везут. Карта — строки одинаковой длины,
 * снаружи всегда стена.
 */
export type Cell = '#' | '.' | 'S' | 'F' | '*' | '^' | '-' | 'P' | 'R' | 'B'
export type MapData = readonly string[]

// ───────────────────────────────────────────────────────────────── мир

/**
 * Примитив манёвра: шаг вперёд, медленный шаг вперёд, поворот налево,
 * поворот направо, постоять тик, взять (звезду или кубик), положить кубик.
 * Из них складывается любой скрипт из нескольких действий.
 */
export type Primitive = 'F' | 'f' | 'L' | 'R' | 'W' | 'P' | 'D'

/** Намерение на этот тик. Ставит блок-действие, исполняет `resolve`. */
export type Intent = 'forward' | 'stop' | 'take' | 'drop'

export interface RobotState {
  x: number
  y: number
  dir: Dir
  pace: Pace
  /** Тиков до следующего шага. */
  cooldown: number
  /** Манёвр, который робот доделывает; пока не пуст, правила не читаются. */
  busy: Primitive[] | null
  /** Скрипт, который робот исполняет: стопка списков шагов. Пока не пуст, правила не читаются. */
  plan: PlanFrame[] | null
  /** Правила «при старте» уже отработали: они срабатывают один раз, в первый тик. */
  started: boolean
  /** Оглушён шипами: тиков до того, как снова слушается. */
  stun: number
  /** Намерение на этот тик; `resolve` его исполняет и обнуляет. */
  intent: Intent | null
  /** Правило, которое начало текущий манёвр (для облачка над роботом). */
  busyRule: number
  stars: number
  bumps: number
  crashes: number
  /** Пройдено клеток. */
  dist: number
  /** Тик, на котором въехал в финиш; `null` — ещё едет. */
  finishedAt: number | null
  /** Какие звёзды этот робот уже снял (индекс клетки `y * w + x`). Звёзды у
   *  каждого свои: в гонке роботы — призраки друг для друга. */
  taken: Uint8Array
  /** Тик последнего шага или поворота: по нему дисциплина видит, стоит ли робот. */
  movedTick: number
  /** Клетка, из которой робот шагнул в этом тике; −1 — не шагал. */
  from: number
  /**
   * Клетка, с которой робот съехал последней, — его след. Держится между
   * тиками, в отличие от `from`, и обнуляется только стартом. Датчик линии
   * сбоку свой след дорогой не считает: иначе на повороте робот видел бы
   * линию там, откуда только что приехал, и крутился бы на месте.
   */
  trail: number
  /**
   * Робот нарочно стоит ради задания (паркуется) — это не застревание, и
   * заезд из-за такой стоянки не кончается. Ставит дисциплина.
   */
  hold: number
  /** Сколько тиков подряд стоит на парковке; парковка засчитана. */
  parkedFor: number
  parked: boolean
  /** Кубик в руке: номер кубика или −1. Рука одна — кубик один. */
  carrying: number
  /**
   * Где лежат кубики этого робота: индекс клетки или −1, если в руке.
   * Кубики у каждого робота свои, как и звёзды: призраки друг другу не мешают.
   */
  objects: Int32Array
  /** Сколько раз съехал с линии. */
  off: number
}

export interface Rng {
  /** Целое в `[0, n)`. */
  next(n: number): number
}

/**
 * Один уровень скрипта: список шагов и указатель. Повтор помнит, сколько
 * кругов осталось; «пока не» — своё условие, чтобы проверить его перед
 * следующим кругом.
 */
export interface PlanFrame {
  readonly list: readonly Action[]
  i: number
  left?: number
  until?: Cond
}

export interface World {
  readonly w: number
  readonly h: number
  readonly cells: readonly Cell[]
  readonly robots: RobotState[]
  tick: number
  readonly rng: Rng
  /**
   * Звёзды берутся блоком «взять звезду», а не сами при въезде. Так на
   * неделе, где этот блок есть: без него звезда под роботом — просто
   * клетка, и ребёнку нужна пара «на звезде → взять».
   */
  readonly manualPick: boolean
  readonly params: ChallengeParams
  /** Дом миссии: финиш, а без него — старт. Индекс клетки. */
  readonly home: number
  /** На карте есть парковка: в миссии её надо отстоять. */
  readonly hasPark: boolean
  /** Сколько тиков стоять на парковке (`params.park` секунд). */
  readonly parkTicks: number
}

/** Что датчик видит в одной клетке. Ядро заполняет это раз в тик для четырёх клеток вокруг робота. */
export interface Seen {
  readonly wall: boolean
  readonly spike: boolean
  /** Звезда, которую этот робот ещё не брал. */
  readonly star: boolean
  /** Линия. Под роботом — только сама линия `-`; по сторонам — и старт, финиш, станции: дорога сквозь них не обрывается. */
  readonly line: boolean
  /** Кубик этого робота, ещё не доставленный, а рука пуста. */
  readonly cube: boolean
  /** Парковка, которую ещё не отстоял. */
  readonly park: boolean
  /** Синяя площадка — только с кубиком в руке: пора класть. */
  readonly blue: boolean
  readonly finish: boolean
}

/**
 * Ощущения робота: четыре клетки вокруг и рука. Блоки-условия только читают:
 * датчик «[где] [что]» берёт `sense[где][что]`, и ничего сверх этого в ядре
 * про датчики нет.
 */
export interface Sense {
  readonly ahead: Seen
  readonly left: Seen
  readonly right: Seen
  readonly under: Seen
  /** Кубик в руке — память робота, а не клетка мира. */
  readonly carrying: boolean
}

/** Что видит блок внутри `sim`. Ничего снаружи `ctx` блок трогать не может. */
export interface Ctx {
  readonly world: World
  readonly robot: RobotState
  readonly sense: Sense
  /**
   * Действие стоит в скрипте из нескольких. Тогда «ехать вперёд» — это одна
   * клетка, а не намерение на тик: иначе второе действие никогда не настало бы.
   */
  readonly inSequence: boolean
  /** Поставить намерение на этот тик. */
  intent(kind: Intent): void
  /** Начать манёвр из примитивов; робот занят, пока список не пуст. */
  maneuver(steps: readonly Primitive[]): void
}

// ───────────────────────────────────────────────────────────────── блоки

export type BlockColor = 'motor' | 'sense' | 'always' | 'control'
export type Hardware = 'motor' | 'motion' | 'tilt' | 'motor2' | 'color' | 'claw'

export interface BlockUi {
  /** Ключ иконки в `src/arena/block-icons.ts`. */
  readonly icon: string
  readonly text: string
  readonly speech: string
  readonly color: BlockColor
}

export interface BlockExample {
  readonly map: MapData
  /** В какой игре гонять пример; пусто — гонка. */
  readonly discipline?: DisciplineId
  readonly params?: ChallengeParams
  /** Правило кортежем: условие, действие, аргумент действия; либо условие и список шагов. */
  readonly brain: readonly (
    | readonly [CondId, ActionId]
    | readonly [CondId, ActionId, Arg]
    | readonly [Cond, readonly Action[]]
  )[]
  /** Звёзды берутся блоком: пример про «взять звезду». */
  readonly manualPick?: boolean
  readonly expect: {
    readonly finished?: boolean
    readonly crashes?: number
    readonly bumps?: number
    readonly stars?: number
    readonly ticksMax?: number
    readonly stoppedAt?: number
    readonly dist?: number
    readonly off?: number
    readonly parked?: number
    readonly delivered?: number
  }
}

interface BlockBase {
  readonly id: BlockId
  readonly ui: BlockUi
  /** Допустимые варианты. Пусто — блок без варианта. */
  readonly args?: readonly Arg[]
  /** Вариант, который подразумевается, если не выбран: «ехать вперёд» — это быстро. Без него вариант обязателен. */
  readonly defaultArg?: Arg
  readonly worksIn: readonly DisciplineId[]
  readonly teachesAt: string
  /** Как это делается на настоящем WeDo; `null` — на железе такого нет. */
  readonly real: { readonly needs: readonly Hardware[]; readonly code: string } | null
  readonly example: BlockExample
}

export interface CondBlock extends BlockBase {
  readonly id: CondId
  readonly kind: 'cond'
  sim(ctx: Ctx, arg?: Arg): boolean
}

export interface ActionBlock extends BlockBase {
  readonly id: ActionId
  readonly kind: 'action'
  sim(ctx: Ctx, arg?: Arg): void
}

/** Управление: у него нет `sim` — его исполняет сам симулятор, а не блок. */
export interface ControlBlock extends BlockBase {
  readonly id: ControlId
  readonly kind: 'control'
}

export type Block = CondBlock | ActionBlock | ControlBlock

// ───────────────────────────────────────────────────────────────── трасса

export interface RobotFrame {
  readonly x: number
  readonly y: number
  readonly dir: Dir
  readonly busy: boolean
  readonly stun: boolean
  readonly finished: boolean
  readonly stars: number
  /** Индекс правила, чьё облачко висит над роботом (−1 — никакого). Пока
   *  робот доделывает манёвр, это правило, которое манёвр начало. */
  readonly rule: number
  /** Кубик в руке. */
  readonly carrying: boolean
  /** Парковка отстояна; съездов с линии; ударов о стену — для табло по ходу заезда. */
  readonly parked: boolean
  readonly off: number
  readonly bumps: number
}

export interface Frame {
  readonly tick: number
  readonly robots: readonly RobotFrame[]
  /** Звёзды, снятые каждым роботом к этому тику: индексы клеток. */
  readonly taken: readonly (readonly number[])[]
  /** Где лежат кубики каждого робота: индекс клетки или −1 — в руке. */
  readonly objects: readonly (readonly number[])[]
}

/**
 * `stall` — заезд окончен досрочно: робот стоит и уже не поедет. `off` —
 * съехал с линии, `park` — отстоял парковку, `grab` — схватил кубик, `drop`
 * — положил мимо, `deliver` — положил на синюю площадку.
 */
export type EventKind =
  | 'star' | 'crash' | 'bump' | 'finish' | 'stop' | 'timeout' | 'stall'
  | 'off' | 'park' | 'grab' | 'drop' | 'deliver'

export interface ArenaEvent {
  readonly tick: number
  readonly robot: number
  readonly kind: EventKind
}

export type MeasureId =
  | 'finished' | 'ticks' | 'stars' | 'crashes' | 'bumps' | 'rules' | 'dist'
  | 'off' | 'parked' | 'delivered'
export type Measures = Readonly<Record<MeasureId, number>>

/** Все меры по порядку: разбор, очки и чтение документов идут по нему. */
export const MEASURE_IDS: readonly MeasureId[] = [
  'finished', 'ticks', 'stars', 'crashes', 'bumps', 'rules', 'dist', 'off', 'parked', 'delivered',
]

export interface Outcome {
  /** По роботу: что намерили. `finished` — 1 или 0, `ticks` — когда финишировал
   *  (или `MAX_TICKS`, если нет). */
  readonly measures: readonly Measures[]
  /** Сколько раз сработало каждое правило, по роботу. */
  readonly used: readonly (readonly number[])[]
}

export interface Trace {
  /** Кадр на тик, начиная с нулевого (стартовые позиции). */
  readonly frames: readonly Frame[]
  /** По роботу: какое правило сработало в тике (−1 — ничего). */
  readonly fired: readonly Int8Array[]
  readonly events: readonly ArenaEvent[]
  readonly outcome: Outcome
  readonly ticks: number
}

// ───────────────────────────────────────────────────────────────── задание

export type Scoring = Readonly<Partial<Record<MeasureId, number>>>

export interface Challenge {
  readonly id: string
  readonly title: string
  readonly discipline: DisciplineId
  readonly map: MapData
  /** Какие блоки в эту неделю есть у всех. */
  readonly blocks: readonly BlockId[]
  readonly limits: { readonly maxRules: number }
  /** Веса: `score = Σ measure × weight`. */
  readonly scoring: Scoring
  readonly seed: number
  /** Версия ядра, которой считать. */
  readonly core: string
  /**
   * `fixed` (или пусто) — карта одна на всех, та, что в `map`. `random` —
   * `map` только образец размера и стиля, а каждый ребёнок едет по своей,
   * сгенерированной из сида и его имени (`challengeFor`). Судья, лобби и
   * страница получают одну и ту же карту, потому что считают одинаково.
   */
  readonly mapMode?: MapMode
  /** Настройки игры: секунды на парковке, столбики и разрывы случайной линии. */
  readonly params?: ChallengeParams
}

export type MapMode = 'fixed' | 'random'

// ───────────────────────────────────────────────────────────────── робот снаружи

export type ChassisId = 'rover' | 'tractor' | 'crab'
export type DecalId = 'none' | 'flame' | 'star' | 'bolt' | 'heart' | 'stripe'

/** Закрытые списки: их же проверяют правила базы, поэтому они лежат в ядре. */
export const CHASSIS_IDS: readonly ChassisId[] = ['rover', 'tractor', 'crab']
export const DECAL_IDS: readonly DecalId[] = ['none', 'flame', 'star', 'bolt', 'heart', 'stripe']

/**
 * Внешность робота. На результат не влияет ничего: шасси пока тоже только
 * силуэт — по замыслу класс открывается уроком и решает в сумо, но в гонке
 * все едут одинаково.
 */
export interface Skin {
  readonly chassis: ChassisId
  /** Цвета — hex-строки `#rrggbb`. */
  readonly body: string
  readonly accent: string
  readonly eye: string
  readonly decal: DecalId
}

/** Бот: готовый мозг с именем и внешностью, чтобы ребёнку было с кем ехать. */
export interface Bot {
  readonly id: string
  readonly name: string
  /** Одна фраза о характере, её Бип читает вслух. */
  readonly blurb: string
  readonly skin: Skin
  readonly brain: Brain
}
