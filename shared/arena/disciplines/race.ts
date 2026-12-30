import { BLOCK_LIST } from '../blocks/index.ts'
import { countCells } from '../core/grid.ts'
import { senseRace } from '../core/sense.ts'
import { allFinished, needFinish, reachFinish, type Discipline } from './discipline.ts'

export type { Discipline } from './discipline.ts'

/** Гонка: доехать до `F`, по дороге собрать звёзды и не влететь в шипы. */
export const race: Discipline = {
  id: 'race',
  title: 'Гонка',
  goal: 'доехать до финиша, по пути собрать звёзды и не влететь в шипы',
  // «Взять» — не по умолчанию: с ним звёзды перестают браться сами,
  // и это выбор организатора на неделю, а не свойство гонки.
  blocks: BLOCK_LIST.filter((b) => b.worksIn.includes('race') && b.id !== 'take').map((b) => b.id),
  measures: ['finished', 'ticks', 'stars', 'crashes', 'bumps', 'rules', 'dist'],
  random: true,
  sense: senseRace,
  tick: reachFinish,
  finished: allFinished,
  mapProblems: needFinish,
  stat: (m, map) => ({ kind: 'stars', value: m.stars, total: countCells(map, '*'), label: 'звёзды' }),
}

/**
 * Лабиринт: та же механика, другой смысл — не быстрее, а вообще дойти.
 * Звёзд нет, поэтому и блоков про звёзды нет; побеждает мозг, а не шасси:
 * «стена впереди — повернуть направо» проходит любой лабиринт.
 */
export const maze: Discipline = {
  id: 'maze',
  title: 'Лабиринт',
  goal: 'найти выход из лабиринта — звёзд нет, важно вообще дойти',
  blocks: BLOCK_LIST.filter((b) => b.worksIn.includes('maze')).map((b) => b.id),
  measures: ['finished', 'ticks', 'bumps', 'rules', 'dist'],
  random: true,
  sense: senseRace,
  tick: reachFinish,
  finished: allFinished,
  mapProblems: needFinish,
  stat: (m) => ({ kind: 'bumps', value: m.bumps, total: null, label: 'ударов' }),
}
