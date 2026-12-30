import type { Brain, Challenge, ChallengeParams, DisciplineId, MapData, Rng } from './core/types.ts'
import { PARAMS } from './core/types.ts'
import { makeRng } from './core/rng.ts'
import { simulate } from './core/simulate.ts'

/**
 * Случайные карты: одна и та же для одного ребёнка, разные для разных.
 *
 * Задание с `mapMode: 'random'` хранит в `map` только образец: его размер и
 * дисциплина задают, какие карты получатся. Настоящая карта ребёнка —
 * `challengeFor(challenge, who)`, где `who` — имя его попытки (`uid_childId`)
 * или, в песочнице, случайный ключ, который страница хранит у себя. Из сида задания и этого
 * имени считается один хэш, и из него генератор строит карту. Страница,
 * лобби и судья в облаке зовут одну и ту же функцию с одним и тем же `who`,
 * поэтому видят одну и ту же карту — как и с одной картой на всех.
 *
 * Зачем это ребёнку. На одной карте побеждает мозг, подогнанный под неё:
 * «повернуть, три раза вперёд, повернуть». На случайной — только мозг,
 * который смотрит по сторонам. Организатор включает случайные карты,
 * когда класс уже прошёл заготовленные и пора учиться писать гибко.
 *
 * Три генератора. Лабиринт — «идеальный», без петель: правило левой руки
 * его гарантированно проходит, и это обещание, на которое ребёнок может
 * опереться. Гонка — поле с одиночными столбиками, шипами и звёздами;
 * столбики не соседствуют, чтобы «обойти» справлялся с каждым, и дорога
 * от старта к финишу проверяется поиском — карты без дороги не бывает.
 * Линия — ломаная слева направо, которая нигде не касается сама себя:
 * датчик сбоку видит линию только на повороте, и три правила по линии
 * проходят любую такую ломаную. Столбики и разрывы на ней — по настройкам
 * задания (`params`), это и есть усложнение недели.
 *
 * Миссия случайной не бывает: поле как на WRO рисует организатор.
 */

/** Столько случайных карт проверяет эталон организатора перед публикацией. */
export const RANDOM_SAMPLES = 12

export const sampleWho = (i: number): string => `sample-${i + 1}`

/** FNV-1a от «сид:имя»: целое для генератора. */
export function whoSeed(seed: number, who: string): number {
  let h = 0x811c9dc5
  const s = `${seed}:${who}`
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i) & 0xff
    h = Math.imul(h, 0x01000193) >>> 0
    h ^= s.charCodeAt(i) >>> 8
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export type GenKind = 'maze' | 'race' | 'line'

/** Какой генератор у игры; `null` — у этой игры случайных карт не бывает. */
export function genKindOf(discipline: DisciplineId): GenKind | null {
  switch (discipline) {
    case 'maze':
      return 'maze'
    case 'race':
      return 'race'
    case 'line':
      return 'line'
    default:
      return null
  }
}

/** Размеры, в которых генератор умеет строить: рамка плюс хоть что-то внутри. */
export const GEN = { minW: 7, minH: 5, maxW: 40, maxH: 24 } as const

function clampSize(w: number, h: number): { w: number; h: number } {
  return {
    w: Math.min(Math.max(w | 0, GEN.minW), GEN.maxW),
    h: Math.min(Math.max(h | 0, GEN.minH), GEN.maxH),
  }
}

// ───────────────────────────────────────────────────────────── лабиринт

/**
 * Идеальный лабиринт обратным ходом: клетки на нечётных координатах, стены
 * между ними. Чётный размер уменьшается на один — ряд стен снаружи ядро и
 * так видит, а рваная рамка на экране читалась бы как ошибка.
 */
