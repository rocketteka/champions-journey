import type { Mood } from '../ui/mascot'
import type { Sfx } from '../ui/sound'
import { LessonError } from './types'

/**
 * Колода слайдов — первая часть урока вместо ролика.
 *
 * Ролик — это то, что ребёнок смотрит. Слайды — то, что он листает: на каждом
 * есть что-то одно (картинка, ролик, модель, вопрос), Бип это проговаривает
 * вслух, а ребёнок сам решает, когда идти дальше. Ученик 7–11 лет может не
 * читать, поэтому у слайда два текста разной длины:
 *
 *  - `title` и `text` — то, что написано на экране: заголовок и одна короткая
 *    строка. Это подсказка тому, кто уже читает, и её должно быть мало.
 *  - `say` — то, что Бип говорит вслух. Здесь весь смысл слайда, две-три
 *    фразы. Если ребёнок не прочитал ни слова, он всё равно всё узнал.
 *
 * Колода — обычный модуль TypeScript (`src/lesson/decks/<имя>.ts`), а не JSON:
 * слайд `custom` несёт с собой код, и ему нужна типизация, а не строка с
 * HTML. Рисунки — из общего набора `public/art` (`scripts/gen-art.mjs`), в
 * том же пластилине, что и весь интерфейс. Настоящие предметы — фотографии
 * (`Photo`), см. ниже.
 *
 * Показывает колоду `src/player/slides.ts`; какому уроку какая колода —
 * поле `deck` в `shared/curriculum.json`. Формат целиком — `docs/SLIDES.md`.
 */

/**
 * Фотография на слайде.
 *
 * Пластилин — язык интерфейса, но не всего содержимого: там, где есть
 * настоящий предмет — мотор из коробки, скелет в музее, — фото честнее
 * рисунка, и ребёнок потом узнает вещь в руках. Фото лежат в `public/photos`,
 * приносит их `scripts/fetch-photos.mjs`.
 *
 * Подписей автора на слайде нет — детский экран не место для мелкого текста.
 * Поэтому берём только снимки CC0 и общественного достояния, которые подписи
 * не требуют; кто снял, записано в `public/photos/CREDITS.md`.
 *
 * `fallback` — рисунок из набора на случай, если файла фото нет (ещё не
 * скачали) или он не отдался: слайд тогда показывает рисунок, а не дырку.
 */
export interface Photo {
  readonly photo: string
  readonly fallback?: string
  /** Какую точку кадра держать при обрезке, как `object-position`. */
  readonly focus?: string
}

/** Картинка: путь к рисунку из `public/art` или фотография. */
export type Picture = string | Photo

/** Что есть у любого слайда. */
export interface SlideBase {
  readonly title: string
  /** Одна короткая строка под заголовком. Необязательна. */
  readonly text?: string
  /** Реплика Бипа при открытии слайда. Главный канал: ребёнок может не читать. */
  readonly say: string
  /**
   * Записанная озвучка вместо синтеза, если она есть. Синтез хуже диктора,
   * но всегда под рукой; файл — лучше, но его надо записать. Поле позволяет
   * переехать на записи по одному слайду, ничего не меняя в плеере.
   */
  readonly audio?: string
  /** Настроение Бипа на слайде. По умолчанию — объясняет. */
  readonly mood?: Mood
}

/** Обложка: крупная картинка и большая зелёная кнопка «начать». */
export interface CoverSlide extends SlideBase {
  readonly kind: 'cover'
  readonly art: Picture
}

/** Картинка во весь слайд. Несколько — в ряд с подписями. */
export interface ImageSlide extends SlideBase {
  readonly kind: 'image'
  readonly art: Picture | readonly { readonly src: Picture; readonly label: string }[]
}

/**
 * Ролик. Без `src` и без `film` показывается честная заглушка, как у части
 * «смотрим». `film` — id урока в Firestore `films/{урок}`: ссылка на файл
 * берётся при открытии слайда (`backend/films.ts`), и ролик можно заменить,
 * не пересобирая приложение.
 */
