/**
 * Часы лобби: «осталось 2 д 3 ч», «отправлено 40 с назад», «третье место».
 *
 * Всё время в лиге — это разница двух миллисекундных меток, и разница эта
 * ребёнку нужна не точной, а понятной: «2 д 3 ч» вместо «51 ч 14 мин».
 * Поэтому здесь везде обрезание до двух крупнейших единиц и ни одной дроби.
 *
 * Русские окончания считаются руками (`plural`): «1 очко», «2 очка»,
 * «5 очков». Интерфейс, который говорит «5 очко», ребёнок читает медленнее —
 * он спотыкается ровно там, где мы сэкономили.
 */

/** Форма слова по числу: «1 попытка», «2 попытки», «5 попыток». */
export function plural(n: number, one: string, few: string, many: string): string {
  const hundred = Math.abs(n) % 100
  const ten = hundred % 10
  if (hundred > 10 && hundred < 20) return many
  if (ten > 1 && ten < 5) return few
  if (ten === 1) return one
  return many
}

export const points = (n: number): string => `${n} ${plural(n, 'очко', 'очка', 'очков')}`

/**
 * Сколько осталось. Две крупнейшие единицы и не больше: минуты рядом с днями
 * не читаются, а секунды в обратном отсчёте недели дёргаются впустую.
 */
export function left(ms: number): string {
  if (ms <= 0) return 'меньше минуты'
  const min = Math.floor(ms / 60_000)
  const days = Math.floor(min / 1440)
  const hours = Math.floor((min % 1440) / 60)
  const mins = min % 60
  if (days > 0) return `${days} д ${hours} ч`
  if (hours > 0) return `${hours} ч ${mins} мин`
  if (mins > 0) return `${mins} ${plural(mins, 'минута', 'минуты', 'минут')}`
  return 'меньше минуты'
}

/** Сколько прошло. Секунды тут нужны: ими меряется ожидание судьи. */
export function ago(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000))
  if (sec < 60) return `${sec} с назад`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} ${plural(min, 'минуту', 'минуты', 'минут')} назад`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `${hours} ${plural(hours, 'час', 'часа', 'часов')} назад`
  const days = Math.floor(hours / 24)
  return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`
}

const PLACE_WORDS: readonly string[] = [
  'первое', 'второе', 'третье', 'четвёртое', 'пятое',
  'шестое', 'седьмое', 'восьмое', 'девятое', 'десятое',
]

/** Место словами — для голоса Бипа. Ниже десятого он говорит числом. */
export const placeWord = (n: number): string => PLACE_WORDS[n - 1] ?? `${n}-е`

/** Место цифрой — для таблицы, где важнее короткое. */
export const placeShort = (n: number): string => `${n}-е`
