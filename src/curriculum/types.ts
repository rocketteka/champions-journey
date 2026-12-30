/**
 * Программа обучения: семестры и уроки.
 *
 * Урок всегда состоит из трёх частей и всегда в одном порядке —
 * посмотреть, собрать, запрограммировать. Порядок не настраивается: он и есть
 * то, чему мы учим. Сначала понял, зачем; потом собрал руками; потом оживил.
 *
 * Данные про сборку лежат отдельно, в `public/lessons/<id>/`, — их приносит
 * импортёр из .rcx. Здесь только то, что нужно карте пути: номер, название,
 * значок, длительность ролика и ссылка на сборку.
 */

/** Три части урока. Идентификаторы попадают в прогресс, менять их нельзя. */
export type StageId = 'watch' | 'build' | 'code'

export const STAGES: readonly StageId[] = ['watch', 'build', 'code']

export interface CurriculumLesson {
  /** Совпадает с папкой в public/lessons, если сборка уже импортирована. */
  readonly id: string
  /** Номер в семестре, от 1. */
  readonly n: number
  readonly title: string
  /** Одна фраза: что ребёнок построит. Её же читает Бип вслух. */
  readonly about: string
  /** Значок урока на карте: ребёнок узнаёт урок по картинке, а не по названию. */
  readonly emoji: string
  /** Ролик к уроку. Пока файла нет — плеер играет заглушку той же длины. */
  readonly video: { readonly src?: string; readonly seconds: number }
  /**
   * Имя упакованной модели в `public/models` без расширения.
   *
   * Есть модель — сборка идёт живой моделью LDraw (`player/build3d.ts`),
   * нет — стопкой картинок из .rcx (`player/build.ts`). Это единственный
   * переключатель между двумя режимами: всё остальное в уроке одинаково.
   *
   * Сейчас поле не заполнено ни у одного урока, и это нормально: механизм
   * готов, содержимое приедет позже. Чтобы включить модель уроку, достаточно
   * прогнать `scripts/pack-ldraw.mjs` и вписать сюда её имя.
   */
  readonly model?: string
  /** Selects the Bluetooth protocol and programming palette. */
  readonly hardware?: 'wedo' | 'spike'
  /**
   * Имя колоды слайдов в `src/lesson/decks`.
   *
   * Есть колода — первая часть урока идёт слайдами (`player/slides.ts`):
   * картинки, ролик, модель, вопросы, и Бип проговаривает каждый. Нет —
   * одним роликом (`player/video.ts`), как раньше. Что внутри колоды —
   * `docs/SLIDES.md`.
   */
  readonly deck?: string
  /** Both views share the source-image timeline in lesson.json. */
  readonly synchronizedBuild?: boolean
  /** Only stages with prepared content are offered. */
  readonly stages?: readonly StageId[]
  /** Есть ли импортированная сборка и программа. Нет — урок виден, но заперт. */
  readonly ready: boolean
}

export interface Semester {
  readonly id: string
  readonly n: number
  readonly title: string
  readonly lessons: readonly CurriculumLesson[]
}
