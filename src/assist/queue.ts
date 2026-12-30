import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, serverTimestamp, Timestamp,
  type DocumentData, type DocumentSnapshot,
} from 'firebase/firestore'
import { firestore } from '../backend/app'
import { type Ask, AssistError, type Exchange, type Mode, type Snapshot, type ToolCall } from './types'

/**
 * Очередь вопросов Бипу — в Firestore, как просьбы игровой мастерской.
 *
 * Здесь только то, что клиенту разрешено правилами: положить вопрос
 * (`queued`, без `say` и `calls`), подписаться на ответ, стереть свои
 * вопросы. Всё, что пишет воркер, отсюда не пишется и не может быть
 * записано.
 *
 * Документ живёт тридцать дней: `expiresAt` ставит клиент, стирает
 * TTL-политика Firestore (docs/FIREBASE.md, «что осталось сделать руками»).
 * Просьбы — недоделанное сырьё с текстом ребёнка и снимком его экрана;
 * держать их вечно незачем, а тридцати дней хватает разобрать жалобу.
 */

const TTL_DAYS = 30

/** Сколько ждать ответа. Дольше — честное «спроси ещё раз», а не полоса. */
export const WAIT_MS = 25_000

const asksRef = (uid: string) => collection(firestore(), 'users', uid, 'asks')

/**
 * Хвост «покажи это взрослому» у ответов, написанных до того, как взрослого
 * убрали из Бипа. Воркер так больше не пишет, но старые ответы лежат в базе.
 * То же самое и по той же причине делает `game/store.ts`.
 */
const OLD_ADULT = /\s*[—-]\s*(покажи|скажи) это взрослому\.?\s*$/i

const noAdult = (text: string | null): string | null =>
  text === null ? null : text.replace(OLD_ADULT, '.')

function toAsk(snap: DocumentSnapshot<DocumentData>): Ask {
  const d = snap.data() ?? {}
  return {
    id: snap.id,
    status: d.status ?? 'queued',
    say: noAdult(d.say ?? null),
    focus: d.focus ?? null,
    calls: Array.isArray(d.calls) ? (d.calls as ToolCall[]) : [],
    verdict: typeof d.verdict === 'string' && d.verdict ? d.verdict : null,
    error: noAdult(d.error ?? null),
    canRetry: d.canRetry !== false,
    grown: d.grown ?? null,
    dropped: d.dropped ?? 0,
    usage: d.usage ?? null,
    modelMs: d.modelMs ?? null,
    at: d.at,
    startedAt: d.startedAt,
    doneAt: d.doneAt,
  }
}

export interface AskInput {
  readonly childId: string | null
  readonly moduleId: string
  readonly moduleVersion: number
  readonly lessonId: string | null
  readonly mode: Mode
  readonly prompt: string
  readonly snapshot: Snapshot
  readonly history: readonly Exchange[]
}

/**
 * Положить вопрос. Возвращает id — по нему ждут ответа.
 *
 * Снимок режется по размеру здесь, а не на воркере: документ больше мегабайта
 * Firestore не примет вовсе, а 60 КБ — это уже больше, чем модели нужно.
 */
export async function sendAsk(uid: string, input: AskInput): Promise<string> {
  const snapshot = JSON.stringify(input.snapshot).length > 60_000 ? { truncated: true, ...shrink(input.snapshot) } : input.snapshot
  const ref = await addDoc(asksRef(uid), {
    childId: input.childId,
    moduleId: input.moduleId,
    moduleVersion: input.moduleVersion,
    lessonId: input.lessonId,
    mode: input.mode,
    prompt: input.prompt.slice(0, 1000),
    snapshot,
    history: input.history.slice(-3),
    status: 'queued',
    say: null,
    calls: null,
    error: null,
    at: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + TTL_DAYS * 86_400_000),
  }).catch(rethrow)
  return ref.id
}

/** Срезать длинные строки, если снимок не влез. Модуль обычно режет сам. */
function shrink(s: Snapshot): Snapshot {
  const out: Snapshot = {}
  for (const [k, v] of Object.entries(s)) {
    out[k] = typeof v === 'string' && v.length > 20_000 ? `${v.slice(0, 20_000)}\n…(обрезано)` : v
  }
  return out
}

/**
 * Дождаться ответа воркера. Подписка, а не опрос: ответ приедет в ту же
 * секунду, когда воркер его записал.
 */
export function waitAsk(uid: string, askId: string): Promise<Ask> {
  return new Promise<Ask>((resolve, reject) => {
    let stop: (() => void) | null = null
    let settled = false
    const finish = (fn: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      stop?.()
      fn()
    }
    const timer = setTimeout(
      () => finish(() => reject(new AssistError('Бип задумался и молчит. Спроси ещё раз.', true, 'нет ответа за отведённое время'))),
      WAIT_MS,
    )
    stop = onSnapshot(
      doc(asksRef(uid), askId),
      (snap) => {
        if (!snap.exists()) return finish(() => reject(new AssistError('Вопрос куда-то делся. Спроси ещё раз.')))
        const ask = toAsk(snap)
        if (ask.status === 'failed') finish(() => reject(new AssistError(ask.error ?? 'Что-то пошло не так', ask.canRetry, ask.grown)))
        if (ask.status === 'done') finish(() => resolve(ask))
      },
      (err) => finish(() => reject(rethrowValue(err))),
    )
  })
}

/** Стереть всю переписку с Бипом. Зовёт родитель из кабинета. */
export async function eraseAsks(uid: string): Promise<number> {
  const snap = await getDocs(asksRef(uid))
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)))
  return snap.size
}

/** Сколько раз Бип помогал сегодня. Из счётчика квоты, читать его родителю можно. */
export async function askedToday(uid: string): Promise<number> {
  const day = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)
  const snap = await getDoc(doc(firestore(), 'users', uid, 'quota', day)).catch(() => null)
  return snap?.exists() ? Number(snap.data()?.asks ?? 0) : 0
}

function rethrowValue(err: unknown): AssistError {
  const code = (err as { code?: string })?.code ?? ''
  if (code === 'permission-denied') return new AssistError('Бип сейчас не может ответить. Попробуй попозже.', false)
  if (code === 'unavailable') return new AssistError('Нет интернета. Бип сейчас не слышит.', true)
  return new AssistError('Не получилось спросить. Попробуй ещё раз.')
}

function rethrow(err: unknown): never {
  throw rethrowValue(err)
}
