import type { ArenaEvent, BlockId, DisciplineId, MapData, MeasureId, Measures, RobotState, Sense, World } from '../core/types.ts'
import type { Parsed } from '../core/grid.ts'
import { cellAt } from '../core/grid.ts'

/**
 * Дисциплина: что робот чувствует, что считается финишем и что она умеет
 * мерить. Физика клеток (шаги, стены, шипы, звёзды, кубики) общая и лежит в
 * ядре; дисциплина отдаёт ощущения раз в тик, смотрит на мир после
 * `resolve` и решает, кто закончил.
 *
 * Новая игра — это новый файл рядом с этим, строка в `index.ts` и задание в
 * базе. Ядро, редактор, показ, судья и лобби про неё не узнают: они читают
 * реестр. Единственное, что дисциплина не умеет сама, — новые клетки и новые
 * тела: это правка ядра (так появились кубики миссии).
 */
export interface Discipline {
  readonly id: DisciplineId
  /** Как называется для ребёнка и организатора. */
  readonly title: string
  /** Одной строкой, что в этой игре надо сделать: для организатора и для Бипа. */
  readonly goal: string
  readonly blocks: readonly BlockId[]
  readonly measures: readonly MeasureId[]
  /** Умеет ли генератор строить случайные карты этой игры (`gen.ts`). */
  readonly random: boolean
  /** Ощущения робота на этом тике; блоки-условия только читают их. */
  sense(world: World, robot: RobotState): Sense
  tick(world: World, events: ArenaEvent[]): void
  finished(world: World): boolean
  /** Чего не хватает карте для этой игры: нет финиша, нет линии, нет заданий. Пусто — годится. */
  mapProblems(p: Parsed): string[]
  /** Главная мера недели — рядом со временем и очками на табло и в таблице. */
  stat(m: Measures, map: MapData): Stat
}

export type StatKind = 'stars' | 'bumps' | 'off' | 'tasks'

export interface Stat {
  readonly kind: StatKind
  readonly value: number
  /** Сколько всего: звёзд на карте, заданий в миссии. `null` — счётчик без потолка. */
  readonly total: number | null
  readonly label: string
}

/** Доехал до `F` — заезд этого робота окончен. */
export function reachFinish(world: World, events: ArenaEvent[]): void {
  for (let i = 0; i < world.robots.length; i++) {
    const robot = world.robots[i]
    if (!robot || robot.finishedAt !== null) continue
    if (cellAt(world, robot.x, robot.y) === 'F') {
      robot.finishedAt = world.tick
      events.push({ tick: world.tick, robot: i, kind: 'finish' })
    }
  }
}

export const allFinished = (world: World): boolean => world.robots.every((r) => r.finishedAt !== null)

export const needFinish = (p: Parsed): string[] => (p.finish ? [] : ['На карте нет финиша'])
