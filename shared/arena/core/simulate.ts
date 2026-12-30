import type {
  Action, ArenaEvent, Brain, Challenge, ChallengeParams, Cond, Ctx, Dir, DisciplineId, Frame, Intent, MapData, Measures,
  PlainAction, PlanFrame, Primitive, RobotFrame, RobotState, Sense, Trace, World,
} from './types.ts'
import {
  MAX_TICKS, PACE_FAST, PACE_SLOW, PARAMS, STALL_TICKS, STUN_TICKS, TICKS_PER_SECOND, isIf, isPlain, isRepeat,
} from './types.ts'
import { DX, DY, cellAt, parseMap, turnLeft, turnRight } from './grid.ts'
import { makeRng } from './rng.ts'
import { BLOCKS } from '../blocks/index.ts'
import { DISCIPLINES, disciplineById, type Discipline } from '../disciplines/index.ts'

/**
 * Симулятор: из мозгов и карты — трасса.
 *
 * Тик устроен так, для каждого робота по индексу: оглушённый пропускает ход;
 * занятый манёвром доделывает примитив; у кого в скрипте остались действия —
 * начинает следующее; свободный получает ощущения, первое подходящее правило
 * и его первое действие. Действие лишь ставит намерение или манёвр; двигает
 * робота `resolve`, и только он знает про стены, шипы и звёзды. Потом слово
 * дисциплине: она смотрит, кто доехал.
 *
 * Скрипт из одного действия — это правило, каким оно было всегда: «ехать
 * вперёд» держит намерение тик за тиком, пока условие держит. Всё остальное
 * исполняется как в Scratch: по очереди, каждое действие до конца («ехать
 * вперёд» — на клетку, «стоп» — постоять тик), «если» и «пока не» смотрят
 * на свежие ощущения, когда до них дошла очередь, и пока скрипт не кончился,
 * робот правила не читает. Упёрся в стену или влетел в шипы — скрипт
 * обрывается, робот снова читает правила. Скрипт, который в этот тик
 * ничего не сделал («если» не сошлось, «пока не» сразу выполнилось), не
 * считается сработавшим: слово получает следующее правило.
 *
 * Звёзды берутся сами при въезде, если в задании нет блока «взять»; есть —
 * только им (`world.manualPick`).
 *
 * «При старте» — один раз и раньше всех: в первый тик такие правила
 * читаются первыми, где бы они ни лежали, потом помечаются отработавшими.
 * Мозг из одних «при старте», который всё исполнил, заканчивает заезд
 * сразу, не дожидаясь `STALL_TICKS`: ждать нечего.
 *
 * Нумерация: кадр 0 — старт, кадр `k` — мир после тика `k`. События и
 * сработавшие правила помечены тем тиком, в котором случились, поэтому
 * плеер, входя в кадр `k`, показывает ровно то, что этот кадр породило.
 *
 * Заезд кончается раньше `MAX_TICKS`, если все недоехавшие роботы
 * `STALL_TICKS` тиков подряд не сдвинулись и не заняты: упёрлись в стену,
 * встали по «стоп», крутятся на месте. Это и есть «таймаут» для застрявшего
 * робота — одинаковый у ребёнка, у судьи и в лобби, потому что он в ядре.
 * Стоянка ради задания (парковка в миссии) — не застревание: дисциплина
 * держит `robot.hold`, и такой робот считается занятым.
 *
 * Кубики миссии — тела, а не клетки: у каждого робота свой список, где
 * какой лежит (`objects`), и клетка `R` на карте — только где он лежал в
 * начале. «Взять» снимает кубик с клетки в руку (и звезду — с клетки в
 * счёт), «положить» кладёт кубик под робота; на синей площадке это доставка.
 */

export function makeWorld(map: MapData, robotCount: number, seed: number, manualPick = false, params: ChallengeParams = {}): World {
  const parsed = parseMap(map)
  const objects: number[] = []
  let hasPark = false
  parsed.cells.forEach((c, i) => {
    if (c === 'R') objects.push(i)
    if (c === 'P') hasPark = true
  })
  const home = parsed.finish ? parsed.finish.y * parsed.w + parsed.finish.x : parsed.start.y * parsed.w + parsed.start.x
  const parkSeconds = params.park ?? PARAMS.parkDefault
  const robots: RobotState[] = []
  for (let i = 0; i < robotCount; i++) {
    robots.push({
      x: parsed.start.x,
      y: parsed.start.y,
      dir: parsed.start.dir,
      pace: PACE_FAST,
      cooldown: 0,
      busy: null,
      plan: null,
      started: false,
      stun: 0,
      intent: null,
      busyRule: -1,
      stars: 0,
      bumps: 0,
      crashes: 0,
      dist: 0,
      finishedAt: null,
      taken: new Uint8Array(parsed.w * parsed.h),
      movedTick: 0,
      from: -1,
      trail: -1,
      hold: 0,
      parkedFor: 0,
      parked: false,
      carrying: -1,
      objects: Int32Array.from(objects),
      off: 0,
    })
  }
  return {
    w: parsed.w,
    h: parsed.h,
    cells: parsed.cells,
    robots,
    tick: 0,
    rng: makeRng(seed),
    manualPick,
    params,
    home,
    hasPark,
    parkTicks: Math.max(1, parkSeconds | 0) * TICKS_PER_SECOND,
  }
}

