import toolsJson from '../../../shared/assist/arena.tools.json'
import { checkCall } from '../../../shared/assist/validate'
import {
  applyCall, arenaSnapshot, directAnswer, explainCall, localAnswer, suggestAsks, validateBrain,
  type ArenaSnapshot, type BlockId, type Brain, type Challenge, type CondId, type LeagueInfo,
} from '../../../shared/arena/index'
import type { EditorSpot } from '../../arena/brain-editor'
import { ringAt, ringOff } from '../ring'
import type { Applied, AssistModule, LocalReply, Mode, Snapshot, ToolCall, ToolSpec } from '../types'

/**
 * Помощник на арене.
 *
 * Ребёнок собирает мозг робота из правил «когда → делай», смотрит заезд и
 * зовёт Бипа, когда робот не доехал, влетел в шипы, бьётся в стену — или
 * когда не понимает, как убрать блок. Бип не собирает мозг за него: на
 * первых двух ступенях он показывает пальцем и объясняет, на третьей
 * предлагает ОДНО действие из словаря (`shared/assist/arena.tools.json`) и
 * применяет его только после «да».
 *
 * Всё, что можно посчитать без модели, посчитано в ядре
 * (`shared/arena/assist/`): снимок с заездом текущего мозга, применение
 * вызовов, ответы без модели. Здесь — только склейка с редактором и
 * страницей: где взять мозг, куда показать кольцом, когда прятать отмену.
 *
 * ПОЧЕМУ ДЕЙСТВИЯ, А НЕ НОВЫЙ МОЗГ. Мозг — маленький JSON, и модель могла бы
 * вернуть его целиком. Но тогда на третьей ступени ребёнок получал бы
 * готовый мозг вместо своего, а это ровно то, чего заказчик просил не
 * делать. Действие «одно правило наверх» ребёнок видит, слышит и может
 * вернуть назад; переписанный мозг — нет.
 *
 * ПОЧЕМУ ИНДЕКСЫ, А НЕ ID ПРАВИЛ. У правил на арене нет id: мозг — просто
 * список, и редактор тоже адресует правила по номеру. Индекс из снимка
 * живёт ровно до следующей правки ребёнка: `apply` сверяет мозг с тем, что
 * видела модель, и на чужой мозг вызовы не кладёт.
 *
 * Отмена — снимок мозга до применения. Мозг на арене хранится в
 * `localStorage` и в редакторе; `setBrain` кладёт его обратно целиком.
 */

const TOOLS = toolsJson.tools as ToolSpec[]

const QUICK = ['Почему не доехал?', 'Как объехать стену?', 'Что не так с моими правилами?', 'С чего начать?']

export type ArenaButton = 'go' | 'send' | 'tracks'

export interface ArenaModuleOptions {
  /** Задание с уже разрешённой картой ребёнка (`challengeFor`, если карта случайная). */
  readonly challenge: () => Challenge
  readonly brain: () => Brain
  readonly setBrain: (b: Brain) => void
  /** Ребёнок видел заезд этого мозга на сцене: жал «Поехали» и мозг с тех пор не менял. */
  readonly watched: () => boolean
  /** Ошибки проверки мозга или холста, если есть. */
  readonly problems: () => string[]
  /** Подсветить правило на холсте; `null` — снять. */
  readonly highlight: (rule: number | null) => void
  /** Где на экране блок палитры, шапка, правило, холст — для кольца. */
  readonly locate: (spot: EditorSpot) => Element | null
  /** Кнопки страницы, на которые Бип показывает пальцем. */
  readonly button: (name: ArenaButton) => Element | null
  /** Сколько раз подряд ребёнок запускал этот же мозг, не меняя его. */
  readonly runsSinceEdit: () => number
  /** Турнир лиги, если страница стоит на нём. */
  readonly league: () => LeagueInfo | null
  /** Id турнира — в `lessonId`, не в снимок. */
  readonly leagueId: string | null
}

export interface ArenaAssistModule extends AssistModule {
  /**
   * Страница зовёт, когда мозг ушёл дальше: ребёнок сам поправил правило или
   * нажал «Поехали». После этого кнопка «верни как было» прячется.
   */
  settle(): void
}

const RULE_ID = /^rule-(\d+)$/
const PALETTE_ID = /^palette-(.+)$/
const HAT_ID = /^hat-(.+)$/