function genMaze(w0: number, h0: number, seed: number): string[] {
  const w = w0 % 2 === 0 ? w0 - 1 : w0
  const h = h0 % 2 === 0 ? h0 - 1 : h0
  const rng = makeRng(seed)
  const grid: string[][] = []
  for (let y = 0; y < h; y++) grid.push(new Array<string>(w).fill('#'))

  const cw = (w - 1) / 2
  const ch = (h - 1) / 2
  const seen = new Uint8Array(cw * ch)
  const stack: number[] = []
  const at = (cx: number, cy: number): number => cy * cw + cx

  const start = { cx: 0, cy: rng.next(ch) }
  seen[at(start.cx, start.cy)] = 1
  grid[start.cy * 2 + 1]![start.cx * 2 + 1] = '.'
  stack.push(at(start.cx, start.cy))

  const DX = [0, 1, 0, -1]
  const DY = [-1, 0, 1, 0]
  while (stack.length > 0) {
    const cur = stack[stack.length - 1] as number
    const cx = cur % cw
    const cy = (cur - cx) / cw
    const options: number[] = []
    for (let d = 0; d < 4; d++) {
      const nx = cx + (DX[d] as number)
      const ny = cy + (DY[d] as number)
      if (nx < 0 || ny < 0 || nx >= cw || ny >= ch || seen[at(nx, ny)]) continue
      options.push(d)
    }
    if (options.length === 0) {
      stack.pop()
      continue
    }
    const d = options[rng.next(options.length)] as number
    const nx = cx + (DX[d] as number)
    const ny = cy + (DY[d] as number)
    seen[at(nx, ny)] = 1
    grid[cy * 2 + 1 + (DY[d] as number)]![cx * 2 + 1 + (DX[d] as number)] = '.'
    grid[ny * 2 + 1]![nx * 2 + 1] = '.'
    stack.push(at(nx, ny))
  }

  grid[start.cy * 2 + 1]![1] = 'S'
  // Финиш — у правого края, в той клетке, до которой от старта дальше всего
  // по правому столбцу: так дорога длиннее, а угадать её сложнее.
  const far = farthestInColumn(grid, w, h, cw - 1, start)
  grid[far]![w - 2] = 'F'
  return grid.map((row) => row.join(''))
}

/** Строка правого столбца, самая далёкая от старта по числу шагов. */
function farthestInColumn(grid: string[][], w: number, h: number, cx: number, start: { cx: number; cy: number }): number {
  const dist = bfs(grid.map((r) => r.join('')), w, h, 1, start.cy * 2 + 1, (c) => c !== '#')
  let best = -1
  let bestY = 1
  for (let cy = 0; cy < (h - 1) / 2; cy++) {
    const y = cy * 2 + 1
    const d = dist[y * w + cx * 2 + 1] as number
    if (d > best) {
      best = d
      bestY = y
    }
  }
  return bestY
}

// ───────────────────────────────────────────────────────────── гонка

/**
 * Поле: старт слева посередине, финиш справа, внутри столбики, шипы и
 * звёзды. Столбики одиночные и не соседствуют даже по диагонали, поэтому
 * «обойти» справляется с каждым, а рядом со стартом пусто, чтобы робот
 * не упирался в стену первым же шагом.
 */