export interface VideoSlide extends SlideBase {
  readonly kind: 'video'
  readonly src?: string
  readonly film?: string
  readonly poster?: string
  /** Пластилиновая обложка, пока ролика нет или он не начат. */
  readonly art?: string
}

/**
 * Откуда брать трёхмерную модель.
 *
 *  - `ldraw` — упакованная сборка из `public/models` (та же, что на части
 *    «собираем»): «вот что мы построим».
 *  - `glb` — любая модель из внешнего сервиса (Meshy, Tripo и подобные) в
 *    формате glTF. Если файла нет, показывается `fallback` — зверь, слепленный
 *    прямо в коде, чтобы урок не ломался, пока модель не сделали.
 */
export type ModelSource =
  | { readonly ldraw: string }
  | { readonly glb: string; readonly fallback?: 'dimetrodon' }

/** Модель, которую можно покрутить пальцем. */
export interface ModelSlide extends SlideBase {
  readonly kind: 'model'
  readonly model: ModelSource
}

export interface QuizOption {
  readonly art: Picture
  readonly label: string
  readonly right?: boolean
}

/**
 * Вопрос с картинками-ответами. Ребёнок нажимает на картинку; ошибка не
 * запирает слайд и не считается — просто Бип просит попробовать ещё.
 */
export interface QuizSlide extends SlideBase {
  readonly kind: 'quiz'
  readonly options: readonly QuizOption[]
  /** Что Бип говорит на верный и неверный ответ. */
  readonly right: string
  readonly wrong: string
}

/** Что слайд с кодом получает от плеера: говорить, звучать, менять лицо Бипа. */
export interface SlideContext {
  speak(text: string): void
  sfx(name: Sfx): void
  mood(mood: Mood): void
}

/**
 * Слайд со своим кодом — для того, чего в наборе нет: игрушка, опыт, анимация.
 * `mount` рисует содержимое в `host` и возвращает уборку (отписаться от
 * таймеров), если она нужна.
 */
export interface CustomSlide extends SlideBase {
  readonly kind: 'custom'
  readonly mount: (host: HTMLElement, ctx: SlideContext) => (() => void) | void
}

/** Последний слайд: Бип и одна зелёная кнопка «собираем». */
export interface FinishSlide extends SlideBase {
  readonly kind: 'finish'
  readonly button?: string
}

export type Slide =
  | CoverSlide
  | ImageSlide
  | VideoSlide
  | ModelSlide
  | QuizSlide
  | CustomSlide
  | FinishSlide

export interface Deck {
  readonly id: string
  readonly title: string
  readonly slides: readonly Slide[]
}

/**
 * Колоды подключаются динамическим импортом: у слайдов с кодом могут быть
 * свои зависимости, и тянуть их на карту пути незачем.
 */
const DECKS: Record<string, () => Promise<{ readonly deck: Deck }>> = {
  dimetrodon: () => import('./decks/dimetrodon'),
}

export async function loadDeck(name: string): Promise<Deck> {
  if (name.startsWith('dinosaur:')) {
    const { dinosaurDeck } = await import('./decks/dinosaur')
    const deck = await dinosaurDeck(name.slice('dinosaur:'.length))
    if (deck) return filmFirst(deck)
  }
  const load = DECKS[name]
  if (!load) throw new LessonError(`колоды «${name}» нет в src/lesson/decks`)
  return filmFirst((await load()).deck)
}

/**
 * Есть ролик — часть «смотрим» и есть ролик: слайд с фильмом и зелёная
 * кнопка «Собираем!». Слайдовая версия колоды остаётся запасной: она идёт,
 * когда ролика у урока (пока) нет или Storage его не отдал.
 */
async function filmFirst(deck: Deck): Promise<Deck> {
  const video = deck.slides.find((s): s is VideoSlide => s.kind === 'video' && !!s.film)
  if (!video) return deck
  const film = await import('../backend/films').then(({ filmFor }) => filmFor(video.film!)).catch(() => null)
  if (!film) return deck
  const finish = deck.slides.find((s) => s.kind === 'finish')
  return { ...deck, slides: [video, ...(finish ? [finish] : [])] }
}
