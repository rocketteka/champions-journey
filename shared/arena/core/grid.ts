import type { Cell, Dir, MapData, World } from './types.ts'

/**
 * Сетка: разбор карты из строк и геометрия направлений.
 *
 * Карта живёт строками, чтобы её можно было править глазами в коде и в базе.
 * Здесь она один раз превращается в плоский массив клеток; дальше все ходят
 * по индексу `y * w + x`, и ни одна функция ядра строки больше не читает.
 */

export interface Parsed {
  w: number
  h: number
  cells: Cell[]
  start: { x: number; y: number; dir: Dir }
  finish: { x: number; y: number } | null
}

/** Смещения по направлению: север, восток, юг, запад. Север — вверх (`y` меньше). */
export const DX: readonly number[] = [0, 1, 0, -1]
export const DY: readonly number[] = [-1, 0, 1, 0]

const KNOWN = '#.SF*^-PRB'

/**
 * Клетки, которые датчик линии видит как линию: сама линия, старт и финиш
 * (линия начинается и кончается на них) и станции миссии — дорога проходит
 * сквозь парковку, кубик и синюю площадку, а не обрывается перед ними.
 */
const LINE_LIKE = '-SFPRB'

export function lineLike(c: Cell): boolean {
  return LINE_LIKE.includes(c)
}

/**
 * Куда смотрит робот на старте. На карте у старта направления нет, поэтому
 * берём восток — карты читаются слева направо, и старт почти всегда слева.
 * Если восток закрыт, первое открытое из юга, севера, запада.
 */
const START_DIRS: readonly Dir[] = [1, 2, 0, 3]

export function parseMap(map: MapData): Parsed {
  const h = map.length
  const w = h > 0 ? (map[0] as string).length : 0
  if (h === 0 || w === 0) throw new Error('Карта пустая')
  const cells: Cell[] = []
  let start: { x: number; y: number } | null = null
  let finish: { x: number; y: number } | null = null
  for (let y = 0; y < h; y++) {
    const row = map[y] as string
    if (row.length !== w) throw new Error(`Строка ${y} карты длиннее или короче остальных`)
    for (let x = 0; x < w; x++) {
      const ch = row[x] as string
      if (!KNOWN.includes(ch)) throw new Error(`Неизвестная клетка «${ch}» в строке ${y}`)
      const cell = ch as Cell
      cells.push(cell)
      if (cell === 'S') {
        if (start) throw new Error('На карте два старта')
        start = { x, y }
      }
      if (cell === 'F' && !finish) finish = { x, y }
    }
  }
  if (!start) throw new Error('На карте нет старта')
  let dir: Dir = 1
  for (const d of START_DIRS) {
    const nx = start.x + (DX[d] as number)
    const ny = start.y + (DY[d] as number)
    if (cellIn(cells, w, h, nx, ny) !== '#') {
      dir = d
      break
    }
  }
  return { w, h, cells, start: { x: start.x, y: start.y, dir }, finish }
}

function cellIn(cells: readonly Cell[], w: number, h: number, x: number, y: number): Cell {
  if (x < 0 || y < 0 || x >= w || y >= h) return '#'
  return cells[y * w + x] as Cell
}

/** Клетка мира; за краем карты всегда стена, чтобы блокам не думать о границах. */
export function cellAt(world: World, x: number, y: number): Cell {
  return cellIn(world.cells, world.w, world.h, x, y)
}

/** Сколько клеток такого вида на карте: звёзд, кубиков, парковок. */
export function countCells(map: MapData, cell: Cell): number {
  let n = 0
  for (const row of map) for (const ch of row) if (ch === cell) n++
  return n
}

export function turnLeft(d: Dir): Dir {
  return ((d + 3) % 4) as Dir
}

export function turnRight(d: Dir): Dir {
  return ((d + 1) % 4) as Dir
}

/**
 * Клеток до ближайшей клетки-цели в обход стен (шипы проходимы); −1 — не
 * дойти. Для «насколько робот продвинулся»: разбор и проверка правок
 * сравнивают заезды по близости к финишу раньше, чем по числу ударов, —
 * иначе робот, крутящийся на старте, выглядел бы лучше робота, который
 * доехал до стены.
 */
export function stepsTo(map: MapData, from: { x: number; y: number }, isTarget: (c: Cell) => boolean): number {
  const h = map.length
  const w = map[0]?.length ?? 0
  if (w === 0 || h === 0) return -1
  const dist = new Int32Array(w * h).fill(-1)
  const queue: number[] = [from.y * w + from.x]
  dist[from.y * w + from.x] = 0
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head] as number
    const cx = cur % w
    const cy = (cur - cx) / w
    const d = dist[cur] as number
    if (d > 0 && isTarget((map[cy]?.charAt(cx) ?? '#') as Cell)) return d
    for (let k = 0; k < 4; k++) {
      const nx = cx + (DX[k] as number)
      const ny = cy + (DY[k] as number)
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const ni = ny * w + nx
      if (dist[ni] !== -1 || map[ny]?.charAt(nx) === '#') continue
      dist[ni] = d + 1
      queue.push(ni)
    }
  }
  return -1
}

/** Дом заезда: финиш, а в миссии без финиша — старт. Сколько до него от клетки; 0 — робот дома. */
export function stepsHome(map: MapData, discipline: string, from: { x: number; y: number }): number {
  const hasFinish = countCells(map, 'F') > 0
  const isHome = (c: Cell): boolean => (c === 'F' ? true : discipline === 'mission' && !hasFinish && c === 'S')
  const here = (map[from.y]?.charAt(from.x) ?? '#') as Cell
  if (isHome(here)) return 0
  return stepsTo(map, from, isHome)
}