/** Звёзды берутся рукой, если на неделе есть блок «взять». */
export const needsPick = (challenge: Pick<Challenge, 'blocks'>): boolean => challenge.blocks.includes('take')

/** Сколько кубиков робота лежит на синих площадках. */
export function deliveredOf(world: World, robot: RobotState): number {
  let n = 0
  for (let k = 0; k < robot.objects.length; k++) {
    const idx = robot.objects[k] as number
    if (idx >= 0 && world.cells[idx] === 'B') n++
  }
  return n
}

export function simulate(challenge: Challenge, brains: readonly Brain[]): Trace {
  const discipline = disciplineById(challenge.discipline)
  if (!discipline) throw new Error(`Дисциплина «${challenge.discipline}» ещё не умеет считаться`)
  return run(discipline, challenge.map, brains, challenge.seed, MAX_TICKS, needsPick(challenge), challenge.params ?? {})
}

export function runRace(
  map: MapData,
  brains: readonly Brain[],
  seed: number,
  maxTicks = MAX_TICKS,
  manualPick = false,
): Trace {
  return run(DISCIPLINES.race as Discipline, map, brains, seed, maxTicks, manualPick, {})
}

/** Заезд в любой игре реестра без задания: для примеров блоков и тестов. */
export function runWith(
  id: DisciplineId,
  map: MapData,
  brains: readonly Brain[],
  seed: number,
  opts: { maxTicks?: number; manualPick?: boolean; params?: ChallengeParams } = {},
): Trace {
  const discipline = disciplineById(id)
  if (!discipline) throw new Error(`Дисциплина «${id}» ещё не умеет считаться`)
  return run(discipline, map, brains, seed, opts.maxTicks ?? MAX_TICKS, opts.manualPick ?? false, opts.params ?? {})
}

/** Что ядро помнит о роботе между тиками сверх его состояния: служебное, в кадр не попадает. */
interface Memo {
  /** Уже упёрся в эту стену и посчитал удар; сбрасывается шагом или поворотом. */
  contact: boolean
  /** Стоял по «стоп» в прошлый тик — чтобы событие «стоп» было одно на остановку. */
  stopped: boolean
  /** Снятые звёзды отсортированным списком; новый массив на каждую звезду, кадры делят старые. */
  taken: readonly number[]
  /** Последний тик, в котором робот сдвинулся, повернулся или был занят. */
  movedAt: number
}

/** Все недоехавшие стоят дольше `STALL_TICKS` — заезд можно заканчивать. */
function stalled(world: World, memo: readonly Memo[]): boolean {
  let idle = 0
  for (let i = 0; i < world.robots.length; i++) {
    const r = world.robots[i] as RobotState
    if (r.finishedAt !== null) continue
    if (r.stun > 0 || r.busy || r.plan || r.hold > 0) return false
    if (world.tick - (memo[i] as Memo).movedAt < STALL_TICKS) return false
    idle++
  }
  return idle > 0
}