function genRace(w: number, h: number, seed: number): string[] {
  const rng = makeRng(seed)
  const area = (w - 2) * (h - 2)
  const pillars = Math.max(1, Math.round(area / 14))
  const spikes = Math.max(1, Math.round(area / 30))
  const stars = Math.max(1, Math.round(area / 24))

  for (let attempt = 0; attempt < 40; attempt++) {
    const grid: string[][] = []
    for (let y = 0; y < h; y++) {
      const row: string[] = []
      for (let x = 0; x < w; x++) row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')
      grid.push(row)
    }
    const sy = 1 + ((h - 2) >> 1)
    const fy = 1 + rng.next(h - 2)
    grid[sy]![1] = 'S'
    grid[fy]![w - 2] = 'F'

    const free = (x: number, y: number): boolean => grid[y]![x] === '.'
    const nearStart = (x: number, y: number): boolean => Math.abs(y - sy) <= 1 && x <= 2
    const nearFinish = (x: number, y: number): boolean => Math.abs(y - fy) <= 1 && x >= w - 3
    // Столбик или шипы у самой рамки ломают «обойти»: манёвр упирается в
    // рамку, обрывается, и робот, огибая её, въезжает в шипы вслепую.
    // Поэтому и то и другое — только с отступом от края.
    const touchesWall = (x: number, y: number): boolean => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (grid[y + dy]![x + dx] === '#') return true
      }
      return false
    }
    // Сколько-то попыток на каждую фигуру: где не встало — там и не надо.
    const place = (count: number, ch: string, ok: (x: number, y: number) => boolean): void => {
      let left = count
      for (let tries = 0; tries < count * 12 && left > 0; tries++) {
        const x = 2 + rng.next(w - 4)
        const y = ch === '*' ? 1 + rng.next(h - 2) : 2 + rng.next(Math.max(1, h - 4))
        if (!free(x, y) || nearStart(x, y) || nearFinish(x, y) || !ok(x, y)) continue
        grid[y]![x] = ch
        left--
      }
    }
    place(pillars, '#', (x, y) => !touchesWall(x, y))
    place(spikes, '^', (x, y) => !touchesWall(x, y))
    place(stars, '*', () => true)

    const map = grid.map((row) => row.join(''))
    const dist = bfs(map, w, h, 1, sy, (c) => c !== '#')
    if (dist[fy * w + (w - 2)] === -1) continue
    // Звезда, до которой не дойти в обход шипов, — не звезда, а насмешка.
    const safe = bfs(map, w, h, 1, sy, (c) => c !== '#' && c !== '^')
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (grid[y]![x] === '*' && safe[y * w + x] === -1) grid[y]![x] = '.'
    }
    return grid.map((row) => row.join(''))
  }
  // Сорок неудач подряд — только на крошечном поле; тогда пустая дорога.
  const plain: string[] = []
  for (let y = 0; y < h; y++) {
    let row = ''
    for (let x = 0; x < w; x++) row += x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.'
    plain.push(row)
  }
  const sy = 1 + ((h - 2) >> 1)
  plain[sy] = `#S${plain[sy]!.slice(2, w - 2)}F#`
  return plain
}

/** Поиск в ширину по карте-строкам: расстояния от точки, −1 — не дойти. */
function bfs(map: readonly string[], w: number, h: number, sx: number, sy: number, pass: (c: string) => boolean): Int32Array {
  const dist = new Int32Array(w * h).fill(-1)
  const queue: number[] = [sy * w + sx]
  dist[sy * w + sx] = 0
  const DX = [0, 1, 0, -1]
  const DY = [-1, 0, 1, 0]
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] as number
    const cx = cur % w
    const cy = (cur - cx) / w
    for (let d = 0; d < 4; d++) {
      const nx = cx + (DX[d] as number)
      const ny = cy + (DY[d] as number)
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const ni = ny * w + nx
      if (dist[ni] !== -1 || !pass(map[ny]!.charAt(nx))) continue
      dist[ni] = (dist[cur] as number) + 1
      queue.push(ni)
    }
  }
  return dist
}

// ───────────────────────────────────────────────────────────── линия

/**
 * Длиннее этого линия не бывает: клетка — два тика, поворот — тик, и в
 * триста тиков заезда должна влезть любая ломаная с запасом на объезды.
 */
const LINE_MAX_CELLS = 80
/** Из ста колонок в стольких линия сворачивает вверх или вниз. */
const LINE_TURN_CHANCE = 55
/** Самый длинный вертикальный отрезок. */
const LINE_MAX_LEG = 5
/** Между поворотами — хотя бы одна колонка прямой; со столбиками и разрывами — прямые длиннее, чтобы им было где встать. */
const LINE_SPACING = 2
const LINE_SPACING_DECORATED = 6

interface Pt {
  x: number
  y: number
}

function blank(w: number, h: number): string[][] {
  const grid: string[][] = []
  for (let y = 0; y < h; y++) {
    const row: string[] = []
    for (let x = 0; x < w; x++) row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')
    grid.push(row)
  }
  return grid
}

