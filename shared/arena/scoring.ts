import type { MeasureId, Measures, Scoring } from './core/types.ts'

/**
 * Очки: сумма «мера × вес». Веса задаёт задание, поэтому одна дисциплина
 * превращается в разные недели: где-то дороги звёзды, где-то каждый тик.
 * Всё целое: веса целые, меры целые, округлять нечего.
 */

/** Порядок фиксирован, чтобы разбор показывал строки одинаково: сначала за что хвалят, потом за что снимают. */
const ORDER: readonly MeasureId[] = ['finished', 'stars', 'parked', 'delivered', 'crashes', 'bumps', 'off', 'ticks', 'dist', 'rules']

export function score(measures: Measures, scoring: Scoring): number {
  let total = 0
  for (const id of ORDER) {
    const weight = scoring[id]
    if (weight === undefined || weight === 0) continue
    total += measures[id] * weight
  }
  // Ниже нуля не бывает: неудачная попытка стоит ноль, а не «минус триста».
  // Ребёнок, увидевший отрицательное число, читает его как «я хуже, чем
  // ничего», и это единственное, чего разбор не должен ему говорить.
  return total < 0 ? 0 : total
}

export function scoreBreakdown(
  measures: Measures,
  scoring: Scoring,
): { id: MeasureId; value: number; weight: number; points: number }[] {
  const rows: { id: MeasureId; value: number; weight: number; points: number }[] = []
  for (const id of ORDER) {
    const weight = scoring[id]
    if (weight === undefined || weight === 0) continue
    rows.push({ id, value: measures[id], weight, points: measures[id] * weight })
  }
  return rows
}