function run(
  discipline: Discipline,
  map: MapData,
  brains: readonly Brain[],
  seed: number,
  maxTicks: number,
  manualPick: boolean,
  params: ChallengeParams,
): Trace {
  const limit = Math.min(Math.max(0, maxTicks | 0), MAX_TICKS)
  const world = makeWorld(map, brains.length, seed, manualPick, params)
  const n = world.robots.length
  const fired: Int8Array[] = []
  const memo: Memo[] = []
  for (let i = 0; i < n; i++) {
    fired.push(new Int8Array(MAX_TICKS + 1).fill(-1))
    memo.push({ contact: false, stopped: false, taken: [], movedAt: 0 })
  }
  const events: ArenaEvent[] = []
  const frames: Frame[] = [snapshot(world, memo, new Array<number>(n).fill(-1))]

  let stall = false
  while (world.tick < limit && !discipline.finished(world) && !stall) {
    world.tick++
    const rules = new Array<number>(n).fill(-1)
    for (let i = 0; i < n; i++) {
      const robot = world.robots[i] as RobotState
      const brain = brains[i] as Brain
      const m = memo[i] as Memo
      const f = fired[i] as Int8Array
      if (robot.finishedAt !== null) continue
      robot.pace = PACE_FAST
      robot.from = -1
      if (robot.stun > 0) {
        robot.stun--
        continue
      }
      if (robot.busy) {
        rules[i] = robot.busyRule
      } else {
        // Скрипт продолжается: следующее действие, то же правило над головой.
        const next = robot.plan ? nextStep(discipline, world, robot) : null
        if (next) {
          act(world, robot, discipline, next, true)
          rules[i] = robot.busyRule
        } else {
          robot.plan = null
          const k = think(discipline, world, robot, brain)
          f[world.tick] = k
          rules[i] = k
          if (robot.busy || robot.plan) robot.busyRule = k
          // Нечего больше делать: все правила — «при старте», и они отработали.
          if (k < 0 && robot.started && brain.rules.every((r) => r.when.id === 'start')) m.movedAt = world.tick - STALL_TICKS
        }
      }
      const wasX = robot.x
      const wasY = robot.y
      const wasDir = robot.dir
      resolve(world, i, robot, m, events)
      if (robot.x !== wasX || robot.y !== wasY || robot.dir !== wasDir) robot.movedTick = world.tick
      if (robot.movedTick === world.tick || robot.busy || robot.plan) m.movedAt = world.tick
    }
    discipline.tick(world, events)
    // Стоянка ради задания — активность: иначе робот, отстоявший парковку,
    // считался бы застрявшим в тот же тик, как её отстоял.
    for (let i = 0; i < n; i++) if ((world.robots[i] as RobotState).hold > 0) (memo[i] as Memo).movedAt = world.tick
    frames.push(snapshot(world, memo, rules))
    stall = stalled(world, memo)
  }

  if (!discipline.finished(world)) {
    for (let i = 0; i < n; i++) {
      if ((world.robots[i] as RobotState).finishedAt === null) {
        events.push({ tick: world.tick, robot: i, kind: stall ? 'stall' : 'timeout' })
      }
    }
  }

  const measures: Measures[] = []
  const used: number[][] = []
  for (let i = 0; i < n; i++) {
    const robot = world.robots[i] as RobotState
    const brain = brains[i] as Brain
    measures.push({
      finished: robot.finishedAt === null ? 0 : 1,
      ticks: robot.finishedAt === null ? limit : robot.finishedAt,
      stars: robot.stars,
      crashes: robot.crashes,
      bumps: robot.bumps,
      rules: brain.rules.length,
      dist: robot.dist,
      off: robot.off,
      parked: robot.parked ? 1 : 0,
      delivered: deliveredOf(world, robot),
    })
    const counts = new Array<number>(brain.rules.length).fill(0)
    const f = fired[i] as Int8Array
    for (let t = 1; t <= world.tick; t++) {
      const k = f[t] as number
      if (k >= 0 && k < counts.length) counts[k] = (counts[k] as number) + 1
    }
    used.push(counts)
  }

  return { frames, fired, events, outcome: { measures, used }, ticks: world.tick }
}

/**
 * Ощущения → первое подходящее правило → его первое действие. Остальной
 * скрипт ложится в `plan` и пойдёт по одному действию в следующих тиках.
 * Правило, чей скрипт в этот тик ничего не сделал, пропускается — слово
 * получает следующее. Возвращает индекс сработавшего правила.
 */
function think(discipline: Discipline, world: World, robot: RobotState, brain: Brain): number {
  const sense: Sense = discipline.sense(world, robot)
  const ctx = makeCtx(world, robot, sense, false)
  // «При старте» — первыми, где бы они ни лежали: иначе шапка под «всегда»
  // не сработала бы никогда, а ребёнок не понял бы почему.
  const order: number[] = []
  brain.rules.forEach((r, k) => {
    if (r.when.id === 'start') order.push(k)
  })
  brain.rules.forEach((r, k) => {
    if (r.when.id !== 'start') order.push(k)
  })
  for (const k of order) {
    const rule = brain.rules[k]
    if (!rule) continue
    const cond = BLOCKS[rule.when.id]
    if (cond.kind !== 'cond' || !cond.sim(ctx, rule.when.arg)) continue
    const once = rule.when.id === 'start'
    const only = rule.do.length === 1 ? rule.do[0] : undefined
    // Скрипт старта идёт целиком и один раз, даже из одного действия:
    // «при старте — ехать вперёд» — это одна клетка, а не намерение на тик.
    if (only && isPlain(only) && !once) {
      act(world, robot, discipline, only, false)
      return k
    }
    robot.plan = [{ list: rule.do, i: 0 }]
    const first = nextStep(discipline, world, robot)
    if (!first) {
      robot.plan = null
      if (once) robot.started = true
      continue
    }
    if (once) robot.started = true
    act(world, robot, discipline, first, true)
    return k
  }
  return -1
}

