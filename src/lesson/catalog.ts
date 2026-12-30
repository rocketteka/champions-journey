import { buildAssetUrl } from './build-assets'
import { LessonError, type Lesson, type LessonIndex } from './types'

/** Published builds use Firebase Storage; older bundled lessons keep local URLs. */
const ROOT = '/lessons'

export async function loadIndex(): Promise<LessonIndex> {
  const res = await fetch(`${ROOT}/index.json`, { cache: 'no-store' })
  if (!res.ok) {
    throw new LessonError(
      `нет ${ROOT}/index.json — соберите урок: node scripts/import-lesson.mjs "<папка урока>"`,
    )
  }
  return (await res.json()) as LessonIndex
}

export async function loadLesson(id: string): Promise<Lesson> {
  const res = await fetch(buildAssetUrl(id, 'lesson.json', `${ROOT}/${id}/lesson.json`))
  if (!res.ok) throw new LessonError(`урок «${id}» не найден`)
  return (await res.json()) as Lesson
}

/** Путь к картинке урока. Пути в манифесте относительные — так урок переносим. */
export function assetUrl(lessonId: string, name: string): string {
  return buildAssetUrl(lessonId, `img/${name}`, `${ROOT}/${lessonId}/img/${name}`)
}

export function uiIconUrl(lessonId: string, name: string): string {
  return `${ROOT}/${lessonId}/ui/${name}.png`
}

export function thumbUrl(lessonId: string, name: string): string {
  return `${ROOT}/${lessonId}/${name}`
}
