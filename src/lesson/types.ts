/**
 * Урок в том виде, в каком его отдаёт scripts/import-lesson.mjs.
 *
 * Урок разобран из .rcx — контейнера CityCamp. Оттуда достаются картинки
 * шагов сборки, картинки деталей к каждому шагу, иконки кнопок и текст.
 * Формат подробно описан в шапке импортёра.
 */

/** Картинка в двух разрешениях: обычное и для retina. */
export interface LessonImage {
  readonly src: string
  readonly src2x: string
  readonly w: number
  readonly h: number
}

/**
 * Шаг сборки. Два вида одной и той же сцены: `image` — разнесённый, со
 * стрелками «поставь сюда», `assembled` — он же, но детали уже на месте.
 * Кнопка с чемоданчиками переключает их, как в оригинальном приложении.
 *
 * `assembled` может не быть: у одного шага из шестидесяти собранного вида в
 * .rcx просто нет. Кнопка тогда выключена.
 *
 * Количества («2x» в выноске оригинального приложения) в .rcx нет — там на
 * деталь приходится одна картинка без числа. Поэтому выноска показывает деталь,
 * но не берётся утверждать, сколько её взять: это видно по стрелкам на шаге.
 */
export interface LessonStep {
  readonly n: number
  readonly modelStep?: number
  readonly addsParts?: boolean
  readonly hint?: string
  readonly partStates?: readonly import('../player/build-timeline').BuildPartState[]
  readonly image: LessonImage
  readonly assembled?: LessonImage
  /**
   * Тот же шаг с другого ракурса — если он в уроке есть. Кнопка со стрелками
   * поворота переключает на него; на шагах без второго ракурса её не показываем,
   * как и в оригинальном приложении.
   */
  readonly alt?: {
    readonly image: LessonImage
    readonly assembled?: LessonImage
  }
  readonly parts: readonly LessonImage[]
}

/** `build` — пошаговая сборка, `slides` — картинка плюс текст. */
export type LessonTabKind = 'build' | 'slides'

export interface LessonTab {
  readonly id: string
  readonly title: string
  readonly kind: LessonTabKind
  readonly intro?: LessonImage
  readonly text?: readonly string[]
  readonly steps: readonly LessonStep[]
}

export interface Lesson {
  readonly id: string
  readonly title: string
  readonly course?: string
  readonly summary?: string
  readonly thumb?: string
  readonly tabs: readonly LessonTab[]
}

/** Строчка в списке уроков — столько, сколько нужно для карточки. */
export interface LessonCard {
  readonly id: string
  readonly title: string
  readonly summary?: string
  readonly thumb?: string
  readonly steps: number
}

export interface LessonIndex {
  readonly lessons: readonly LessonCard[]
}

export class LessonError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LessonError'
  }
}
