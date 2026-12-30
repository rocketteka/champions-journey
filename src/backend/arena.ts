import {
  collection, deleteDoc, doc, getDoc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, Timestamp,
  updateDoc, where, type DocumentData, type FirestoreError,
} from 'firebase/firestore'
import { firestore } from './app'
import { initSession, onSession } from './session'
import type { Child } from './children'
import {
  CORE_VERSION, entryId, LEAGUE, parseChallengeDoc, parseEntryDoc,
  type Brain, type ChallengeParams, type ChallengeStatus, type DisciplineId, type Entry, type LeagueChallenge,
  type Reference, type Skin, type BlockId, type MapData, type MapMode, type Scoring,
} from '../../shared/arena/index'

/**
 * Лига в базе: задания и попытки.
 *
 * Схема — docs/FIREBASE.md, раздел «Арена». Всё живое: страницы подписываются
 * и получают документы уже разобранными (`parseChallengeDoc`, `parseEntryDoc`
 * из ядра), поэтому кривой документ везде выглядит одинаково — как
 * отсутствующий. Счёт клиент не пишет никогда: у попытки при отправке нет
 * такого поля, его ставит облачный судья (`functions/arena.js`), а правила
 * базы не дают ни дописать его, ни поправить.
 *
 * Отправка — транзакция: попытка одна на ребёнка (`uid_childId`), повторная
 * отправка — та же запись с `attempt + 1`. Пока судья смотрит прошлую,
 * новую не принимаем: иначе две версии одного мозга гонялись бы за одним
 * вердиктом.
 */

export interface LeagueTarget {
  readonly uid: string
  readonly childId: string
}

export const VISIBLE_STATUSES: readonly ChallengeStatus[] = ['scheduled', 'open', 'closed', 'judging', 'done']

/**
 * Мозг в документ: без прототипов и без `readonly`, ровно в форме ядра
 * (`v: 3`, датчик «где × что», действия списком). Один сериализатор на попытку и на проверочный
 * мозг задания, чтобы судья и правила базы читали одно и то же.
 */
function brainDoc(b: Brain): DocumentData {
  return { v: 3, rules: b.rules.map((r) => ({ when: { ...r.when }, do: r.do.map((a) => ({ ...a })) })) }
}

const challengeRef = (id: string) => doc(firestore(), 'arena', id)
const entriesRef = (cid: string) => collection(firestore(), 'arena', cid, 'entries')
const entryRef = (cid: string, eid: string) => doc(firestore(), 'arena', cid, 'entries', eid)

function warn(where: string, err: FirestoreError): void {
  console.warn(`лига: ${where}: ${err.code} ${err.message}`)
}

// ─────────────────────────────────────────────────────────────── чтение

/**
 * Все видимые детям задания, свежие сверху (по номеру недели). Админ видит
 * и черновики. Ошибка подписки (нет входа, нет сети до первого снимка) —
 * пустой список и предупреждение в консоли, страница живёт дальше.
 */
export function watchChallenges(
  cb: (list: LeagueChallenge[]) => void,
  opts: { drafts?: boolean; onError?: (err: FirestoreError) => void } = {},
): () => void {
  const base = collection(firestore(), 'arena')
  const q = opts.drafts ? query(base) : query(base, where('status', 'in', [...VISIBLE_STATUSES]))
  return onSnapshot(
    q,
    (snap) => {
      const list: LeagueChallenge[] = []
      for (const d of snap.docs) {
        const { challenge } = parseChallengeDoc(d.id, d.data())
        if (challenge) list.push(challenge)
      }
      list.sort((a, b) => b.week - a.week || a.id.localeCompare(b.id))
      cb(list)
    },
    (err) => {
      warn('список заданий', err)
      opts.onError?.(err)
      cb([])
    },
  )
}

/** Одно задание. `null` — нет, не читается или сломано; причины во втором аргументе. */
export function watchChallenge(id: string, cb: (c: LeagueChallenge | null, errors: string[]) => void): () => void {
  return onSnapshot(
    challengeRef(id),
    (snap) => {
      if (!snap.exists()) {
        cb(null, ['Задания нет'])
        return
      }
      const { challenge, errors } = parseChallengeDoc(snap.id, snap.data())
      cb(challenge, errors)
    },
    (err) => {
      warn(`задание ${id}`, err)
      cb(null, [err.code === 'permission-denied' ? 'Лигу видно после входа' : 'Нет связи'])
    },
  )
}

