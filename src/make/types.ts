/**
 * Мастерская: ребёнок придумывает модель и печатает её.
 *
 * Ключевое отличие от `src/print/` — там каталог, здесь мастерская. В каталоге
 * детали заранее известны и заранее нарезаны; здесь модели не существовало
 * минуту назад. Отсюда и всё остальное: генерация, правка размера, нарезка на
 * лету. Печать после этого идёт той же лесенкой, что и у каталога.
 */

/** Из чего родилась модель. Показываем на карточке: ребёнок помнит «своё фото». */
export type Source = 'text' | 'photo' | 'voice' | 'gallery'

/** Стадии генерации. Ребёнок ждёт минуты, и ждать молча нельзя. */
export type Stage =
  | 'idea'      // придумываем описание
  | 'views'     // рисуем ракурсы
  | 'sculpt'    // лепим объём
  | 'download'  // забираем модель
  | 'done'

export interface Progress {
  readonly stage: Stage
  /** 0..100 внутри стадии. */
  readonly percent: number
  /** Что показать ребёнку словами. */
  readonly text: string
  /** Картинки, которые уже нарисовались: их видно, пока лепится объём. */
  readonly previews?: readonly string[]
}

export type OnProgress = (p: Progress) => void

/** Готовая модель ребёнка. Хранится на устройстве, STL — отдельно в IndexedDB. */
export interface Creation {
  readonly id: string
  readonly title: string
  readonly source: Source
  /** Что попросил ребёнок. Для витрины и для «сделать похожее ещё раз». */
  readonly prompt: string
  /** Картинка для карточки: data URI. */
  readonly thumb?: string
  /** Когда сделана, мс. */
  readonly at: number
  /** Правки, применённые к модели: высота в мм, поворот, подставка. */
  readonly edit: Edit
}

/**
 * Правки поверх исходной сетки.
 *
 * Хранится не изменённая модель, а список правок: исходник остаётся целым,
 * любую правку можно отменить, а ребёнок может вернуться и напечатать больше
 * или меньше, ничего не генерируя заново.
 */
export interface Edit {
  /** Высота готовой детали, мм. Это и есть «сделать больше или меньше». */
  readonly height: number
  /** Поворот на столе, градусы. */
  readonly turn: number
  /** Подставка снизу: фигурка на ней стоит и не падает. */
  readonly base: boolean
}

export const DEFAULT_EDIT: Edit = { height: 60, turn: 0, base: false }

export class MakeError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message)
    this.name = 'MakeError'
  }
}
