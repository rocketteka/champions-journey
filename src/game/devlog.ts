/**
 * Лог для того, кто чинит.
 *
 * Ребёнку про неудачу говорится одна тёплая фраза, и это правильно: «400:
 * Your credit balance is too low» семилетке показывать нельзя. Но у той же
 * фразы есть вторая сторона — разработчик, который сидит рядом и по «Не
 * получилось сделать игру» не может понять ничего: кончились ли деньги,
 * отвалилась ли сеть, или модель вернула ответ без файлов.
 *
 * Настоящая причина едет с сервера полем `grown` и здесь же складывается с
 * тем, что известно только странице (какая просьба, какой заход, что показали
 * ребёнку). В сборке для продакшена всё это вырезается: `import.meta.env.DEV`
 * — константа времени сборки, и Rollup выбрасывает и вызов, и сам текст.
 */
const on = import.meta.env.DEV

/** Одна строка в консоль, свёрнутой группой: подробности — по стрелке. */
export function devFail(where: string, kid: string, more: Record<string, unknown> = {}): void {
  group('✖', '#ef4444', where, kid, more)
}

/** То же для событий, которые ребёнку не показываются вовсе (починка молча). */
export function devNote(where: string, what: string, more: Record<string, unknown> = {}): void {
  group('●', '#f59e0b', where, what, more)
}

/**
 * Свёрнутая группа: заголовок читается на бегу, подробности раскрываются по
 * стрелке. Развёрнутая группа на каждую неудачу забивает консоль так, что
 * следующую поломку в ней уже не найти.
 */
function group(mark: string, color: string, where: string, head: string, more: Record<string, unknown>): void {
  if (!on) return
  console.groupCollapsed(`%c${mark} игра: ${where}%c — ${head}`, `color:${color};font-weight:700`, 'color:inherit')
  for (const [key, value] of Object.entries(more)) {
    if (value === null || value === undefined || value === '') continue
    console.log(`${key}:`, value)
  }
  console.groupEnd()
}
