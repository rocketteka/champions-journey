import { TICKS_PER_SECOND } from '../../shared/arena/index'

/**
 * Время заезда словами и цифрами.
 *
 * Ядро считает тиками, десять в секунду, и никаких дробных чисел у него нет.
 * Секунды с одним знаком после запятой появляются только здесь, на выходе к
 * ребёнку: «12,4 с» — запятая, потому что по-русски.
 */

export function seconds(ticks: number): string {
  const whole = Math.floor(ticks / TICKS_PER_SECOND)
  const tenth = ticks % TICKS_PER_SECOND
  return `${whole},${tenth} с`
}

/** «на 12-й секунде»: для рассказа о решающем моменте. */
export function atSecond(tick: number): string {
  const s = Math.max(1, Math.round(tick / TICKS_PER_SECOND))
  return `на ${s}-й секунде`
}
