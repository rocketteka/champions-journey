/**
 * Комната в Firestore: одна партия здесь и сейчас.
 *
 * Здесь только редкое и важное: кто в комнате, готов ли, сколько очков, и
 * два документа рукопожатия. Всё частое идёт напрямую между браузерами
 * (`rtc.ts`) и в базу не попадает вовсе. Схема — docs/FIREBASE.md, решения
 * — docs/MULTIPLAYER.md.
 *
 * Игроки лежат подколлекцией, а не картой в документе комнаты: правило
 * тогда простое и точное — записать себя может каждый, записать другого —
 * никто. Файлы игры копируются в комнату при создании: правка игры посреди
 * партии не должна её ломать, а у двоих на одном поле обязана быть одна и
 * та же версия.
 *
 * Присутствия в Firestore нет, поэтому оно сделано руками: каждый игрок раз в
 * десять секунд отмечается в своём документе, и тот, кто молчит полминуты,
 * считается ушедшим. При закрытии вкладки ставится `left`, но полагаться
 * на это нельзя — вкладку закрывают и с разряженным планшетом.
 */

import {
  collection, deleteDoc, doc, getDoc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch,
  type DocumentData, type QueryDocumentSnapshot, type Timestamp,
} from 'firebase/firestore'
import { firestore } from '../../backend/app'
import type { Game, GameFiles } from '../types'
import { GameError } from '../types'
import type { Signal, Signaler } from './rtc'
import type { PlayerInfo, Presence, Shape } from './types'

export type RoomStatus = 'lobby' | 'playing' | 'closed'

export interface Room {
  readonly id: string
  readonly gameId: string
  readonly gameVersion: number
  readonly shape: Exclude<Shape, 'solo'>
  readonly hostUid: string
  readonly hostPlayerId: string
  readonly code: string
  readonly status: RoomStatus
  readonly title: string
  readonly emoji: string
  readonly files: GameFiles
  readonly expiresAt?: Timestamp
}

export interface RoomPlayer extends PlayerInfo {
  readonly uid: string
  readonly childId: string
  readonly ready: boolean
  readonly score: number
  readonly left: boolean
  readonly joinedAt?: Timestamp
  readonly seenAt?: Timestamp
}

/** Сколько живёт комната. Часы, не дни: партия двух детей — минуты. */
const ROOM_HOURS = 6
/** Раз в сколько отмечаться и через сколько молчания считать ушедшим. */
const HEARTBEAT_MS = 10_000
const GONE_MS = 30_000
/** Больше — нужен медиасервер; звезда на ведущем разумна до четырёх. */
export const MAX_PLAYERS = 4

const roomsRef = () => collection(firestore(), 'rooms')
const roomRef = (id: string) => doc(firestore(), 'rooms', id)
const playersRef = (id: string) => collection(firestore(), 'rooms', id, 'players')
const signalsRef = (id: string) => collection(firestore(), 'rooms', id, 'signals')
const codeRef = (code: string) => doc(firestore(), 'codes', code)

/** `uid + '_' + childId`: у ребёнка нет своего входа, но есть свой профиль. */
export const playerId = (uid: string, childId: string): string => `${uid}_${childId}`

// ─── короткий код ────────────────────────────────────────────────────────────

/**
 * Алфавит без похожих знаков: ни О и 0, ни З и 3, ни Ч и 4. Код говорят
 * вслух через парту и вбивают на планшете — каждая лишняя буква, которую
 * можно перепутать, это «не работает» в классе.
 */
const LETTERS = 'АБВГДЕЖИКЛМНПРСТУ'
const DIGITS = '256789'

export function makeCode(): string {
  const pick = (from: string): string => from[Math.floor(Math.random() * from.length)] ?? 'А'
  return pick(LETTERS) + pick(LETTERS) + pick(LETTERS) + pick(DIGITS) + pick(DIGITS)
}

