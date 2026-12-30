import type { DisciplineId, Frame, MapData, Measures } from '../core/types.ts'
import { parseMap } from '../core/grid.ts'
import { maze, race } from './race.ts'
import { line } from './line.ts'
import { mission } from './mission.ts'
import type { Discipline, Stat } from './discipline.ts'

export type { Discipline, Stat, StatKind } from './discipline.ts'
export { maze, race } from './race.ts'
export { line } from './line.ts'
export { mission } from './mission.ts'

/**
 * Реестр дисциплин. Новая дописывается сюда руками, как блок в `blocks/index.ts`.
 * Те, что в `DisciplineId` есть, а здесь нет, — заявка на будущее: задание с
 * такой дисциплиной ядро честно откажется считать.
 */
export const DISCIPLINES: Readonly<Partial<Record<DisciplineId, Discipline>>> = { race, maze, line, mission }

export const DISCIPLINE_LIST: readonly Discipline[] = [race, maze, line, mission]

export function disciplineById(id: string): Discipline | null {
  return (DISCIPLINES as Record<string, Discipline | undefined>)[id] ?? null
}

/** Всё, что не так с картой для этой игры: и форма (два старта, чужая буква), и смысл (нет линии). */
export function mapProblemsFor(id: string, map: MapData): string[] {
  const d = disciplineById(id)
  if (!d) return [`Дисциплина «${id}» неизвестна`]
  try {
    return d.mapProblems(parseMap(map))
  } catch (e) {
    return [e instanceof Error ? e.message : String(e)]
  }
}

/** Главная мера по кадру заезда — для табло, которое считает по ходу показа. */
export function statOfFrame(d: Discipline, frame: Frame, robot: number, map: MapData): Stat {
  const r = frame.robots[robot]
  const w = map[0]?.length ?? 0
  let delivered = 0
  for (const idx of frame.objects[robot] ?? []) {
    if (idx < 0 || w === 0) continue
    const x = idx % w
    const y = (idx - x) / w
    if (map[y]?.charAt(x) === 'B') delivered++
  }
  const m: Measures = {
    finished: r?.finished ? 1 : 0,
    ticks: frame.tick,
    stars: r?.stars ?? 0,
    crashes: 0,
    bumps: r?.bumps ?? 0,
    rules: 0,
    dist: 0,
    off: r?.off ?? 0,
    parked: r?.parked ? 1 : 0,
    delivered,
  }
  return d.stat(m, map)
}
