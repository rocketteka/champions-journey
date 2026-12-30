import type { ArenaEvent, RobotState, World } from '../core/types.ts'
import { BLOCK_LIST } from '../blocks/index.ts'
import { countCells } from '../core/grid.ts'
import { senseRace } from '../core/sense.ts'
import { allFinished, type Discipline } from './discipline.ts'

/**
 * Миссия: поле как на WRO. Проехать по дороге, постоять на парковке,
 * схватить красный кубик, положить его на синюю площадку и вернуться домой.
 *
 * Задания — клетки карты: `P` парковка, `R` кубик, `B` синяя площадка. Дом
 * — финиш `F`, а без него старт `S`: «вернуться туда, откуда выехал».
 * Миссия закончена, когда все задания сделаны и робот дома; недоделанная
 * миссия кончается, как любой заезд, — застреванием или временем, и очки за
 * сделанное всё равно засчитываются (`parked`, `delivered`).
 *
 * Парковка — стоять `params.park` секунд подряд, не двигаясь. Стоянка ради
 * задания — не застревание: пока робот стоит на парковке, ядро видит
 * `hold` и заезд не обрывает. Датчик «на парковке» гаснет, когда парковка
 * отстояна, — так правило «на парковке — стоп» само отпускает робота.
 */

/** Все задания сделаны: парковка отстояна (если она есть), кубики лежат на синих площадках. */
export function tasksDone(world: World, robot: RobotState): boolean {
  if (world.hasPark && !robot.parked) return false
  if (robot.carrying >= 0) return false
  for (let k = 0; k < robot.objects.length; k++) {
    const idx = robot.objects[k] as number
    if (idx < 0 || world.cells[idx] !== 'B') return false
  }
  return true
}

function park(world: World, events: ArenaEvent[]): void {
  for (let i = 0; i < world.robots.length; i++) {
    const robot = world.robots[i]
    if (!robot || robot.finishedAt !== null) continue
    const idx = robot.y * world.w + robot.x
    if (world.cells[idx] === 'P' && !robot.parked) {
      const still = robot.movedTick !== world.tick
      robot.parkedFor = still ? robot.parkedFor + 1 : 0
      if (robot.parkedFor >= world.parkTicks) {
        robot.parked = true
        robot.parkedFor = 0
        robot.hold = 0
        events.push({ tick: world.tick, robot: i, kind: 'park' })
      } else {
        robot.hold = robot.parkedFor > 0 ? 1 : 0
      }
    } else {
      robot.parkedFor = 0
      robot.hold = 0
    }
    // Домой — только выехав и всё сделав: на старте в первый тик миссия не окончена.
    if (idx === world.home && robot.dist > 0 && tasksDone(world, robot)) {
      robot.finishedAt = world.tick
      events.push({ tick: world.tick, robot: i, kind: 'finish' })
    }
  }
}

export const mission: Discipline = {
  id: 'mission',
  title: 'Миссия',
  goal: 'как на WRO: постоять на парковке, схватить кубик, положить его на синюю площадку и вернуться домой',
  blocks: BLOCK_LIST.filter((b) => b.worksIn.includes('mission')).map((b) => b.id),
  measures: ['finished', 'ticks', 'parked', 'delivered', 'stars', 'crashes', 'bumps', 'rules', 'dist'],
  random: false,
  sense: senseRace,
  tick: park,
  finished: allFinished,
  mapProblems(p) {
    const out: string[] = []
    const cubes = p.cells.filter((c) => c === 'R').length
    const blues = p.cells.filter((c) => c === 'B').length
    const parks = p.cells.filter((c) => c === 'P').length
    if (cubes > 0 && blues === 0) out.push('Есть кубик, но нет синей площадки, куда его везти')
    if (blues > 0 && cubes === 0) out.push('Есть синяя площадка, но нет кубика')
    if (cubes === 0 && parks === 0) out.push('В миссии нет заданий: поставьте парковку или кубик с синей площадкой')
    return out
  },
  stat(m, map) {
    const total = (countCells(map, 'P') > 0 ? 1 : 0) + countCells(map, 'R')
    return { kind: 'tasks', value: m.parked + m.delivered, total, label: 'задания' }
  },
}
