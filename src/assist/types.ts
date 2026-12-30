import type { Timestamp } from 'firebase/firestore'
import type { ToolCall, ToolSpec } from '../../shared/assist/validate'

export type { ToolCall, ToolSpec }

/**
 * Контракт помощника. Единственное, что общий код знает про модуль.
 *
 * Помощник ничего не знает ни про Blockly, ни про Sandpack, ни про то, что
 * появится потом. Модуль сам отдаёт снимок того, что на экране, сам
 * применяет проверенные вызовы и сам объясняет каждый одной фразой. Виджет,
 * очередь, квоты, озвучка, отмена — общие и не трогаются.
 *
 * Проверка контракта: добавить помощника в новый модуль = один файл с этой
 * реализацией плюс словарь действий в `shared/assist/`. Если пришлось
 * править `src/assist/` — контракт спроектирован неверно, и чинить надо его.
 *
 * Два необязательных умения появились с ареной, и оба — про то, чтобы Бип
 * не молчал: `suggest` даёт готовые вопросы под то, что на экране сейчас
 * (после аварии — «почему влетел в шипы?»), `offline` отвечает без модели,
 * когда её нет (сеть, вход, согласие родителя, квота). Модуль без них
 * работает как раньше.
 */

/** Ступень лестницы помощи. Выбирает клиент, модель получает только свою. */
export type Mode = 'hint' | 'explain' | 'fix'

/** Что на экране. Форму знает только модуль и его воркер; общий код — нет. */
export type Snapshot = Record<string, unknown>

/** Ответ модуля без модели: та же тройка, что у модели. */
export interface LocalReply {
  readonly say: string
  readonly focus: string | null
  readonly calls: readonly ToolCall[]
}

export interface AssistModule {
  /** 'blocks' | 'game' | что угодно дальше. Совпадает с `moduleId` в правилах. */
  readonly id: string
  /** Растёт при изменении словаря действий. Воркер сверяет со своим. */
  readonly version: number
  /** Словарь действий — тот же JSON, что читает воркер. */
  readonly tools: readonly ToolSpec[]
  /** Где именно спросили: урок, игра. В снимок не входит, идёт в документ. */
  readonly lessonId: string | null
  /** Готовые вопросы: половина детей быстрее нажмёт, чем напечатает. */
  readonly quickAsks: readonly string[]

  /** Что сейчас на экране. Пойдёт модели. Не больше ~60 КБ в JSON. */
  snapshot(): Snapshot

  /**
   * Ступень, которую модуль требует сам. `null` — пусть решает лестница.
   * В игровой мастерской правка словами — основное действие, и там всегда
   * `fix`; в уроке ступень зависит от того, сколько ребёнок барахтался.
   */
  mode(): Mode | null

  /** Показать пальцем: подсветить блок, строку, шаг. `null` — убрать. */
  focus(id: string | null): void

  /** Одна фраза для ребёнка: что сейчас произойдёт. Читается вслух. */
  explain(call: ToolCall): string

  /**
   * Применить вызовы по порядку. Между вызовами модуль зовёт `step` с фразой
   * из `explain` — виджет её произносит и даёт ребёнку увидеть правку.
   * Возвращает, как вернуть всё как было: одна кнопка на весь пакет.
   */
  apply(calls: readonly ToolCall[], step: (text: string, focus?: string | null) => Promise<void>): Promise<Applied>

  /**
   * Подписка на «состояние ушло дальше»: ребёнок запустил программу, сам
   * что-то поменял. После этого кнопка «верни как было» пропадает — откат
   * поверх чужих правок вернул бы не то, что ребёнок помнит.
   */
  onSettled(cb: () => void): () => void

  /** Готовые вопросы под то, что на экране сейчас. Нет — берутся `quickAsks`. */
  suggest?(): readonly string[]

  /**
   * Ответ без модели, когда до неё не достучаться. `null` — сказать нечего,
   * и виджет покажет причину как раньше. Ступень та же, что была бы у
   * модели: на первых двух — только слова и палец.
   */
  offline?(prompt: string, mode: Mode): LocalReply | null

  /**
   * Ответ, для которого модель не нужна вовсе: «как удалить блок», «что
   * делает обойти». Точный и мгновенный; лестницу не двигает. `null` —
   * спрашивать модель.
   */
  direct?(prompt: string): LocalReply | null
}

export interface Applied {
  readonly ok: boolean
  readonly undo: () => Promise<void>
  /** Почему не вышло — словами для ребёнка. Нет — общая фраза виджета. */
  readonly why?: string
}

/** Документ `users/{uid}/asks/{askId}`, как его видит клиент. */
export interface Ask {
  readonly id: string
  readonly status: 'queued' | 'thinking' | 'done' | 'failed'
  readonly say: string | null
  readonly focus: string | null
  readonly calls: readonly ToolCall[]
  /** Что изменится от правки, если воркер её проверил прогоном: «Проверил: робот доедет…». */
  readonly verdict: string | null
  readonly error: string | null
  readonly canRetry: boolean
  readonly grown: string | null
  /** Сколько вызовов воркер отбросил проверкой. Ребёнку не показывается. */
  readonly dropped: number
  readonly usage: { model: string; input: number; output: number; cacheRead: number } | null
  readonly modelMs: number | null
  readonly at?: Timestamp
  readonly startedAt?: Timestamp
  readonly doneAt?: Timestamp
}

/** Что уже говорили: последние обмены уезжают в модель для связности. */
export interface Exchange {
  readonly prompt: string
  readonly say: string
}

/** Ошибка словами для ребёнка, как `GameError`. */
export class AssistError extends Error {
  constructor(
    message: string,
    readonly retry = true,
    /** Техническая причина: уходит в `console.warn`, а не на экран ребёнка. */
    readonly grown: string | null = null,
  ) {
    super(message)
    this.name = 'AssistError'
  }
}