/**
 * Что бы ни набрали — к виду кода.
 *
 * Латинские двойники переводим в кириллицу: планшет мог остаться в
 * английской раскладке, а «KOT42» и «КОТ42» на экране неразличимы.
 */
export function normalizeCode(raw: string): string {
  const latin = 'ABEKMHOPCTYX'
  const cyr = 'АВЕКМНОРСТУХ'
  return raw
    .toUpperCase()
    .replace(/\s+/g, '')
    .split('')
    .map((ch) => {
      const i = latin.indexOf(ch)
      return i >= 0 ? (cyr[i] ?? ch) : ch
    })
    .join('')
    .slice(0, 5)
}

// ─── чтение ──────────────────────────────────────────────────────────────────

function toRoom(snap: QueryDocumentSnapshot<DocumentData> | DocumentData, id: string): Room {
  const d = 'data' in snap && typeof snap.data === 'function' ? snap.data() : snap
  return {
    id,
    gameId: d.gameId,
    gameVersion: d.gameVersion ?? 0,
    shape: d.shape ?? 'score',
    hostUid: d.hostUid,
    hostPlayerId: d.hostPlayerId,
    code: d.code ?? '',
    status: d.status ?? 'lobby',
    title: d.title ?? 'Игра',
    emoji: d.emoji ?? '🎮',
    files: d.files ?? {},
    expiresAt: d.expiresAt,
  }
}

function toPlayer(snap: QueryDocumentSnapshot<DocumentData>): RoomPlayer {
  const d = snap.data()
  return {
    id: snap.id,
    uid: d.uid,
    childId: d.childId,
    name: d.name ?? 'Друг',
    champion: d.champion ?? 'bolt',
    ready: d.ready === true,
    score: d.score ?? 0,
    left: d.left === true,
    joinedAt: d.joinedAt,
    seenAt: d.seenAt,
  }
}

export function watchRoom(id: string, cb: (room: Room | null) => void): () => void {
  return onSnapshot(
    roomRef(id),
    (snap) => cb(snap.exists() ? toRoom(snap, snap.id) : null),
    (err) => {
      console.error('комната не читается:', err)
      cb(null)
    },
  )
}

/** Все, кто заходил, включая ушедших: лобби само решает, кого показывать. */
export function watchPlayers(id: string, cb: (players: RoomPlayer[]) => void): () => void {
  return onSnapshot(
    playersRef(id),
    (snap) => {
      const list = snap.docs.map(toPlayer)
      list.sort((a, b) => (a.joinedAt?.toMillis() ?? 0) - (b.joinedAt?.toMillis() ?? 0))
      cb(list)
    },
    (err) => {
      console.error('игроки не читаются:', err)
      cb([])
    },
  )
}

/**
 * Жив ли игрок: не ушёл и отмечался недавно.
 *
 * `seenAt` без значения — это запись в пути, а не молчание. Два планшета
 * одной семьи делят кэш Firestore, и чужая отметка «я здесь» приходит к
 * соседу раньше, чем сервер проставил время: поле на миг пустое. Считать
 * это «не отмечался с момента входа» значило бы выгонять брата из комнаты
 * через полминуты после начала — так и было.
 */
export function present(p: RoomPlayer, now = Date.now()): boolean {
  if (p.left) return false
  if (!p.seenAt) return true
  return now - p.seenAt.toMillis() < GONE_MS
}

export async function fetchRoom(id: string): Promise<Room> {
  const snap = await getDoc(roomRef(id)).catch(rethrow)
  if (!snap.exists()) throw new GameError('Эта комната уже закрылась', false)
  return toRoom(snap, snap.id)
}

export async function resolveCode(raw: string): Promise<string | null> {
  const code = normalizeCode(raw)
  if (code.length !== 5) return null
  const snap = await getDoc(codeRef(code)).catch(rethrow)
  if (!snap.exists()) return null
  const d = snap.data()
  const expires = (d.expiresAt as Timestamp | undefined)?.toMillis() ?? 0
  if (expires && expires < Date.now()) return null
  return (d.roomId as string) ?? null
}

