import { LESSONS, type Lesson } from './lessons'

/**
 * Что из школы кода пройдено. В localStorage, без аккаунта — как автошкола
 * арены: школа должна открываться и без входа, а пройденное занятие —
 * оставаться пройденным завтра.
 */

const KEY = 'cj.code.school'

interface Stored {
  readonly done: readonly string[]
}

function read(): Stored {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    const done = (parsed as { done?: unknown } | null)?.done
    if (Array.isArray(done)) return { done: done.filter((x): x is string => typeof x === 'string') }
  } catch {
    /* сломанная запись — как будто её нет */
  }
  return { done: [] }
}

function write(s: Stored): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* приватный режим: прогресс доживёт до закрытия вкладки */
  }
}

export function doneLessons(): readonly string[] {
  return read().done
}

export function isDoneLesson(id: string): boolean {
  return read().done.includes(id)
}

export function markDoneLesson(id: string): void {
  const { done } = read()
  if (!done.includes(id)) write({ done: [...done, id] })
}

export function resetSchool(): void {
  write({ done: [] })
}

/** С чего продолжать: первое непройденное, а если все пройдены — первое. */
export function nextLesson(): Lesson {
  const { done } = read()
  return LESSONS.find((l) => !done.includes(l.id)) ?? (LESSONS[0] as Lesson)
}
