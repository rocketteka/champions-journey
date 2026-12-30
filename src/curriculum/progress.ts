import { DEFAULT_CHAMPION, stageFor, type Stage } from './avatars'
import { ALL_LESSONS, SEMESTER_1, lessonById } from './semester-1'
import { STAGES, type StageId, type Semester } from './types'
import { DEV_UNLOCK } from './dev-unlock'

/**
 * Что ребёнок уже прошёл.
 *
 * Источник правды — localStorage, и это осознанно: карта пути и урок должны
 * открываться мгновенно и работать в офлайне, а планшет в классе теряет wi-fi
 * посреди сборки. Всё здесь синхронное по той же причине.
 *
 * Облако сверху, а не вместо: `backend/sync.ts` подтягивает прогресс ребёнка
 * при входе и досылает изменения обратно. Если сети нет, не меняется ничего —
 * ребёнок просто продолжает, а звёзды уедут позже.
 *
 * Хранится один объект, а не ключ на каждую мелочь: прогресс читают три
 * страницы, и разъехавшиеся ключи — это разъехавшийся герой на карте.
 *
 * Звёзды: по одной за каждую часть урока. Три звезды — урок пройден целиком.
 * Считать их по качеству программы мы не умеем и не будем: ребёнок должен
 * получать звезду за сделанное, а не за угаданное.
 */

const BASE = 'robolab.progress.v1'

/**
 * Пока родитель не вошёл, прогресс общий и лежит под `local`: приложение
 * обязано открываться и работать без сети и без аккаунта. После входа и
 * выбора ребёнка ключ становится своим у каждого — иначе двое детей на одном
 * планшете делили бы одни звёзды, и второй открывал бы уроки, которых не проходил.
 */
const LOCAL = 'local'

let activeChild = LOCAL

/** Чей сейчас экран. `local` — никто не выбран (вне аккаунта). */
export const activeChildId = (): string => activeChild

const KEY = (): string => `${BASE}:${activeChild}`

/**
 * Переключить активного ребёнка. Кэш сбрасывается, экраны перерисовываются.
 * `null` — вернуться к локальному прогрессу (вышли из аккаунта).
 */
export function setActiveChild(childId: string | null): void {
  const next = childId ?? LOCAL
  if (next === activeChild) return
  activeChild = next
  cache = null
  dispatchEvent(new CustomEvent(PROGRESS_EVENT))
}

export const currentChild = (): string => activeChild

/**
 * Прогресс, накопленный до входа, забирает первый же ребёнок.
 *
 * Ребёнок проходит первый урок, и только потом родитель доходит до оплаты и
 * входа. Потерять на этом звёзды — значит потерять ровно того ребёнка,
 * который уже втянулся.
 */
export function adoptLocalProgress(): Progress | null {
  const raw = localStorage.getItem(`${BASE}:${LOCAL}`)
  if (!raw) return null
  try {
    return JSON.parse(raw) as Progress
  } catch {
    return null
  }
}

export interface LessonProgress {
  readonly watch?: boolean
  readonly build?: boolean
  readonly code?: boolean
  /** На каком шаге сборки остановились: урок длинный, за раз не собрать. */
  readonly step?: number
  /**
   * Домашка сделана. Отмечает сам ребёнок — на вкладке «Домашка» или в уроке.
   * Звезды за неё нет: домашка — продолжение урока дома, а не четвёртая часть.
   */
  readonly homework?: boolean
}

export interface Progress {
  readonly champion: string
  readonly lessons: Record<string, LessonProgress>
}

const EMPTY: Progress = { champion: DEFAULT_CHAMPION, lessons: {} }

let cache: Progress | null = null

export function progress(): Progress {
  if (cache) return cache
  try {
    const raw = localStorage.getItem(KEY())
    const parsed = raw ? (JSON.parse(raw) as Partial<Progress>) : null
    cache = {
      champion: parsed?.champion ?? EMPTY.champion,
      lessons: parsed?.lessons ?? {},
    }
  } catch {
    cache = EMPTY
  }
  return cache
}

/** Прогресс изменился — карта и шапка перерисовываются по этому событию. */
export const PROGRESS_EVENT = 'robolab:progress'

function save(next: Progress): void {
  cache = next
  localStorage.setItem(KEY(), JSON.stringify(next))
  dispatchEvent(new CustomEvent(PROGRESS_EVENT))
}

export function lessonProgress(lessonId: string): LessonProgress {
  return progress().lessons[lessonId] ?? {}
}