// ─── записи ──────────────────────────────────────────────────────────────────

/**
 * Позвать друга: комната, код и я в игроках — одним батчем.
 *
 * Уникальность кода даёт документ `codes/{CODE}` в том же батче: коллизия
 * проваливает батч целиком, берём новый код и повторяем. Семнадцать букв в
 * кубе на тридцать шесть пар цифр — повтор случается раз в сотни тысяч.
 */
export async function createRoom(o: {
  uid: string
  childId: string
  me: PlayerInfo
  game: Game
}): Promise<{ roomId: string; code: string }> {
  if (o.game.shape === 'solo') throw new GameError('Эта игра пока только для одного', false)
  const expiresAt = new Date(Date.now() + ROOM_HOURS * 3600_000)

  for (let attempt = 0; attempt < 4; attempt++) {
    const room = doc(roomsRef())
    const code = makeCode()
    const batch = writeBatch(firestore())

    batch.set(room, {
      gameId: o.game.id,
      gameVersion: o.game.version,
      shape: o.game.shape,
      hostUid: o.uid,
      hostPlayerId: o.me.id,
      code,
      status: 'lobby',
      title: o.game.title,
      emoji: o.game.design?.emoji ?? '🎮',
      files: o.game.files,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      expiresAt,
    })
    batch.set(codeRef(code), { roomId: room.id, hostUid: o.uid, expiresAt })
    batch.set(doc(playersRef(room.id), o.me.id), {
      uid: o.uid,
      childId: o.childId,
      name: o.me.name,
      champion: o.me.champion,
      ready: true,
      score: 0,
      left: false,
      joinedAt: serverTimestamp(),
      seenAt: serverTimestamp(),
    })

    try {
      await batch.commit()
      return { roomId: room.id, code }
    } catch (err) {
      // Занятый код — единственная причина повторить. Остальное — наружу.
      const code2 = (err as { code?: string })?.code ?? ''
      if (code2 !== 'already-exists' && code2 !== 'permission-denied') rethrow(err)
      if (attempt === 3) rethrow(err)
    }
  }
  throw new GameError('Не получилось открыть комнату. Попробуй ещё раз.')
}

/** Войти в комнату: свой документ в игроках. Повторный вход — тот же документ. */
export async function joinRoom(roomId: string, o: { uid: string; childId: string; me: PlayerInfo }): Promise<void> {
  const batch = writeBatch(firestore())
  batch.set(doc(playersRef(roomId), o.me.id), {
    uid: o.uid,
    childId: o.childId,
    name: o.me.name,
    champion: o.me.champion,
    ready: false,
    score: 0,
    left: false,
    joinedAt: serverTimestamp(),
    seenAt: serverTimestamp(),
  })
  await batch.commit().catch(rethrow)
}

export async function setReady(roomId: string, me: string, ready: boolean): Promise<void> {
  await updateDoc(doc(playersRef(roomId), me), { ready, seenAt: serverTimestamp() }).catch(rethrow)
}

/** Только ведущий: лобби → партия → закрыто. */
export async function setStatus(roomId: string, status: RoomStatus): Promise<void> {
  await updateDoc(roomRef(roomId), { status, updatedAt: serverTimestamp() }).catch(rethrow)
}

/** Выйти. Документ остаётся: лобби покажет «ушёл», а не потеряет человека. */
export function leaveRoom(roomId: string, me: string): Promise<void> {
  return updateDoc(doc(playersRef(roomId), me), { left: true, seenAt: serverTimestamp() }).catch(() => {
    // Уход при закрытии вкладки — лучшее из возможного, не обещание.
  })
}

// ─── присутствие для движка ──────────────────────────────────────────────────

/**
 * Присутствие поверх подколлекции игроков.
 *
 * Очки живут здесь же, полем в документе игрока, и это единственный слой,
 * который нужен гонке за очками. Раз в секунду — это запись в базу, и чаще
 * обвязка всё равно не пришлёт.
 */