export function createArenaModule(o: ArenaModuleOptions): ArenaAssistModule {
  const settled = new Set<() => void>()

  /* Правки самого Бипа тоже дойдут до страницы через `setBrain` → `onChange`
   * → `settle()`; на время применения они глушатся флагом, как в блоках. */
  let applying = false

  /** Мозг, который видела модель в последнем снимке: чужому мозгу вызовы не достаются. */
  let asked = ''

  const lessonId = o.leagueId ? `arena:${o.leagueId}` : `arena:${o.challenge().id}`

  function build(): ArenaSnapshot {
    return arenaSnapshot({
      challenge: o.challenge(),
      brain: o.brain(),
      watched: o.watched(),
      problems: o.problems(),
      runsSinceEdit: o.runsSinceEdit(),
      league: o.league(),
    })
  }

  function snapshot(): Snapshot {
    const s = build()
    asked = JSON.stringify(s.brain.raw)
    return s as unknown as Snapshot
  }

  // ─── показать пальцем ──────────────────────────────────────────────────────

  /**
   * Куда показать: правило (подсветка плюс кольцо на шапке), блок палитры
   * (палитра сама прокрутится к нему), шапка по условию, кнопка страницы.
   * Незнакомое — ничего: кольцо в пустоту хуже, чем без кольца.
   */
  function focus(id: string | null): void {
    ringOff()
    if (!id) {
      o.highlight(null)
      return
    }
    const rule = RULE_ID.exec(id)
    if (rule) {
      const i = Number(rule[1])
      o.highlight(i)
      ringAt(o.locate({ kind: 'rule', index: i }))
      return
    }
    o.highlight(null)
    const palette = PALETTE_ID.exec(id)
    if (palette) {
      ringAt(o.locate({ kind: 'palette', block: palette[1] as BlockId | 'starter' }))
      return
    }
    const hat = HAT_ID.exec(id)
    if (hat) {
      ringAt(hat[1] === 'any' ? o.locate({ kind: 'canvas' }) : o.locate({ kind: 'hat', when: hat[1] as CondId }))
      return
    }
    if (id === 'go' || id === 'send' || id === 'tracks') ringAt(o.button(id))
  }

  // ─── применить ─────────────────────────────────────────────────────────────

  async function apply(calls: readonly ToolCall[], step: (text: string, focus?: string | null) => Promise<void>): Promise<Applied> {
    const before = o.brain()
    const undo = async (): Promise<void> => {
      applying = true
      try {
        o.setBrain(before)
        o.highlight(null)
        ringOff()
      } finally {
        applying = false
      }
    }

    // Ребёнок успел поправить мозг после ответа: индексы правил уже не про то,
    // что на экране, и «убрать правило 2» убрало бы не то.
    if (asked && JSON.stringify(before) !== asked) {
      return { ok: false, undo, why: 'Мозг уже поменялся с тех пор, как я смотрел. Спроси меня ещё раз.' }
    }

    applying = true
    try {
      let brain = before
      for (const call of calls) {
        const errors = checkCall(TOOLS, call)
        if (errors.length) throw new Error(errors.join('; '))
        const text = explainCall(brain, call)
        const next = applyCall(brain, call)
        const bad = validateBrain(next.brain, o.challenge())
        if (bad.length) throw new Error(bad.join('; '))
        brain = next.brain
        o.setBrain(brain)
        await step(text, next.at === null ? null : `rule-${next.at}`)
      }
      return { ok: true, undo }
    } catch (err) {
      console.warn('[бип] арена:', err)
      await undo()
      return { ok: false, undo }
    } finally {
      applying = false
    }
  }

  return {
    id: 'arena',
    version: toolsJson.version,
    tools: TOOLS,
    lessonId,
    quickAsks: QUICK,
    snapshot,
    // Лестница решает сама: показать → объяснить → починить.
    mode: (): Mode | null => null,
    focus,
    explain: (call) => explainCall(o.brain(), call),
    apply,
    onSettled(cb) {
      settled.add(cb)
      return () => settled.delete(cb)
    },
    settle() {
      if (applying) return
      for (const cb of settled) cb()
    },
    suggest: () => suggestAsks(build()),
    offline: (prompt, mode): LocalReply | null => localAnswer(build(), prompt, mode),
    direct: (prompt): LocalReply | null => directAnswer(build(), prompt),
  }
}
