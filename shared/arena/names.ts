/**
 * Имя робота — из двух закрытых списков. Свободного текста в арене нет
 * нигде, поэтому модерировать нечего; правила базы проверяют имя по этим же
 * спискам (регулярное выражение в `firestore.rules` собрано отсюда руками —
 * поменял список, поменяй и его, тест `league.test.ts` напомнит).
 *
 * Прилагательные — мужского рода, чтобы сочетались с любым зверем.
 */
export const NAME_FIRST: readonly string[] = [
  'Быстрый', 'Хитрый', 'Смелый', 'Весёлый', 'Могучий',
  'Ловкий', 'Шустрый', 'Храбрый', 'Зоркий', 'Умный',
]

export const NAME_SECOND: readonly string[] = [
  'Барс', 'Ёж', 'Тигр', 'Волк', 'Лис',
  'Кот', 'Заяц', 'Медведь', 'Орёл', 'Дракон',
]

export function isRobotName(s: unknown): s is string {
  if (typeof s !== 'string') return false
  const parts = s.split(' ')
  return parts.length === 2 && NAME_FIRST.includes(parts[0] as string) && NAME_SECOND.includes(parts[1] as string)
}

/** То же условие в виде регулярного выражения — для правил базы и тестов. */
export const NAME_PATTERN = `^(${NAME_FIRST.join('|')}) (${NAME_SECOND.join('|')})$`
