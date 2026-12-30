import { ALL_LESSONS, lessonById } from '../curriculum/semester-1'
import { PROGRESS_EVENT, homeworkDone, lessonProgress } from '../curriculum/progress'
import type { CurriculumLesson } from '../curriculum/types'
import { homeworkFor, type Homework } from './programs'

/**
 * Домашка как список, а не как хвост урока.
 *
 * Сама домашка лежит у программы урока (`programs.ts`): что распечатать и
 * что с этим сделать. Здесь — её состояние для ребёнка: заперта (урок ещё
 * не пройден), ждёт (урок пройден, дома не сделано), сделана (отметил сам).
 * Одним модулем пользуются три экрана: карточка в уроке, напоминание на
 * карте пути и вкладка «Домашка» — чтобы «ждёт» везде значило одно и то же.
 *
 * Открывается домашка вместе с частью «программируем»: делать её раньше
 * нечем — фигурку ставят перед датчиком уже живого робота.
 */

export type HomeworkState = 'locked' | 'todo' | 'done'

export interface HomeworkItem {
  readonly lesson: CurriculumLesson
  readonly homework: Homework
  readonly state: HomeworkState
}

export const homeworkOf = (lessonId: string): Homework | null => homeworkFor(lessonId)

export function homeworkState(lessonId: string): HomeworkState {
  if (homeworkDone(lessonId)) return 'done'
  return lessonProgress(lessonId).code ? 'todo' : 'locked'
}

/** Все уроки с домашкой в порядке курса — со своим состоянием у каждой. */
export function allHomework(): HomeworkItem[] {
  return ALL_LESSONS.flatMap((lesson) => {
    const homework = homeworkOf(lesson.id)
    return homework ? [{ lesson, homework, state: homeworkState(lesson.id) }] : []
  })
}

export const pendingHomework = (): HomeworkItem[] => allHomework().filter((h) => h.state === 'todo')

export function homeworkItem(lessonId: string): HomeworkItem | null {
  const lesson = lessonById(lessonId)
  const homework = homeworkOf(lessonId)
  return lesson && homework ? { lesson, homework, state: homeworkState(lessonId) } : null
}

/** Прогресс поменялся (в том числе приехал из облака) — счётчики перерисовать. */
export function onHomeworkChange(handler: () => void): () => void {
  addEventListener(PROGRESS_EVENT, handler)
  return () => removeEventListener(PROGRESS_EVENT, handler)
}