export async function fetchChallenge(id: string): Promise<LeagueChallenge | null> {
  const snap = await getDoc(challengeRef(id))
  if (!snap.exists()) return null
  return parseChallengeDoc(snap.id, snap.data()).challenge
}

/** Все попытки задания, в порядке отправки. Лобби само считает очередь и таблицу. */
export function watchEntries(cid: string, cb: (list: Entry[]) => void): () => void {
  return onSnapshot(
    entriesRef(cid),
    (snap) => {
      const list: Entry[] = []
      for (const d of snap.docs) {
        const e = parseEntryDoc(d.id, d.data())
        if (e) list.push(e)
      }
      list.sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0) || a.id.localeCompare(b.id))
      cb(list)
    },
    (err) => {
      warn(`попытки ${cid}`, err)
      cb([])
    },
  )
}

export function watchEntry(cid: string, eid: string, cb: (e: Entry | null) => void): () => void {
  return onSnapshot(
    entryRef(cid, eid),
    (snap) => cb(snap.exists() ? parseEntryDoc(snap.id, snap.data()) : null),
    (err) => {
      warn(`попытка ${eid}`, err)
      cb(null)
    },
  )
}

export async function fetchEntry(cid: string, eid: string): Promise<Entry | null> {
  const snap = await getDoc(entryRef(cid, eid))
  return snap.exists() ? parseEntryDoc(snap.id, snap.data()) : null
}

// ─────────────────────────────────────────────────────────────── отправка

export interface Submission {
  readonly name: string
  readonly skin: Skin
  readonly brain: Brain
}

export class SubmitError extends Error {
  constructor(
    readonly why: 'judging' | 'attempts' | 'closed' | 'denied' | 'offline',
    message: string,
  ) {
    super(message)
  }
}

/**
 * Отправить мозг в лигу. Возвращает номер попытки.
 *
 * Правила базы проверяют то же, что и мы здесь, но говорят «permission
 * denied» без причины; поэтому причины, которые можно узнать заранее,
 * узнаём заранее и объясняем по-русски.
 */
export async function submitEntry(cid: string, t: LeagueTarget, s: Submission): Promise<number> {
  const ref = entryRef(cid, entryId(t.uid, t.childId))
  const db = firestore()
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      const fields = {
        name: s.name,
        skin: { ...s.skin },
        brain: brainDoc(s.brain),
        status: 'queued',
        submittedAt: serverTimestamp(),
        core: CORE_VERSION,
      }
      if (!snap.exists()) {
        tx.set(ref, { uid: t.uid, childId: t.childId, attempt: 1, ...fields })
        return 1
      }
      const cur = parseEntryDoc(snap.id, snap.data())
      if (cur && (cur.status === 'queued' || cur.status === 'judging')) {
        throw new SubmitError('judging', 'Судья ещё смотрит прошлую попытку — подожди немного')
      }
      const attempt = (cur?.attempt ?? 0) + 1
      if (attempt > LEAGUE.maxAttempts) {
        throw new SubmitError('attempts', 'На этой неделе попытки кончились — последняя отправленная и пойдёт в зачёт')
      }
      tx.update(ref, { attempt, ...fields })
      return attempt
    })
  } catch (err) {
    if (err instanceof SubmitError) throw err
    const code = (err as { code?: string }).code ?? ''
    if (code === 'permission-denied') throw new SubmitError('denied', 'Приём закрыт или мозг не по правилам недели')
    if (code === 'unavailable' || code === 'deadline-exceeded') throw new SubmitError('offline', 'Нет связи — попробуй ещё раз, когда появится сеть')
    throw new SubmitError('denied', 'Не получилось отправить')
  }
}

// ─────────────────────────────────────────────────────────────── кто перед экраном

export type LeagueSession =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  /** Вошёл, но оплаты или ребёнка нет: отправлять некому. */
  | { kind: 'setup'; uid: string }
  | { kind: 'ready'; uid: string; child: Child; children: Child[]; admin: boolean }

/**
 * Сессия родителя в терминах лиги. Поднимает Firebase лениво, как и все
 * страницы: песочница и без входа работает целиком.
 */
