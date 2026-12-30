import toolsJson from '../../../shared/assist/lesson.tools.json'
import {
  BUTTONS, answerHelp, classify, directAnswer, localAnswer, suggestAsks,
  type Button, type LessonSnapshot, type Scene,
} from '../../../shared/assist-lesson/local.ts'
import { voiceOn } from '../../ui/speak'
import { ringAt, ringOff } from '../ring'
import type { Applied, AssistModule, LocalReply, Mode, Snapshot, ToolCall, ToolSpec } from '../types'

/**
 * Помощник в уроке — там, где у урока нет своего модуля: часть «смотрим»
 * (ролик, слайды, история Димы с заданиями) и программа пилота «Оживим Диму».
 *
 * Модуль один на все эти экраны: страница отдаёт функцией, какой плеер сейчас
 * на виду, а плеер — снимок сцены (`scene()`) и кнопку по имени (`element()`).
 * Всё, что считается без модели, — в `shared/assist-lesson/local.ts`, общем с
 * воркером. Действий нет (`tools: []`): на ролике менять нечего, Бип говорит
 * и показывает пальцем. Устройство — docs/ASSIST-MODULE.md.
 */

const TOOLS = toolsJson.tools as ToolSpec[]

const QUICK = ['Что делать дальше?', 'Повтори', 'Нет звука', 'Что мы строим?']

/** Что Бипу нужно от плеера, который сейчас на экране. */
export interface LessonScreen {
  scene(): Scene
  story?(): string[]
  element(name: Button): Element | null
}

export interface LessonModuleOptions {
  readonly lesson: { readonly id: string; readonly title: string; readonly about: string; readonly hardware?: 'wedo' | 'spike' }
  /** Какой плеер на виду: он меняется, когда ребёнок переходит между частями. */
  readonly screen: () => LessonScreen | null
  readonly watched: () => boolean
}

const KNOWN: ReadonlySet<string> = new Set(BUTTONS)

export function createLessonModule(o: LessonModuleOptions): AssistModule {
  const settled = new Set<() => void>()
  let sceneKey = ''
  let sceneAt = Date.now()
  /** Сколько раз на этом экране просили помочь с заданием: первый — наводка, второй — где, третий — куда жать. */
  let taskAsks = 0

  /** Пустая сцена, пока плеер не готов: Бип всё равно отвечает про урок. */
  const EMPTY: Scene = {
    part: 'watch', screen: 'image', index: 0, total: 1, title: o.lesson.title, text: null, said: null, task: null,
    options: [], answer: null, solved: false, canNext: false, canPrev: false, video: null, status: null, hub: null, program: null,
  }

  function build(): LessonSnapshot {
    const screen = o.screen()
    let scene = EMPTY
    try {
      scene = screen?.scene() ?? EMPTY
    } catch (err) {
      console.warn('[бип] сцена урока не собралась:', err)
    }
    const key = `${scene.part}:${scene.index}:${scene.screen}`
    if (key !== sceneKey) {
      sceneKey = key
      sceneAt = Date.now()
      taskAsks = 0
    }
    return {
      place: 'lesson',
      lesson: { id: o.lesson.id, title: o.lesson.title, about: o.lesson.about, hardware: o.lesson.hardware ?? 'spike' },
      scene,
      story: screen?.story?.() ?? [],
      secondsHere: Math.round((Date.now() - sceneAt) / 1000),
      voiceOn: voiceOn(),
      watched: o.watched(),
    }
  }

  function focus(id: string | null): void {
    ringOff()
    if (!id || !KNOWN.has(id)) return
    if (id === 'voice') { ringAt(document.getElementById('voice')); return }
    ringAt(o.screen()?.element(id as Button) ?? null)
  }

  return {
    id: 'lesson',
    version: toolsJson.version,
    tools: TOOLS,
    lessonId: `lesson:${o.lesson.id}`,
    quickAsks: QUICK,
    snapshot: (): Snapshot => build() as unknown as Snapshot,
    // Ступень решает лестница: она нужна заданиям («найди Диму»), а вопросы
    // про экран и факты разбор отвечает сам, мимо неё.
    mode: (): Mode | null => null,
    focus,
    explain: (_call: ToolCall) => 'В уроке я ничего не меняю — только подсказываю',
    apply: async (): Promise<Applied> => ({ ok: false, undo: async () => undefined, why: 'Здесь я ничего не меняю — сделай сам, а я подскажу.' }),
    onSettled(cb) {
      settled.add(cb)
      return () => settled.delete(cb)
    },
    suggest: () => suggestAsks(build()),
    offline: (prompt, mode): LocalReply | null => localAnswer(build(), prompt, mode),
    direct: (prompt): LocalReply | null => {
      const s = build()
      // Задание экрана («где он прячется», «какой ответ») — ответ разбор знает
      // точно, и модель тут только теряла конкретику: «вот здесь — нажимай!»
      // без того, где. Ступени считаем сами, по числу просьб на этом экране.
      if (classify(prompt, s) === 'answer') {
        const mode: Mode = (['hint', 'explain', 'fix'] as const)[Math.min(taskAsks, 2)]!
        taskAsks++
        return answerHelp(s, mode)
      }
      return directAnswer(s, prompt)
    },
  }
}