export function firestorePresence(roomId: string, me: PlayerInfo): Presence {
  const peerCbs = new Set<(peers: readonly PlayerInfo[]) => void>()
  const scoreCbs = new Set<(id: string, score: number) => void>()
  let players: RoomPlayer[] = []
  const scores = new Map<string, number>()

  const alive = (): PlayerInfo[] =>
    players.filter((p) => p.id !== me.id && present(p)).map((p) => ({ id: p.id, name: p.name, champion: p.champion }))

  const tell = (): void => {
    const list = alive()
    for (const cb of peerCbs) cb(list)
  }

  const stop = watchPlayers(roomId, (list) => {
    players = list
    for (const p of list) {
      if (p.id === me.id || scores.get(p.id) === p.score) continue
      scores.set(p.id, p.score)
      for (const cb of scoreCbs) cb(p.id, p.score)
    }
    tell()
  })

  // Отмечаемся сами и пересчитываем чужое молчание: снимков без записей не
  // бывает, и ушедший молча иначе висел бы в списке до следующей чьей-то записи.
  const beat = setInterval(() => {
    updateDoc(doc(playersRef(roomId), me.id), { seenAt: serverTimestamp() }).catch(() => {})
    tell()
  }, HEARTBEAT_MS)

  const onHide = (): void => {
    void leaveRoom(roomId, me.id)
  }
  window.addEventListener('pagehide', onHide)

  return {
    me,
    onPeers(cb) {
      peerCbs.add(cb)
      cb(alive())
      return () => peerCbs.delete(cb)
    },
    postScore(score) {
      updateDoc(doc(playersRef(roomId), me.id), { score, seenAt: serverTimestamp() }).catch(() => {})
    },
    onScore(cb) {
      scoreCbs.add(cb)
      for (const [id, score] of scores) cb(id, score)
      return () => scoreCbs.delete(cb)
    },
    close() {
      stop()
      clearInterval(beat)
      window.removeEventListener('pagehide', onHide)
      peerCbs.clear()
      scoreCbs.clear()
    },
  }
}

// ─── рукопожатие ─────────────────────────────────────────────────────────────

/**
 * Сигналы — документы, адресованные мне. Прочитал — удалил: они живут
 * секунды, и оставлять их до уборки незачем.
 */
export function firestoreSignaler(roomId: string, me: string, uid: string): Signaler {
  const cbs = new Set<(s: Signal) => void>()
  const seen = new Set<string>()

  const stop = onSnapshot(
    query(signalsRef(roomId), where('to', '==', me)),
    (snap) => {
      for (const change of snap.docChanges()) {
        if (change.type === 'removed' || seen.has(change.doc.id)) continue
        seen.add(change.doc.id)
        const d = change.doc.data()
        const signal: Signal = { from: d.from, to: d.to, kind: d.kind, payload: d.payload }
        for (const cb of cbs) cb(signal)
        deleteDoc(change.doc.ref).catch(() => {})
      }
    },
    (err) => console.error('сигналы не читаются:', err),
  )

  return {
    async send(signal) {
      await writeBatch(firestore())
        .set(doc(signalsRef(roomId)), { ...signal, uid, at: serverTimestamp() })
        .commit()
        .catch(rethrow)
    },
    onSignal(cb) {
      cbs.add(cb)
      return () => cbs.delete(cb)
    },
    close() {
      stop()
      cbs.clear()
    },
  }
}

function rethrow(err: unknown): never {
  const code = (err as { code?: string })?.code ?? ''
  // Не «войди в аккаунт»: вошедший ребёнок получает то же самое, когда
  // правила не пускают запись, и идти ему при этом некуда (см. `game/store.ts`).
  if (code === 'permission-denied') {
    console.warn('firestore отказал в записи:', err)
    throw new GameError('Комната сейчас не открывается. Это не из-за тебя.', false)
  }
  if (code === 'unavailable') throw new GameError('Нет связи. Проверь интернет и попробуй ещё раз.')
  throw new GameError('Не получилось. Попробуй ещё раз.')
}
