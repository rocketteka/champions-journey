import {
  PROGRESS_EVENT, markChampionChosen, progress, replaceProgress, setActiveChild,
  type Progress,
} from '../curriculum/progress'

/**
 * Прогресс урока, когда урок открыт внутри приложения на iOS.
 *
 * Там карта пути нативная, звёзды рисует она, и хранить их за стеклом WKWebView
 * было бы странно. Поэтому внутри приложения урок ничего не решает сам: при
 * открытии спрашивает, где ребёнок остановился, и досылает обратно то, что
 * прошёл. Владелец прогресса — `Core/Session.swift`.
 *
 * В браузере моста нет, и урок работает ровно как раньше — localStorage и своя
 * синхронизация с Firestore. Ветвления в самом уроке при этом не появилось:
 * он как звал `markStage`, так и зовёт.
 */

interface Handler {
  postMessage(message: unknown): Promise<unknown>
}

const bridge = (): Handler | undefined => window.webkit?.messageHandlers?.robolabProgress

export const hasNativeProgress = (): boolean => typeof bridge()?.postMessage === 'function'

/** Досылаем не чаще, чем раз в это время: шаг сборки меняется часто. */
const PUSH_DELAY = 600

let timer: ReturnType<typeof setTimeout> | null = null
let lastSent = ''
let starting: Promise<void> | null = null
let applying = false

async function push(): Promise<void> {
  if (applying) return
  const { lessons, champion } = progress()
  const snapshot = JSON.stringify({ lessons, champion })
  if (snapshot === lastSent) return
  try {
    await bridge()?.postMessage({ method: 'sync', lessons, champion })
    lastSent = snapshot
  } catch {
    // Keep the unsent snapshot eligible for the next flush.
  }
}

/**
 * Поднять мост. Зовётся один раз при открытии урока; вне приложения — пустышка.
 *
 * Ждём ответа нативной стороны прежде, чем показать урок: если начать рисовать
 * до него, ребёнок увидит несобранный урок и уже открытые части мигнут.
 */
async function load(): Promise<void> {
  try {
    const reply = (await bridge()!.postMessage({ method: 'load' })) as {
      lessons?: Progress['lessons']
      childId?: string
      champion?: string
    }
    applying = true
    // Свой ключ на ребёнка: на одном планшете учатся двое, и звёзды у них разные.
    if (reply?.childId) setActiveChild(reply.childId)
    if (reply?.lessons) {
      const next = { ...progress(), champion: reply.champion ?? progress().champion, lessons: reply.lessons }
      lastSent = JSON.stringify({ lessons: next.lessons, champion: next.champion })
      replaceProgress(next)
    }
    // Native profiles already have an avatar; do not repeat web onboarding.
    if (reply?.champion) markChampionChosen()
  } catch {
    // Мост не ответил — урок всё равно должен открыться и работать.
  } finally {
    applying = false
  }
}

/** Initialize once per page, including the home, school, and homework pages. */
export function startNativeProgress(): Promise<void> {
  if (!hasNativeProgress()) return Promise.resolve()
  return starting ??= initialize()
}

async function initialize(): Promise<void> {
  await load()

  addEventListener(PROGRESS_EVENT, () => {
    if (applying) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(push, PUSH_DELAY)
  })
  // Урок закрыли крестиком — последний шаг сборки не теряем.
  addEventListener('pagehide', push)
  // A native lesson or parent sheet can change progress without reloading home.
  addEventListener('robolab:resume', () => { void push().then(load) })
}

/** Finish sending the last step before the native lesson sheet is dismissed. */
export async function flushNativeProgress(): Promise<void> {
  if (timer) clearTimeout(timer)
  await push()
}
