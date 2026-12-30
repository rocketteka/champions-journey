import { doc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore'
import { firestore } from './app'
import { CURRENT_SEMESTER } from './config'
import {
  PROGRESS_EVENT, currentChild, progress, replaceProgress,
  type LessonProgress, type Progress,
} from '../curriculum/progress'

/**
 * Синхронизация прогресса ребёнка с облаком.
 *
 * Правило одно: локальный прогресс — источник правды, облако — копия. Ребёнок
 * не должен ждать сети, чтобы получить звезду.
 *
 * Слияние устроено так, что конфликтов не бывает вообще: части урока —
 * логическое ИЛИ, шаг сборки — максимум. Обе операции коммутативны,
 * ассоциативны и идемпотентны, поэтому порядок прихода не важен и «кто
 * последний, тот и прав» не случается. Ребёнок посмотрел ролик на планшете, а
 * собрал на ноутбуке — получит и то, и другое, в каком угодно порядке.
 *
 * Звезду можно только получить. Отнять её слиянием нельзя — по этой же причине
 * тут нет ни версий, ни таймстампов на поле.
 */

/** Как долго ждём после изменения, прежде чем писать в облако. */
const PUSH_DELAY = 2_000
/** Шаг сборки события не шлёт, поэтому досылаем ещё и по таймеру. */
const FLUSH_EVERY = 20_000

let stopRemote: Unsubscribe | null = null
let stopLocal: (() => void) | null = null
let pushTimer: ReturnType<typeof setTimeout> | null = null
let flushTimer: ReturnType<typeof setInterval> | null = null
/** Пока раскладываем присланное облаком, обратно не пишем: иначе эхо. */
let applying = false
let lastPushed = ''

const progressRef = (uid: string, childId: string) =>
  doc(firestore(), 'users', uid, 'children', childId, 'progress', CURRENT_SEMESTER)

/** ИЛИ по частям урока, максимум по шагу. */
function mergeLesson(a: LessonProgress = {}, b: LessonProgress = {}): LessonProgress {
  const merged: LessonProgress = {
    watch: a.watch || b.watch || undefined,
    build: a.build || b.build || undefined,
    code: a.code || b.code || undefined,
    step: Math.max(a.step ?? 0, b.step ?? 0) || undefined,
    homework: a.homework || b.homework || undefined,
  }
  // undefined в Firestore не пишется, а в localStorage занимает место зря.
  return Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined))
}

export function mergeProgress(local: Progress, remote: Partial<Progress>): Progress {
  const ids = new Set([...Object.keys(local.lessons), ...Object.keys(remote.lessons ?? {})])
  const lessons: Record<string, LessonProgress> = {}
  for (const id of ids) lessons[id] = mergeLesson(local.lessons[id], remote.lessons?.[id])
  return { champion: local.champion, lessons }
}

async function push(uid: string, childId: string): Promise<void> {
  if (applying) return
  const lessons = progress().lessons
  const snapshot = JSON.stringify(lessons)
  if (snapshot === lastPushed) return
  lastPushed = snapshot
  // merge: заводим документ первой же записью и не трогаем чужие поля.
  await setDoc(progressRef(uid, childId), { lessons, updatedAt: serverTimestamp() }, { merge: true })
}

/**
 * Включить синхронизацию для выбранного ребёнка.
 *
 * Зовётся после того, как ребёнок выбран: до этого писать некуда. Повторный
 * вызов переключает на другого ребёнка и снимает прошлые подписки.
 */
export function startSync(uid: string, childId: string): void {
  stopSync()

  stopRemote = onSnapshot(progressRef(uid, childId), (snap) => {
    if (currentChild() !== childId) return
    const remote = (snap.data() ?? {}) as Partial<Progress>
    const merged = mergeProgress(progress(), remote)
    applying = true
    try {
      replaceProgress(merged)
    } finally {
      applying = false
    }
    // Слияние могло добавить то, чего в облаке нет, — досылаем.
    void push(uid, childId)
  })

  const onChange = (): void => {
    if (applying) return
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void push(uid, childId), PUSH_DELAY)
  }
  addEventListener(PROGRESS_EVENT, onChange)

  const flush = (): void => void push(uid, childId)
  flushTimer = setInterval(flush, FLUSH_EVERY)
  // Планшет уносят из класса, вкладку закрывают — последний шаг не теряем.
  addEventListener('pagehide', flush)
  addEventListener('visibilitychange', flush)

  stopLocal = () => {
    removeEventListener(PROGRESS_EVENT, onChange)
    removeEventListener('pagehide', flush)
    removeEventListener('visibilitychange', flush)
  }
}

export function stopSync(): void {
  stopRemote?.()
  stopLocal?.()
  stopRemote = null
  stopLocal = null
  if (pushTimer) clearTimeout(pushTimer)
  if (flushTimer) clearInterval(flushTimer)
  pushTimer = null
  flushTimer = null
  lastPushed = ''
}