/**
 * Ломаная слева направо. Идёт колонка за колонкой; в колонке, где решила
 * свернуть, уходит вверх или вниз на несколько клеток и продолжает на
 * восток. Между двумя вертикальными отрезками всегда хотя бы одна колонка
 * чистой прямой — так линия никогда не касается сама себя, и датчик сбоку
 * видит её только на повороте.
 */
function walkLine(w: number, h: number, rng: Rng, spacing: number): Pt[] {
  // Линия не жмётся к рамке: у поворота рядом со стеной робот видел бы и
  // «стена впереди», и «линия сбоку» разом, и правило про стену уводило бы
  // его с линии в объезд. На низкой карте места нет — тогда линия прямая.
  const top = h >= 7 ? 2 : 1
  const bottom = h >= 7 ? h - 3 : h - 2
  const sy = top + rng.next(bottom - top + 1)
  const path: Pt[] = [{ x: 1, y: sy }]
  let y = sy
  let lastTurn = -2
  for (let x = 2; x <= w - 2; x++) {
    path.push({ x, y })
    if (x >= w - 2) break
    const roomUp = y - top
    const roomDown = bottom - y
    if (x < lastTurn + spacing || path.length >= LINE_MAX_CELLS || rng.next(100) >= LINE_TURN_CHANCE) continue
    const dir = roomUp === 0 ? 1 : roomDown === 0 ? -1 : rng.next(2) === 0 ? -1 : 1
    const room = dir < 0 ? roomUp : roomDown
    if (room <= 0) continue
    const len = 1 + rng.next(Math.min(room, LINE_MAX_LEG))
    for (let k = 0; k < len; k++) {
      y += dir
      path.push({ x, y })
    }
    lastTurn = x
  }
  return path
}

/** Клетки `i-before..i+after` лежат в одном ряду подряд: прямой участок вокруг `i`. */
function straightAround(path: readonly Pt[], i: number, before: number, after = before): boolean {
  const c = path[i]
  if (!c) return false
  for (let k = -before; k <= after; k++) {
    const p = path[i + k]
    if (!p || p.y !== c.y || p.x !== c.x + k) return false
  }
  return true
}

/** Перемешать индексы своим генератором: порядок кандидатов — часть сида. */
function shuffled(list: number[], rng: Rng): number[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.next(i + 1)
    const t = out[i] as number
    out[i] = out[j] as number
    out[j] = t
  }
  return out
}

/**
 * Столбики на прямых участках: две клетки линии до и после, и по обе
 * стороны свободно — «обойти» с любой стороны вернёт робота на линию.
 * Ставится столько, сколько поместится, а не сколько заказано: на карте
 * образца (16 клеток в ширину) прямых хватает на один-два столбика, и
 * `obstacles: 5` даёт ровно столько же, сколько `obstacles: 2`. Так и
 * написано в подсказке к настройке в кабинете.
 * Разрывы — одна пустая клетка посреди прямого участка: датчики молчат,
 * и проехать её можно только «всегда — вперёд». Друг от друга и от
 * поворотов всё это стоит на расстоянии, чтобы объезд не попадал в разрыв.
 */
