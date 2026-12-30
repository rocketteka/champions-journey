import type { RobotState, Seen, Sense, World } from './types.ts'
import { DX, DY, cellAt, lineLike, turnLeft, turnRight } from './grid.ts'

/**
 * Ощущения робота. Считаются ядром один раз в тик, блоки-условия только
 * читают готовое: так два условия не могут по-разному понимать «впереди».
 *
 * Датчик один: «[где] [что]». Где — клетка впереди, слева, справа или под
 * роботом; что — стена, шипы, звезда, линия, кубик, парковка, синяя
 * площадка, финиш. Ядро заполняет четыре клетки одной функцией, поэтому
 * «слева звезда» устроено ровно так же, как «впереди стена», и новая вещь
 * на карте — это одно поле в `Seen`, а не четыре новых блока.
 *
 * Одна функция на все игры: датчик линии в гонке просто молчит, а кубик в
 * лабиринте никогда не срабатывает. Дисциплина решает не что робот
 * чувствует, а какие блоки ребёнку выданы.
 *
 * Датчики заданий (парковка, кубик, синяя площадка) говорят «да», пока
 * задание не сделано: «парковка» гаснет, когда парковка отстояна, «синяя
 * площадка» горит только с кубиком в руке. Иначе правило «подо мной синяя
 * площадка — положить» держало бы робота на площадке до конца заезда.
 *
 * Линия под роботом — только сама линия `-`: старт, финиш и станции — не
 * линия под колёсами, хотя по сторонам датчик видит их как продолжение
 * дороги (иначе дорога обрывалась бы перед каждой станцией).
 *
 * Свой след датчик линии сбоку не видит. На повороте робот стоит на
 * угловой клетке, и клетка, с которой он только что приехал, оказывается
 * у него слева или справа: «справа линия — направо» разворачивало его
 * назад, «слева линия — налево» — обратно, и робот крутился на углу до
 * конца заезда, ничем себя не выдавая. Поэтому клетка-след (`robot.trail`)
 * для боковых датчиков пуста. Впереди след не проверяется: развернуться и
 * поехать назад по линии — законный манёвр, и датчик должен это видеть.
 */

/**
 * Лежит ли в клетке кубик этого робота, который ещё не доставлен. Кубик на
 * синей площадке для датчиков невидим: иначе «подо мной кубик — взять»
 * хватало бы только что положенный кубик снова и снова.
 */
export function cubeAt(world: World, robot: RobotState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return false
  const idx = y * world.w + x
  if (world.cells[idx] === 'B') return false
  for (let k = 0; k < robot.objects.length; k++) if (robot.objects[k] === idx) return true
  return false
}

type Spot = 'under' | 'ahead' | 'side'

function seen(world: World, robot: RobotState, x: number, y: number, spot: Spot): Seen {
  const c = cellAt(world, x, y)
  const inside = x >= 0 && y >= 0 && x < world.w && y < world.h
  const free = robot.carrying < 0
  const trail = spot === 'side' && inside && y * world.w + x === robot.trail
  return {
    wall: c === '#',
    spike: c === '^',
    star: inside && c === '*' && robot.taken[y * world.w + x] === 0,
    line: spot === 'under' ? c === '-' : lineLike(c) && !trail,
    cube: free && cubeAt(world, robot, x, y),
    park: c === 'P' && !robot.parked,
    blue: c === 'B' && !free,
    finish: c === 'F',
  }
}

export function senseRace(world: World, robot: RobotState): Sense {
  const at = (dir: number, spot: Spot): Seen =>
    seen(world, robot, robot.x + (DX[dir] as number), robot.y + (DY[dir] as number), spot)
  return {
    ahead: at(robot.dir, 'ahead'),
    left: at(turnLeft(robot.dir), 'side'),
    right: at(turnRight(robot.dir), 'side'),
    under: seen(world, robot, robot.x, robot.y, 'under'),
    carrying: robot.carrying >= 0,
  }
}