/** Сколько раз за тик можно шагнуть по управлению, не сделав ни одного действия: страховка от пустых циклов. */
const CONTROL_BUDGET = 32

function holds(discipline: Discipline, world: World, robot: RobotState, cond: Cond): boolean {
  const block = BLOCKS[cond.id]
  if (block.kind !== 'cond') return false
  return block.sim(makeCtx(world, robot, discipline.sense(world, robot), true), cond.arg)
}

/**
 * Следующее обычное действие скрипта. Идёт по стопке списков: «если» и
 * «повторить» открывают вложенный список, конец списка закрывает его.
 * Проверки смотрят на ощущения прямо сейчас. Если скрипт кончился или за
 * `CONTROL_BUDGET` шагов не нашёл ни одного действия — `null`, и план снят.
 */
function nextStep(discipline: Discipline, world: World, robot: RobotState): PlainAction | null {
  const stack: PlanFrame[] | null = robot.plan
  if (!stack) return null
  for (let budget = CONTROL_BUDGET; budget > 0; budget--) {
    const frame = stack[stack.length - 1]
    if (!frame) break
    if (frame.i >= frame.list.length) {
      if (frame.left !== undefined && frame.left > 1) {
        frame.left--
        frame.i = 0
        continue
      }
      if (frame.until && !holds(discipline, world, robot, frame.until)) {
        frame.i = 0
        continue
      }
      stack.pop()
      continue
    }
    const step = frame.list[frame.i++] as Action
    if (isPlain(step)) return step
    if (isIf(step)) {
      const branch = holds(discipline, world, robot, step.if) ? step.then : (step.else ?? [])
      if (branch.length > 0) stack.push({ list: branch, i: 0 })
      continue
    }
    if (isRepeat(step)) {
      if (step.repeat > 0 && step.do.length > 0) stack.push({ list: step.do, i: 0, left: step.repeat })
      continue
    }
    if (step.do.length > 0 && !holds(discipline, world, robot, step.until)) {
      stack.push({ list: step.do, i: 0, until: step.until })
    }
  }
  robot.plan = null
  return null
}

/** Исполнить одно действие: намерение или манёвр. Ощущения — свежие, на этот тик. */
function act(world: World, robot: RobotState, discipline: Discipline, action: PlainAction, inSequence: boolean): void {
  const block = BLOCKS[action.id]
  if (block.kind !== 'action') return
  const sense: Sense = discipline.sense(world, robot)
  block.sim(makeCtx(world, robot, sense, inSequence), action.arg)
}

function makeCtx(world: World, robot: RobotState, sense: Sense, inSequence: boolean): Ctx {
  return {
    world,
    robot,
    sense,
    inSequence,
    intent(kind: Intent) {
      robot.intent = kind
    },
    maneuver(steps: readonly Primitive[]) {
      robot.busy = steps.length > 0 ? steps.slice() : null
      robot.intent = null
    },
  }
}

/**
 * Намерение и манёвр → движение. Один шаг раз в `pace` тиков: после шага
 * `cooldown = pace`, шаг возможен, когда он досчитал до нуля. Поворот
 * занимает тик и не ждёт отсчёта — так «повернуть» посреди езды не тормозит.
 * Примитив `W` — постоять тик («стоп» внутри скрипта), `f` — шаг медленно,
 * `P` — взять то, что под роботом: звезду в счёт, кубик в руку.
 */