export function watchLeagueSession(cb: (s: LeagueSession) => void): () => void {
  let adminFor: string | null = null
  let admin = false
  const stop = onSession((s) => {
    switch (s.kind) {
      case 'loading':
        cb({ kind: 'loading' })
        return
      case 'signed-out':
        cb({ kind: 'signed-out' })
        return
      case 'unapproved':
      case 'onboarding':
        cb({ kind: 'setup', uid: s.user.uid })
        return
      case 'ready': {
        const emit = (): void => cb({ kind: 'ready', uid: s.user.uid, child: s.child, children: s.children, admin })
        if (adminFor !== s.user.uid) {
          adminFor = s.user.uid
          admin = false
          void isAdmin(s.user.uid).then((yes) => {
            if (adminFor !== s.user.uid) return
            admin = yes
            if (yes) emit()
          })
        }
        emit()
        return
      }
    }
  })
  initSession()
  return stop
}

/** Существование `admins/{uid}` = админ. Чужому документ не читается — это и есть «нет». */
export async function isAdmin(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(firestore(), 'admins', uid))
    return snap.exists()
  } catch {
    return false
  }
}

// ─────────────────────────────────────────────────────────────── организатор

export interface ChallengeDraft {
  readonly title: string
  readonly blurb: string
  readonly discipline: DisciplineId
  readonly map: MapData
  readonly blocks: readonly BlockId[]
  readonly limits: { readonly maxRules: number }
  readonly scoring: Scoring
  readonly seed: number
  /** `fixed` — карта одна на всех; `random` — у каждого ребёнка своя, `map` только образец размера. */
  readonly mapMode: MapMode
  /** Настройки игры: секунды на парковке, столбики и разрывы случайной линии. */
  readonly params: ChallengeParams
  readonly week: number
  readonly opensAt: number | null
  readonly closesAt: number | null
}

function draftFields(d: Partial<ChallengeDraft>): DocumentData {
  const out: DocumentData = {}
  if (d.title !== undefined) out['title'] = d.title
  if (d.blurb !== undefined) out['blurb'] = d.blurb
  if (d.discipline !== undefined) out['discipline'] = d.discipline
  if (d.map !== undefined) out['map'] = [...d.map]
  if (d.blocks !== undefined) out['blocks'] = [...d.blocks]
  if (d.limits !== undefined) out['limits'] = { maxRules: d.limits.maxRules }
  if (d.scoring !== undefined) out['scoring'] = { ...d.scoring }
  if (d.seed !== undefined) out['seed'] = d.seed
  if (d.mapMode !== undefined) out['mapMode'] = d.mapMode
  if (d.params !== undefined) out['params'] = { ...d.params }
  if (d.week !== undefined) out['week'] = d.week
  if (d.opensAt !== undefined) out['opensAt'] = d.opensAt === null ? null : Timestamp.fromMillis(d.opensAt)
  if (d.closesAt !== undefined) out['closesAt'] = d.closesAt === null ? null : Timestamp.fromMillis(d.closesAt)
  return out
}

/** Новое задание — всегда черновик. Возвращает id. */
export async function createChallenge(d: ChallengeDraft): Promise<string> {
  const ref = doc(collection(firestore(), 'arena'))
  await setDoc(ref, {
    ...draftFields(d),
    status: 'draft',
    core: CORE_VERSION,
    reference: null,
    results: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

/**
 * Правка полей задания. Смена карты или блоков обесценивает эталон, поэтому
 * вызывающий обязан либо прислать новый `reference`, либо явно `null`.
 */
export async function updateChallenge(
  id: string,
  patch: Partial<ChallengeDraft> & { reference?: Reference | null },
): Promise<void> {
  const fields = draftFields(patch)
  if (patch.reference !== undefined) {
    fields['reference'] = patch.reference === null ? null : {
      brain: brainDoc(patch.reference.brain),
      score: patch.reference.score,
      ticks: patch.reference.ticks,
      finished: patch.reference.finished,
      stars: patch.reference.stars,
      core: patch.reference.core,
    }
    fields['core'] = CORE_VERSION
  }
  await updateDoc(challengeRef(id), { ...fields, updatedAt: serverTimestamp() })
}

/** Организатор двигает состояние руками: черновик → открыто → закрыто. Итоги считает функция. */
export async function setChallengeStatus(id: string, status: ChallengeStatus): Promise<void> {
  await updateDoc(challengeRef(id), { status, updatedAt: serverTimestamp() })
}

/** Удалять можно только черновик: правила базы не пустят остальное. */
export async function deleteChallenge(id: string): Promise<void> {
  await deleteDoc(challengeRef(id))
}

/** Вернуть попытку судье: после сбоя или после починки ядра. */
export async function requeueEntry(cid: string, eid: string): Promise<void> {
  await updateDoc(entryRef(cid, eid), { status: 'queued', judgeTries: 0, error: null })
}