export function markStage(lessonId: string, stage: StageId): void {
  const now = progress()
  const before = now.lessons[lessonId] ?? {}
  if (before[stage]) return
  save({ ...now, lessons: { ...now.lessons, [lessonId]: { ...before, [stage]: true } } })
}

/** Где ребёнок остановился в сборке. Пишется часто, событие тут лишнее. */
export function rememberStep(lessonId: string, step: number): void {
  const now = progress()
  const before = now.lessons[lessonId] ?? {}
  if (before.step === step) return
  cache = { ...now, lessons: { ...now.lessons, [lessonId]: { ...before, step } } }
  localStorage.setItem(KEY(), JSON.stringify(cache))
}

/** Ребёнок отметил домашку сделанной (или снял отметку — нажал ещё раз). */
export function setHomeworkDone(lessonId: string, done: boolean): void {
  const now = progress()
  const before = now.lessons[lessonId] ?? {}
  if (Boolean(before.homework) === done) return
  const next: LessonProgress = { ...before, homework: done || undefined }
  // undefined в localStorage занимает место зря, а в Firestore не пишется.
  const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as LessonProgress
  save({ ...now, lessons: { ...now.lessons, [lessonId]: clean } })
}

export const homeworkDone = (lessonId: string): boolean => Boolean(lessonProgress(lessonId).homework)

export function stars(lessonId: string): number {
  const p = lessonProgress(lessonId)
  return (p.watch ? 1 : 0) + (p.build ? 1 : 0) + (p.code ? 1 : 0)
}

export const lessonDone = (lessonId: string): boolean =>
  (lessonById(lessonId)?.stages ?? STAGES).every((stage) => lessonProgress(lessonId)[stage])

/** Сколько уроков пройдено целиком — от этого растёт герой. */
export function doneCount(): number {
  return ALL_LESSONS.filter((l) => lessonDone(l.id)).length
}

export function totalStars(): number {
  return ALL_LESSONS.reduce((sum, l) => sum + stars(l.id), 0)
}

export function championStage(): Stage {
  return stageFor(doneCount())
}

/**
 * Урок открыт, если предыдущий пройден целиком. Первый открыт всегда.
 *
 * Замок тут не наказание, а стрелка: на карте из двенадцати одинаковых
 * кружков ребёнок не знает, куда нажать, и нажимает в случайный.
 */
export function unlocked(n: number, course: Semester = SEMESTER_1): boolean {
  if (DEV_UNLOCK) return true
  if (n <= 1) return true
  // Restoring stages must not lock a lesson the child has already started.
  const lesson = course.lessons.find((l) => l.n === n)
  const saved = lesson ? lessonProgress(lesson.id) : {}
  if (saved.watch || saved.build || saved.code || (saved.step ?? 0) > 0) return true
  const previous = course.lessons.find((l) => l.n === n - 1)
  return previous ? lessonDone(previous.id) : false
}

/** Урок, на котором ребёнок стоит сейчас: первый незаконченный из открытых. */
export function currentLessonN(course: Semester = SEMESTER_1): number {
  const next = course.lessons.find((l) => unlocked(l.n, course) && !lessonDone(l.id))
  return next?.n ?? course.lessons.length
}

/** Следующая незакрытая часть урока — куда вести ребёнка при входе. */
export function nextStage(lessonId: string): StageId {
  const p = lessonProgress(lessonId)
  const stages = lessonById(lessonId)?.stages ?? STAGES
  return stages.find((stage) => !p[stage]) ?? stages.at(-1)!
}

/** Положить прогресс, пришедший из облака. Событие разбудит открытые экраны. */
export function replaceProgress(next: Progress): void {
  save(next)
}

export function setChampion(id: string): void {
  save({ ...progress(), champion: id })
}

/** Выбирал ли ребёнок героя. Пока нет — на карте показываем выбор. */
export const CHAMPION_CHOSEN_KEY = 'robolab.champion.chosen'
const chosenKey = (): string => `${CHAMPION_CHOSEN_KEY}:${activeChild}`
export const championChosen = (): boolean => localStorage.getItem(chosenKey()) === '1'
export const markChampionChosen = (): void => localStorage.setItem(chosenKey(), '1')

/** Для отладки и для кнопки «начать заново» у взрослых. */
export function resetProgress(): void {
  localStorage.removeItem(KEY())
  localStorage.removeItem(chosenKey())
  cache = null
  dispatchEvent(new CustomEvent(PROGRESS_EVENT))
}
