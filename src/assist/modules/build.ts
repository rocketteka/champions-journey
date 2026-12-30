import toolsJson from '../../../shared/assist/build.tools.json'
import { ringAt, ringOff } from '../ring'
import type { Applied, AssistModule, LocalReply, Mode, Snapshot, ToolCall, ToolSpec } from '../types'
import { directAnswer, localAnswer, suggestAsks, type BuildMode, type BuildPart, type BuildSnapshot } from './build-local'

/**
 * Помощник на сборке.
 *
 * Вторая часть урока: ребёнок с планшетом и горой деталей. Вопросы здесь
 * другие, чем в кубиках, — «какие детали», «куда ставить», «не подходит»,
 * «не нахожу», — и ответ на них не требует ничего менять на экране. Поэтому
 * у модуля нет действий вовсе (`tools: []`): лестница вырождается, Бип
 * только говорит и показывает пальцем на кнопку или выноску.
 *
 * Модуль один на оба вида сборки — картинки из книжки (`player/build.ts`) и
 * живая модель (`player/build3d.ts`): страница отдаёт шаг функцией, а где на
 * экране кнопки — тоже функцией. Всё, что считается без модели, — в
 * `build-local.ts`, без DOM.
 */

const TOOLS = toolsJson.tools as ToolSpec[]

const QUICK = ['Какие детали взять?', 'Куда ставить деталь?', 'Деталь не подходит', 'Не нахожу деталь']

/** Кнопки и места сборки, на которые Бип показывает кольцом. */
export type BuildButton = 'next' | 'prev' | 'parts' | 'rotate' | 'callout' | 'grid' | 'say' | 'bar' | 'model'
const BUTTONS: ReadonlySet<string> = new Set<BuildButton>(['next', 'prev', 'parts', 'rotate', 'callout', 'grid', 'say', 'bar', 'model'])

export interface BuildStepInfo {
  readonly n: number
  readonly total: number
  readonly hint: string | null
  readonly parts: readonly BuildPart[]
  readonly partsKnown: boolean
  readonly canShowPlaced: boolean
  readonly hasAlt: boolean
  readonly showingPlaced: boolean
}

export interface BuildModuleOptions {
  readonly lessonId: string
  readonly title: string
  readonly mode: BuildMode
  /** Текущий шаг — функцией: он меняется на каждую стрелку. */
  readonly step: () => BuildStepInfo
  readonly button: (name: BuildButton) => Element | null
}

export function createBuildModule(o: BuildModuleOptions): AssistModule {
  const settled = new Set<() => void>()
  let stepAt = Date.now()
  let lastN = -1
  let seen = 0

  function build(): BuildSnapshot {
    const step = o.step()
    if (step.n !== lastN) {
      if (lastN >= 0) seen++
      lastN = step.n
      stepAt = Date.now()
    }
    return {
      place: 'build',
      mode: o.mode,
      lesson: { id: o.lessonId, title: o.title },
      step,
      secondsOnStep: Math.round((Date.now() - stepAt) / 1000),
      stepsSeen: seen,
    }
  }

  function focus(id: string | null): void {
    ringOff()
    if (!id || !BUTTONS.has(id)) return
    ringAt(o.button(id as BuildButton))
  }

  return {
    id: 'build',
    version: toolsJson.version,
    tools: TOOLS,
    lessonId: `build:${o.lessonId}`,
    quickAsks: QUICK,
    snapshot: (): Snapshot => build() as unknown as Snapshot,
    // Действий нет — ступень одна, и кнопок «объясни»/«почини» в ответе не бывает.
    mode: (): Mode => 'fix',
    focus,
    explain: (_call: ToolCall) => 'На сборке я ничего не меняю — только подсказываю',
    apply: async (): Promise<Applied> => ({ ok: false, undo: async () => undefined, why: 'На сборке я ничего не меняю — собирай руками, а я подскажу.' }),
    onSettled(cb) {
      settled.add(cb)
      return () => settled.delete(cb)
    },
    suggest: () => suggestAsks(build()),
    offline: (prompt, mode): LocalReply | null => localAnswer(build(), prompt, mode),
    direct: (prompt): LocalReply | null => directAnswer(build(), prompt),
  }
}
