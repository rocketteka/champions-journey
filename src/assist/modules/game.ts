import toolsJson from '../../../shared/assist/game.tools.json'
import type { Design, Game } from '../../game/types'
import type { Applied, AssistModule, Mode, Snapshot, ToolCall, ToolSpec } from '../types'

/**
 * Помощник в игровой мастерской.
 *
 * Правка игры словами уже есть и работает (`src/game/generate.ts`, очередь
 * `turns`, строитель на тридцать секунд). Помощник её не заменяет: он
 * отвечает словами за секунды — «почему герой не прыгает», «как сделать
 * врагов» — и, если ребёнок просит поменять, формулирует строителю точную
 * просьбу. Единственное действие модуля — `edit_game`, и применяется оно
 * через ту же `change()`, что и строка правок внизу разговора. Ничего, что
 * пишет за пределы текущей игры, у модуля нет — и не будет.
 *
 * Отмены здесь нет своей: правка едет через строителя, а у игры уже есть
 * версии и лента. Поэтому `undo` пустой, а кнопка «верни как было» не
 * показывается — `Applied.ok` со сразу «ушедшим» состоянием (`onSettled`).
 */

const TOOLS = toolsJson.tools as ToolSpec[]

const QUICK = ['Как в это играть?', 'Почему не работает?', 'Сделай попроще', 'Добавь что-нибудь']

/** Сколько кода уезжает в снимок. Больше модели читать незачем, а документ — не резиновый. */
const FILE_MAX = 14_000
const TOTAL_MAX = 40_000

export interface GameModuleOptions {
  readonly game: () => Game | null
  /** Последняя ошибка сборки, если игра не собралась. */
  readonly lastError: () => string | null
  /** Передать просьбу строителю: та же функция, что у строки правок. */
  readonly edit: (request: string) => Promise<void>
}

function designText(d: Design | null): string {
  if (!d) return ''
  return [
    `Название: ${d.title}`,
    `Герой: ${d.emoji} ${d.hero}`,
    `Цель: ${d.goal}`,
    `Управление: ${d.controls}`,
    `Мир: ${d.world}`,
    `Изюминка: ${d.twist}`,
    `Сложность: ${d.ramp}`,
  ].join('\n')
}

export function createGameModule(o: GameModuleOptions): AssistModule {
  const settled = new Set<() => void>()

  function snapshot(): Snapshot {
    const g = o.game()
    const files: Record<string, string> = {}
    let total = 0
    for (const [path, code] of Object.entries(g?.files ?? {})) {
      const cut = code.length > FILE_MAX ? `${code.slice(0, FILE_MAX)}\n// …(обрезано)` : code
      if (total + cut.length > TOTAL_MAX) break
      files[path] = cut
      total += cut.length
    }
    return {
      title: g?.title ?? '',
      design: designText(g?.design ?? null),
      files,
      lastError: o.lastError(),
    }
  }

  return {
    id: 'game',
    version: toolsJson.version,
    tools: TOOLS,
    lessonId: o.game()?.id ?? null,
    quickAsks: QUICK,
    snapshot,
    // Правка словами — основное действие мастерской, а не помощь в обход
    // задачи. Лестница здесь вырождается: ступень всегда третья.
    mode: (): Mode => 'fix',
    focus: () => undefined,
    explain: (call: ToolCall) => `Прошу строителя: ${String(call.args.request ?? '')}`,
    async apply(calls, step): Promise<Applied> {
      const call = calls[0]
      if (!call || call.tool !== 'edit_game') return { ok: false, undo: async () => undefined }
      await step(`Передаю строителю. Это займёт полминуты.`)
      void o.edit(String(call.args.request ?? ''))
      for (const cb of settled) cb()
      return { ok: true, undo: async () => undefined }
    },
    onSettled(cb) {
      settled.add(cb)
      return () => settled.delete(cb)
    },
  }
}