function resolve(world: World, index: number, robot: RobotState, m: Memo, events: ArenaEvent[]): void {
  if (robot.cooldown > 0) robot.cooldown--
  const head = robot.busy ? robot.busy[0] : undefined
  if (head === 'L' || head === 'R') {
    robot.dir = head === 'L' ? turnLeft(robot.dir) : turnRight(robot.dir)
    m.contact = false
    m.stopped = false
    advance(robot)
    robot.intent = null
    return
  }
  if (head === 'W') {
    advance(robot)
    robot.intent = 'stop'
  }
  if (head === 'P') {
    advance(robot)
    robot.intent = 'take'
  }
  if (head === 'D') {
    advance(robot)
    robot.intent = 'drop'
  }
  if (head === 'f') {
    robot.pace = PACE_SLOW
    robot.intent = 'forward'
  }
  if (head === 'F') robot.intent = 'forward'

  if (robot.intent === 'stop') {
    if (!m.stopped) events.push({ tick: world.tick, robot: index, kind: 'stop' })
    m.stopped = true
  } else if (robot.intent === 'take') {
    // Одна рука на всё: звезда под роботом уходит в счёт, кубик — в руку.
    m.stopped = false
    takeStar(world, index, robot, m, events, robot.x, robot.y)
    grabCube(world, index, robot, events)
  } else if (robot.intent === 'drop') {
    m.stopped = false
    dropCube(world, index, robot, events)
  } else if (robot.intent === 'forward') {
    m.stopped = false
    if (robot.cooldown === 0) step(world, index, robot, m, events)
  }
  robot.intent = null
}

function step(world: World, index: number, robot: RobotState, m: Memo, events: ArenaEvent[]): void {
  const nx = robot.x + (DX[robot.dir] as number)
  const ny = robot.y + (DY[robot.dir] as number)
  const cell = cellAt(world, nx, ny)
  if (cell === '#') {
    if (!m.contact) {
      robot.bumps++
      events.push({ tick: world.tick, robot: index, kind: 'bump' })
    }
    m.contact = true
    // Манёвр упёрся в стену: обрываем вместе со скриптом, чтобы правила снова читались.
    robot.busy = null
    robot.plan = null
    return
  }
  robot.from = robot.y * world.w + robot.x
  robot.trail = robot.from
  robot.x = nx
  robot.y = ny
  robot.dist++
  robot.cooldown = robot.pace
  m.contact = false
  advance(robot)
  if (cell === '^' && robot.pace === PACE_FAST) {
    robot.crashes++
    robot.stun = STUN_TICKS
    robot.busy = null
    robot.plan = null
    events.push({ tick: world.tick, robot: index, kind: 'crash' })
  }
  if (!world.manualPick) takeStar(world, index, robot, m, events, nx, ny)
}

/** Снять звезду с клетки, если она там и этот робот её ещё не брал. */
function takeStar(world: World, index: number, robot: RobotState, m: Memo, events: ArenaEvent[], x: number, y: number): void {
  if (cellAt(world, x, y) !== '*') return
  const idx = y * world.w + x
  if (robot.taken[idx] !== 0) return
  robot.taken[idx] = 1
  robot.stars++
  m.taken = [...m.taken, idx].sort((a, b) => a - b)
  events.push({ tick: world.tick, robot: index, kind: 'star' })
}

/** Взять кубик, который лежит под роботом. Рука одна: с кубиком в руке брать нечем. */
function grabCube(world: World, index: number, robot: RobotState, events: ArenaEvent[]): void {
  if (robot.carrying >= 0) return
  const idx = robot.y * world.w + robot.x
  for (let k = 0; k < robot.objects.length; k++) {
    if (robot.objects[k] !== idx) continue
    robot.objects[k] = -1
    robot.carrying = k
    events.push({ tick: world.tick, robot: index, kind: 'grab' })
    return
  }
}

/** Положить кубик под робота. На синей площадке — доставка, где угодно ещё — просто положил. */
function dropCube(world: World, index: number, robot: RobotState, events: ArenaEvent[]): void {
  if (robot.carrying < 0) return
  const idx = robot.y * world.w + robot.x
  robot.objects[robot.carrying] = idx
  robot.carrying = -1
  events.push({ tick: world.tick, robot: index, kind: world.cells[idx] === 'B' ? 'deliver' : 'drop' })
}

/** Примитив исполнен: снять его с очереди; пустая очередь — робот свободен. */
function advance(robot: RobotState): void {
  if (!robot.busy) return
  robot.busy.shift()
  if (robot.busy.length === 0) robot.busy = null
}

function snapshot(world: World, memo: readonly Memo[], rules: readonly number[]): Frame {
  const robots: RobotFrame[] = world.robots.map((r, i) => ({
    x: r.x,
    y: r.y,
    dir: r.dir as Dir,
    busy: r.busy !== null || r.plan !== null,
    stun: r.stun > 0,
    finished: r.finishedAt !== null,
    stars: r.stars,
    rule: rules[i] ?? -1,
    carrying: r.carrying >= 0,
    parked: r.parked,
    off: r.off,
    bumps: r.bumps,
  }))
  return {
    tick: world.tick,
    robots,
    taken: memo.map((m) => m.taken),
    objects: world.robots.map((r) => Array.from(r.objects)),
  }
}
