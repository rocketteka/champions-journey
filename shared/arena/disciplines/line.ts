import type { ArenaEvent, World } from '../core/types.ts'
import { BLOCK_LIST } from '../blocks/index.ts'
import { cellAt, lineLike } from '../core/grid.ts'
import { senseRace } from '../core/sense.ts'
import { allFinished, reachFinish, type Discipline } from './discipline.ts'

/**
 * Линия: проехать по чёрной линии от старта до финиша.
 *
 * Первая задача настоящей робототехники — робот по линии. Здесь ребёнок
 * знакомится с датчиком цвета: он видит линию на одну клетку впереди, слева
 * и справа, и из трёх правил («линия впереди — вперёд», «линия слева —
 * налево», «линия справа — направо») собирает то, что в гонке было готовым
 * блоком «ехать по линии». Готового блока в этой игре нет нарочно.
 *
 * Организатор усложняет неделю картой: сначала прямая, потом случайная
 * ломаная (`gen.ts`), потом столбики на линии (объезжать) и разрывы
 * (проехать прямо). Мерится, кроме времени, сколько раз робот съехал с
 * линии: съезд — это шаг с линии на пустую клетку. Разрыв линии — пустая
 * клетка между двумя клетками линии по прямой — не съезд: его надо проехать.
 */

/** Разрыв: пустая клетка, у которой линия и слева и справа (или сверху и снизу). */
export function gapAt(world: World, idx: number): boolean {
  if (world.cells[idx] !== '.') return false
  const x = idx % world.w
  const y = (idx - x) / world.w
  const line = (xx: number, yy: number): boolean => lineLike(cellAt(world, xx, yy))
  return (line(x - 1, y) && line(x + 1, y)) || (line(x, y - 1) && line(x, y + 1))
}

function onTrack(world: World, idx: number): boolean {
  const c = world.cells[idx]
  return c !== undefined && (lineLike(c) || gapAt(world, idx))
}

/** Шаг с линии на пустую клетку — съезд. Считается по одному на съезд, а не на каждый шаг вне линии. */
function countOff(world: World, events: ArenaEvent[]): void {
  for (let i = 0; i < world.robots.length; i++) {
    const robot = world.robots[i]
    if (!robot || robot.finishedAt !== null || robot.from < 0) continue
    const at = robot.y * world.w + robot.x
    if (onTrack(world, robot.from) && !onTrack(world, at)) {
      robot.off++
      events.push({ tick: world.tick, robot: i, kind: 'off' })
    }
  }
}

export const line: Discipline = {
  id: 'line',
  title: 'Линия',
  goal: 'проехать по чёрной линии от старта до финиша и не съезжать с неё',
  blocks: BLOCK_LIST.filter((b) => b.worksIn.includes('line')).map((b) => b.id),
  measures: ['finished', 'ticks', 'off', 'stars', 'crashes', 'bumps', 'rules', 'dist'],
  random: true,
  sense: senseRace,
  tick(world, events) {
    countOff(world, events)
    reachFinish(world, events)
  },
  finished: allFinished,
  mapProblems(p) {
    const out: string[] = []
    if (!p.finish) out.push('На карте нет финиша')
    if (!p.cells.includes('-')) out.push('На карте нет линии — нарисуйте её кистью «Линия»')
    return out
  },
  stat: (m) => ({ kind: 'off', value: m.off, total: null, label: 'съездов' }),
}
