/**
 * Соединение комнаты с песочницей.
 *
 * Здесь сходятся три вещи, которые друг о друге не знают: провод (пакеты
 * между браузерами), присутствие (кто в комнате и у кого сколько очков) и
 * мост в песочницу (обвязка `room`). Движок переливает между ними и делает
 * всё, чего модель делать не должна: проверяет каждое сообщение, режет
 * лишние отправки, ведёт машину ходов и пересылает состояние гостей друг
 * другу через ведущего.
 *
 * Звезда, а не «каждый с каждым». Ведущий считает мир и он же — центр:
 * гость соединяется только с ним, а чужие состояния получает пересылкой. У
 * двух-четырёх игроков это одно соединение на гостя вместо трёх, а машина
 * ходов и снимок мира и так живут у ведущего.
 *
 * Гость, у которого провод так и не открылся, в игру не попадает — но
 * остаётся в комнате и в гонке за очками: она идёт через присутствие и
 * провода не требует. Это и есть «деградация до гонки», и здесь ей не нужно
 * ни строчки — она получается сама из того, что очки живут в другом слое.
 */

import type { Bridge } from '../sandbox'
import { LIMITS, type Msg, type PlayerInfo, type Presence, type Shape, type Wire } from './types'

export interface EngineOptions {
  readonly me: PlayerInfo
  readonly hostId: string
  readonly shape: Shape
  readonly presence: Presence
  /** Нет провода — нет общего мира и ходов, остаётся гонка за очками. */
  readonly wire: Wire | null
}

/** Что видно снаружи: для лобби, полосы счёта и фраз про уход. */
export interface PeerView extends PlayerInfo {
  readonly score: number
  /** Провод открыт, игрок в общем мире. В гонке за очками всегда true. */
  readonly linked: boolean
}

export interface Engine {
  readonly me: PlayerInfo
  readonly isHost: boolean
  readonly shape: Shape
  /** Подцепить свежую песочницу. Зовётся на каждый `mount`. */
  attach(bridge: Bridge): void
  /** Партия началась: игра получает `start` и второго игрока. */
  start(): void
  readonly started: boolean
  peers(): readonly PeerView[]
  myScore(): number
  onChange(cb: () => void): () => void
  close(): void
}

interface PeerState {
  readonly info: PlayerInfo
  score: number
  linked: boolean
  /** Уже объявлен игре через `join`. */
  inGame: boolean
}

/**
 * Не чаще N раз в секунду — окном, а не «по последнему». Лишнее молча
 * выбрасывается: обвязка сама шлёт свежее, и повтор через 50 мс привезёт
 * актуальное. Игра с ошибкой в цикле не должна заваливать канал.
 */
function gate(perSecond: number): () => boolean {
  let windowStart = 0
  let count = 0
  return () => {
    const now = Date.now()
    if (now - windowStart >= 1000) {
      windowStart = now
      count = 0
    }
    count += 1
    return count <= perSecond
  }
}

/**
 * Только простые данные и не больше, чем договорились.
 *
 * Пропускаем числа, строки, булевы, null и массивы с объектами из них —
 * глубиной до трёх. Функции, даты и всё, что не переживает JSON, отпадают.
 * Слишком длинное не режем, а выбрасываем: обрезанный JSON — это не
 * «немного меньше», а мусор.
 */
export function clean(value: unknown, maxBytes: number, reserved: readonly string[] = []): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const out = strip(value, 3) as Record<string, unknown>
  for (const key of reserved) delete out[key]
  const text = JSON.stringify(out)
  if (text.length > maxBytes) return null
  return out
}

function strip(value: unknown, depth: number): unknown {
  if (value === null) return null
  const t = typeof value
  if (t === 'number') return Number.isFinite(value as number) ? value : 0
  if (t === 'string') return (value as string).slice(0, 200)
  if (t === 'boolean') return value
  if (depth <= 0) return undefined
  if (Array.isArray(value)) {
    return value.slice(0, 200).map((v) => strip(v, depth - 1)).filter((v) => v !== undefined)
  }
  if (t === 'object') {
    const out: Record<string, unknown> = {}
    let n = 0
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (n++ >= 64) break
      const s = strip(v, depth - 1)
      if (s !== undefined) out[k.slice(0, 40)] = s
    }
    return out
  }
  return undefined
}

