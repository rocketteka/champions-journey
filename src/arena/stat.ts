import { disciplineById, race, type Challenge, type Measures, type Stat } from '../../shared/arena/index'
import { Icon } from '../ui/icons'
import { blockIcon } from './block-icons'

/**
 * Главная мера недели на экране: у гонки — звёзды, у лабиринта — удары, у
 * линии — съезды, у миссии — задания. Что мерить, знает дисциплина
 * (`Discipline.stat`); здесь только картинка, цифры и фраза для голоса —
 * одни на табло арены, разбор, лобби, повтор и эфир.
 */

const ZERO: Measures = { finished: 0, ticks: 0, stars: 0, crashes: 0, bumps: 0, rules: 0, dist: 0, off: 0, parked: 0, delivered: 0 }

export function statOf(c: Pick<Challenge, 'discipline' | 'map'>, m: Measures | null): Stat {
  return (disciplineById(c.discipline) ?? race).stat(m ?? ZERO, c.map)
}

export function statIcon(kind: Stat['kind']): string {
  switch (kind) {
    case 'stars':
      return Icon.star
    case 'off':
      return blockIcon('line', 'under')
    case 'bumps':
      return blockIcon('wall', 'ahead')
    case 'tasks':
      return Icon.check
  }
}

/** «2/4» или «3»: с потолком — дробью, без — числом. */
export function statValue(s: Stat): string {
  return s.total === null ? String(s.value) : `${s.value}/${s.total}`
}

/** Фраза для голоса: «Звёзд 2 из 4», «Съездов с линии нет», «Заданий 1 из 2». */
export function statSpeech(s: Stat): string {
  switch (s.kind) {
    case 'stars':
      return `Звёзд ${s.value} из ${s.total ?? 0}`
    case 'off':
      return s.value === 0 ? 'С линии не съезжал' : `Съездов с линии ${s.value}`
    case 'bumps':
      return s.value === 0 ? 'Ни одного удара о стену' : `Ударов о стену ${s.value}`
    case 'tasks':
      return `Заданий ${s.value} из ${s.total ?? 0}`
  }
}