function decorateLine(grid: string[][], path: readonly Pt[], h: number, rng: Rng, params: ChallengeParams): void {
  const last = path.length - 1
  const taken: { i: number; kind: 'pillar' | 'gap' }[] = []
  // Одинаковые — не ближе четырёх клеток, разные — не ближе двух: объезд
  // столбика кончается через клетку за ним, разрыв проезжается за шаг.
  const fits = (i: number, kind: 'pillar' | 'gap'): boolean => taken.every((t) => Math.abs(t.i - i) >= (t.kind === kind ? 4 : 2))

  const pillarSpots: number[] = []
  const gapSpots: number[] = []
  // Разрыву хватает двух клеток прямой до него (робот подъезжает вдоль ряда)
  // и одной после; столбику — по две с обеих сторон и свободных боков.
  for (let i = 3; i <= last - 2; i++) {
    if (!straightAround(path, i, 2, 1)) continue
    const c = path[i] as Pt
    gapSpots.push(i)
    if (i <= last - 3 && straightAround(path, i, 2) && c.y - 1 >= 1 && c.y + 1 <= h - 2) pillarSpots.push(i)
  }
  const spots = { pillar: shuffled(pillarSpots, rng), gap: shuffled(gapSpots, rng) }
  const want = {
    pillar: Math.min(Math.max(params.obstacles ?? 0, 0), PARAMS.obstaclesMax),
    gap: Math.min(Math.max(params.gaps ?? 0, 0), PARAMS.gapsMax),
  }

  const place = (kind: 'pillar' | 'gap'): boolean => {
    const i = spots[kind].find((k) => fits(k, kind))
    if (i === undefined) return false
    const c = path[i] as Pt
    grid[c.y]![c.x] = kind === 'pillar' ? '#' : '.'
    taken.push({ i, kind })
    want[kind]--
    return true
  }

  // По очереди: столбик, разрыв, столбик… — чтобы один вид не съел все прямые.
  for (;;) {
    let placed = false
    for (const kind of ['pillar', 'gap'] as const) {
      if (want[kind] <= 0) continue
      if (place(kind)) placed = true
      else want[kind] = 0
    }
    if (!placed) break
  }
}

function genLine(w: number, h: number, seed: number, params: ChallengeParams): string[] {
  const rng = makeRng(seed)
  const grid = blank(w, h)
  const decorated = (params.obstacles ?? 0) > 0 || (params.gaps ?? 0) > 0
  const path = walkLine(w, h, rng, decorated ? LINE_SPACING_DECORATED : LINE_SPACING)
  path.forEach((p, i) => {
    grid[p.y]![p.x] = i === 0 ? 'S' : i === path.length - 1 ? 'F' : '-'
  })
  decorateLine(grid, path, h, rng, params)
  return grid.map((row) => row.join(''))
}

// ───────────────────────────────────────────────────────────── снаружи

/** Карта из сида: размер — как у образца, стиль — по дисциплине, детали — по настройкам задания. */
export function generateMap(kind: GenKind, w: number, h: number, seed: number, params: ChallengeParams = {}): MapData {
  const size = clampSize(w, h)
  switch (kind) {
    case 'maze':
      return genMaze(size.w, size.h, seed)
    case 'line':
      return genLine(size.w, size.h, seed, params)
    default:
      return genRace(size.w, size.h, seed)
  }
}

/**
 * Задание глазами одного ребёнка. Карта одна на всех — то же задание;
 * случайная — своя карта того же размера, из сида задания и имени попытки.
 * У игры без генератора карта всегда одна на всех, что бы ни стояло в `mapMode`.
 */
export function challengeFor<C extends Challenge>(challenge: C, who: string): C {
  if (challenge.mapMode !== 'random') return challenge
  const kind = genKindOf(challenge.discipline)
  if (!kind) return challenge
  const h = challenge.map.length
  const w = challenge.map[0]?.length ?? 0
  const map = generateMap(kind, w, h, whoSeed(challenge.seed, who), challenge.params ?? {})
  return { ...challenge, map }
}

/**
 * Сколько из `RANDOM_SAMPLES` случайных карт мозг проходит до финиша.
 * Организатор видит это перед публикацией: эталон, доезжающий по образцу,
 * но не по случайным картам, — это неделя, в которой доехать нельзя.
 */
export function randomFinishes(challenge: Challenge, brain: Brain): { finished: number; total: number } {
  let finished = 0
  for (let i = 0; i < RANDOM_SAMPLES; i++) {
    const c = challengeFor(challenge, sampleWho(i))
    const trace = simulate(c, [brain])
    if ((trace.outcome.measures[0]?.finished ?? 0) === 1) finished++
  }
  return { finished, total: RANDOM_SAMPLES }
}
