import { type Ask, AssistError, type ToolCall } from '../assist/types'
import type { AskInput } from '../assist/queue'

/**
 * Бип внутри приложения на iOS.
 *
 * В браузере вопрос — документ в Firestore, который страница пишет сама под
 * своей сессией (`assist/queue.ts`). Внутри приложения сессии у страницы нет:
 * вход держит нативная часть, а веб отдаётся по схеме `robolab://`. Поэтому
 * вопрос уходит мостом (`ios/RoboLab/AssistBridge.swift`): приложение пишет
 * документ от имени родителя, ждёт ответа воркера и возвращает его сюда в
 * том же виде, в каком страница читала бы документ.
 *
 * В браузере моста нет, и панель Бипа этого не замечает: ветвление одно, в
 * `widget.ts`, и оно про то, кто относит письмо, а не про то, что в нём.
 */

interface Handler {
  postMessage(message: unknown): Promise<unknown>
}

const bridge = (): Handler | undefined => window.webkit?.messageHandlers?.robolabAssist

/** Есть ли нативный мост: внутри приложения — да, в браузере — нет. */
export const hasNativeAssist = (): boolean => typeof bridge()?.postMessage === 'function'

interface Reply {
  readonly signedIn?: boolean
  readonly status?: 'done' | 'failed'
  readonly say?: string | null
  readonly focus?: string | null
  readonly calls?: readonly ToolCall[] | null
  readonly verdict?: string | null
  readonly error?: string | null
  readonly canRetry?: boolean
  readonly grown?: string | null
  readonly dropped?: number
  readonly usage?: Ask['usage']
  readonly modelMs?: number | null
}

/**
 * Своё ожидание поверх нативного. Приложение сдаётся через 25 секунд само
 * (`AssistBridge.waitSeconds`), но если ответ моста потерялся — страница
 * перезагрузилась под ним, приложение ушло в фон, — панель висела бы на
 * «Думаю…» без конца. С запасом на нативный таймер.
 */
const WAIT_MS = 30_000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`мост не ответил за ${ms} мс`)), ms)
    promise.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

/** Задать вопрос через приложение и дождаться ответа. Ошибки — словами для ребёнка, как в `queue.ts`. */
export async function nativeAsk(input: AskInput): Promise<Ask> {
  const handler = bridge()
  if (!handler) throw new AssistError('Не получилось спросить. Попробуй ещё раз.', true, 'моста Бипа нет')
  let reply: Reply
  try {
    reply = (await withTimeout(handler.postMessage({
      method: 'ask',
      childId: input.childId,
      moduleId: input.moduleId,
      moduleVersion: input.moduleVersion,
      lessonId: input.lessonId,
      mode: input.mode,
      prompt: input.prompt.slice(0, 1000),
      snapshot: input.snapshot,
      history: input.history.slice(-3),
    }), WAIT_MS)) as Reply
  } catch (err) {
    throw new AssistError('Не получилось спросить. Попробуй ещё раз.', true, String(err))
  }
  if (reply?.signedIn === false) {
    throw new AssistError('Я тебя сейчас не слышу. Попробуй попозже.', false, 'нет входа в приложении')
  }
  if (reply?.status === 'failed') {
    throw new AssistError(reply.error ?? 'Что-то пошло не так', reply.canRetry !== false, reply.grown ?? null)
  }
  return {
    id: 'native',
    status: 'done',
    say: reply?.say ?? null,
    focus: reply?.focus ?? null,
    calls: Array.isArray(reply?.calls) ? reply.calls : [],
    verdict: typeof reply?.verdict === 'string' && reply.verdict ? reply.verdict : null,
    error: null,
    canRetry: true,
    grown: reply?.grown ?? null,
    dropped: reply?.dropped ?? 0,
    usage: reply?.usage ?? null,
    modelMs: reply?.modelMs ?? null,
  }
}