/** Поля, которые обвязка ставит сама. Игра их в состояние подложить не может. */
const RESERVED = ['id', 'name', 'champion', 'score']

export function engine(o: EngineOptions): Engine {
  const isHost = o.me.id === o.hostId
  const peers = new Map<string, PeerState>()
  const changed = new Set<() => void>()
  let bridge: Bridge | null = null
  let stopBridge: (() => void) | null = null
  let started = false
  let myScore = 0
  let holder: string | null = null
  /** Порядок ходов — порядок появления в общем мире. */
  const order: string[] = []

  const notify = (): void => {
    for (const cb of changed) cb()
  }

  /** Игрок считается «в игре», если ему есть чем играть в этой форме. */
  const belongs = (p: PeerState): boolean => (o.shape === 'score' ? true : p.linked)

  const post = (msg: Parameters<Bridge['post']>[0]): void => bridge?.post(msg)

  /** Свежий снимок для только что подцепленной песочницы. */
  const hello = (): void => {
    post({
      type: 'hello',
      me: o.me,
      isHost,
      shape: o.shape,
      peers: [...peers.values()].filter((p) => p.inGame).map((p) => p.info),
      started,
    })
    for (const p of peers.values()) if (p.inGame) post({ type: 'score', id: p.info.id, score: p.score })
    if (o.shape === 'turns') post({ type: 'turn', holder })
  }

  // ─── машина ходов ──────────────────────────────────────────────────────────

  /**
   * Ход держит ведущий, и только он его передаёт. Гость может сказать лишь
   * «я закончил», и то — когда ход его. Это снимает с модели целый класс
   * ошибок: забыла передать ход, пустила чужой, не заметила, что игрок ушёл.
   */
  const announceTurn = (): void => {
    post({ type: 'turn', holder })
    if (!o.wire) return
    for (const p of peers.values()) if (p.linked) o.wire.send(p.info.id, { k: 'turn', holder: holder ?? '' }, true)
  }

  const advance = (): void => {
    const ring = [o.me.id, ...order.filter((id) => peers.get(id)?.inGame)]
    const i = holder ? ring.indexOf(holder) : -1
    holder = ring[(i + 1) % ring.length] ?? o.me.id
    announceTurn()
  }

  // ─── провод ────────────────────────────────────────────────────────────────

  const onWire = (from: string, msg: Msg): void => {
    const peer = peers.get(from)
    if (!peer || !peer.linked) return
    switch (msg.k) {
      case 'state': {
        const s = clean(msg.s, LIMITS.stateBytes, RESERVED)
        if (!s) return
        post({ type: 'state', from, s })
        // Ведущий — центр звезды: чужое состояние доезжает до остальных гостей
        // через него. Гостю ничего пересылать некому.
        if (isHost && o.wire) {
          for (const other of peers.values()) {
            if (other.linked && other.info.id !== from) o.wire.send(other.info.id, { k: 'relay', from, s }, false)
          }
        }
        return
      }
      case 'relay': {
        if (isHost || from !== o.hostId) return
        const s = clean(msg.s, LIMITS.stateBytes, RESERVED)
        const who = peers.get(msg.from)
        if (!s || !who) return
        post({ type: 'state', from: msg.from, s })
        return
      }
      case 'world': {
        if (isHost || from !== o.hostId) return
        const w = clean(msg.w, LIMITS.worldBytes)
        if (w) post({ type: 'world', w })
        return
      }
      case 'turn':
        if (isHost || from !== o.hostId) return
        holder = msg.holder || null
        post({ type: 'turn', holder })
        return
      case 'turnEnd':
        if (!isHost || from !== holder) return
        advance()
        return
    }
  }

  const stopWireMsg = o.wire?.onMessage(onWire) ?? null
  const stopWireLink = o.wire?.onLinked((ids) => {
    const now = new Set(ids)
    for (const p of peers.values()) {
      const linked = now.has(p.info.id)
      if (linked === p.linked) continue
      p.linked = linked
      if (linked && !order.includes(p.info.id)) order.push(p.info.id)
      sync(p)
    }
    if (isHost && o.shape === 'turns' && started) {
      // Тот, чей ход, отвалился — ход переходит дальше, иначе партия встанет.
      if (holder && holder !== o.me.id && !peers.get(holder)?.inGame) advance()
      else announceTurn()
    }
    notify()
  }) ?? null

  /** Объявить или убрать игрока из игры, если его положение изменилось. */
  const sync = (p: PeerState): void => {
    const should = belongs(p)
    if (should && !p.inGame) {
      p.inGame = true
      post({ type: 'join', peer: p.info })
      post({ type: 'score', id: p.info.id, score: p.score })
    } else if (!should && p.inGame) {
      p.inGame = false
      post({ type: 'leave', id: p.info.id })
    }
  }

  // ─── присутствие ───────────────────────────────────────────────────────────

  const stopPeers = o.presence.onPeers((list) => {
    const ids = new Set(list.map((p) => p.id))
    for (const info of list) {
      if (peers.has(info.id)) continue
      const p: PeerState = { info, score: 0, linked: false, inGame: false }
      peers.set(info.id, p)
      sync(p)
    }
    for (const [id, p] of peers) {
      if (ids.has(id)) continue
      if (p.inGame) post({ type: 'leave', id })
      peers.delete(id)
      if (isHost && holder === id) advance()
    }
    notify()
  })

  const stopScores = o.presence.onScore((id, score) => {
    const p = peers.get(id)
    if (!p) return
    p.score = score
    if (p.inGame) post({ type: 'score', id, score })
    notify()
  })

  // ─── песочница ─────────────────────────────────────────────────────────────

  const sendGate = gate(LIMITS.sendsPerSecond)
  const worldGate = gate(LIMITS.sendsPerSecond)
  const scoreGate = gate(LIMITS.scoresPerSecond * 2)

  const onShell = (msg: Parameters<Parameters<Bridge['onMessage']>[0]>[0]): void => {
    switch (msg.type) {
      case 'send': {
        if (!o.wire || !sendGate()) return
        const s = clean(msg.s, LIMITS.stateBytes, RESERVED)
        if (!s) return
        if (isHost) {
          for (const p of peers.values()) if (p.linked) o.wire.send(p.info.id, { k: 'state', s }, false)
        } else if (peers.get(o.hostId)?.linked) {
          o.wire.send(o.hostId, { k: 'state', s }, false)
        }
        return
      }
      case 'world': {
        if (!isHost || !o.wire || !worldGate()) return
        const w = clean(msg.w, LIMITS.worldBytes)
        if (!w) return
        for (const p of peers.values()) if (p.linked) o.wire.send(p.info.id, { k: 'world', w }, false)
        return
      }
      case 'turnEnd':
        if (o.shape !== 'turns' || !started) return
        if (isHost) {
          if (holder === o.me.id) advance()
        } else if (o.wire && peers.get(o.hostId)?.linked) {
          o.wire.send(o.hostId, { k: 'turnEnd' }, true)
        }
        return
      case 'score': {
        const n = Math.round(Number(msg.score))
        if (!Number.isFinite(n) || n < 0 || !scoreGate()) return
        myScore = n
        o.presence.postScore(n)
        notify()
        return
      }
      case 'ready':
        return
    }
  }

  return {
    me: o.me,
    isHost,
    shape: o.shape,
    get started() {
      return started
    },
    attach(next) {
      stopBridge?.()
      bridge = next
      stopBridge = next.onMessage(onShell)
      hello()
    },
    start() {
      if (started) return
      started = true
      if (isHost && o.shape === 'turns') {
        holder = o.me.id
        announceTurn()
      }
      post({ type: 'start' })
      notify()
    },
    peers() {
      return [...peers.values()].map((p) => ({ ...p.info, score: p.score, linked: belongs(p) && p.inGame }))
    },
    myScore() {
      return myScore
    },
    onChange(cb) {
      changed.add(cb)
      return () => changed.delete(cb)
    },
    close() {
      stopBridge?.()
      stopWireMsg?.()
      stopWireLink?.()
      stopPeers()
      stopScores()
      o.wire?.close()
      o.presence.close()
      changed.clear()
    },
  }
}
