import data from '../../shared/curriculum.json'
import dinosaurs from '../../shared/dinosaur-world.json'
import type { CurriculumLesson, Semester } from './types'

/**
 * Первый семестр: двенадцать уроков, ровно столько, сколько в «Робо-старте»
 * (см. PRD, раздел 3.2). Двенадцать — это не «пока хватит», это проданный
 * родителю объём, поэтому карта показывает все двенадцать с первого дня.
 * Ребёнок должен видеть, куда он идёт, целиком: путь без видимой вершины —
 * это не путь, а лента.
 *
 * Готов пока один урок: у него есть импортированная сборка и программа.
 * Остальные показаны запертыми и честно подписаны «скоро». Прятать их нельзя —
 * тогда исчезает вершина.
 *
 * Сами уроки лежат в `shared/curriculum.json`, а не здесь. Причина простая:
 * этот же файл читает нативное приложение на iOS. Список уроков — это
 * содержимое продукта, и разъехаться между платформами он не имеет права:
 * ребёнок, открывший на планшете урок, которого нет в вебе, — это не мелочь.
 * Интерфейс у платформ свой, данные общие.
 */

export const SEMESTER_1: Semester = data as Semester

export const DINOSAUR_WORLD: Semester = dinosaurs as Semester
export const SEMESTERS: readonly Semester[] = [DINOSAUR_WORLD, SEMESTER_1]
export const ALL_LESSONS = SEMESTERS.flatMap((course) => course.lessons)

export function lessonByN(n: number): CurriculumLesson | undefined {
  return SEMESTER_1.lessons.find((l) => l.n === n)
}

export function lessonById(id: string): CurriculumLesson | undefined {
  return ALL_LESSONS.find((l) => l.id === id)
}
