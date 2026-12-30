import type { Challenge } from './core/types.ts'
import { line, maze, mission, race } from './disciplines/index.ts'
import { TRACKS } from './maps.ts'
import { CORE_VERSION } from './version.ts'

/**
 * Задания песочницы: трассы гонки, лабиринт, линия, миссия и случайные — у
 * всех полный набор блоков дисциплины. Веса одни на всех внутри игры, чтобы
 * очки с разных трасс сравнивались между собой. Штраф за правило заставляет
 * думать, а не лепить всё подряд. Случайные трассы — тренажёр гибкого
 * мозга: карта у ребёнка своя, и кнопка «другая карта» даёт следующую.
 */
const SCORING = { finished: 100, stars: 10, crashes: -20, ticks: -1, rules: -3 } as const
/** В лабиринте звёзд нет, а время важнее правил: удар о стену — минус. */
const MAZE_SCORING = { finished: 100, bumps: -5, ticks: -1, rules: -2 } as const
/** На линии главное — не съезжать: съезд дороже десяти секунд. */
const LINE_SCORING = { finished: 100, off: -15, ticks: -1, rules: -2 } as const
/** Миссия: очки за каждое задание, доделал всё и вернулся — премия. */
const MISSION_SCORING = { finished: 50, parked: 30, delivered: 50, crashes: -20, ticks: -1 } as const

export const SANDBOX_CHALLENGES: readonly Challenge[] = [
  {
    id: 'sprint',
    title: 'Прямая',
    discipline: 'race',
    map: TRACKS.sprint,
    blocks: race.blocks,
    limits: { maxRules: 3 },
    scoring: SCORING,
    seed: 4242,
    core: CORE_VERSION,
  },
  {
    id: 'forest',
    title: 'Гонка сквозь лес',
    discipline: 'race',
    map: TRACKS.forest,
    blocks: race.blocks,
    limits: { maxRules: 6 },
    scoring: SCORING,
    seed: 1717,
    core: CORE_VERSION,
  },
  {
    id: 'stars',
    title: 'Звёздная тропа',
    discipline: 'race',
    map: TRACKS.stars,
    blocks: race.blocks,
    limits: { maxRules: 6 },
    scoring: SCORING,
    seed: 777,
    core: CORE_VERSION,
  },
  {
    // Те же звёзды, что на тропе, но берутся рукой: в наборе есть «взять».
    id: 'pick',
    title: 'Звёздный склад',
    discipline: 'race',
    map: TRACKS.stars,
    blocks: [...race.blocks, 'take'],
    limits: { maxRules: 8 },
    scoring: SCORING,
    seed: 2323,
    core: CORE_VERSION,
  },
  {
    id: 'maze',
    title: 'Лабиринт',
    discipline: 'maze',
    map: TRACKS.maze,
    blocks: maze.blocks,
    limits: { maxRules: 6 },
    scoring: MAZE_SCORING,
    seed: 909,
    core: CORE_VERSION,
  },
  {
    id: 'maze-random',
    title: 'Случайный лабиринт',
    discipline: 'maze',
    map: TRACKS.maze,
    blocks: maze.blocks,
    limits: { maxRules: 6 },
    scoring: MAZE_SCORING,
    seed: 3131,
    core: CORE_VERSION,
    mapMode: 'random',
  },
  {
    id: 'race-random',
    title: 'Случайная гонка',
    discipline: 'race',
    map: TRACKS.forest,
    blocks: race.blocks,
    limits: { maxRules: 6 },
    scoring: SCORING,
    seed: 5151,
    core: CORE_VERSION,
    mapMode: 'random',
  },
  {
    id: 'line',
    title: 'Линия',
    discipline: 'line',
    map: TRACKS.line,
    blocks: line.blocks,
    limits: { maxRules: 6 },
    scoring: LINE_SCORING,
    seed: 6161,
    core: CORE_VERSION,
  },
  {
    // Ломаная у каждого своя: мозг, заучивший повороты, здесь проиграет.
    id: 'line-random',
    title: 'Случайная линия',
    discipline: 'line',
    map: TRACKS.line,
    blocks: line.blocks,
    limits: { maxRules: 6 },
    scoring: LINE_SCORING,
    seed: 7171,
    core: CORE_VERSION,
    mapMode: 'random',
  },
  {
    // Та же случайная линия, но со столбиками на ней и разрывами.
    id: 'line-hard',
    title: 'Линия с преградами',
    discipline: 'line',
    map: TRACKS.line,
    blocks: line.blocks,
    limits: { maxRules: 8 },
    scoring: LINE_SCORING,
    seed: 7272,
    core: CORE_VERSION,
    mapMode: 'random',
    params: { obstacles: 2, gaps: 1 },
  },
  {
    id: 'mission',
    title: 'Миссия',
    discipline: 'mission',
    map: TRACKS.mission,
    blocks: mission.blocks,
    limits: { maxRules: 8 },
    scoring: MISSION_SCORING,
    seed: 8181,
    core: CORE_VERSION,
    params: { park: 2 },
  },
]

export function challengeById(id: string): Challenge | null {
  return SANDBOX_CHALLENGES.find((c) => c.id === id) ?? null
}
