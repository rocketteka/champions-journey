/**
 * Провод напрямую между браузерами: WebRTC DataChannel.
 *
 * Почему не база. У Realtime Database нет региона рядом с Казахстаном, и
 * двое детей за соседними партами гоняли бы каждое обновление позиции через
 * другой континент — четверть секунды туда-обратно. Прямое соединение между
 * теми же двумя устройствами — единицы миллисекунд. Общему миру нужны именно
 * они (docs/MULTIPLAYER.md, «Транспорт»).
 *
 * Каналов два. Быстрый открыт как `{ ordered: false, maxRetransmits: 0 }` и
 * ведёт себя как UDP: потерянный пакет с позицией не нужен, следующий придёт
 * через семьдесят миллисекунд, а надёжный канал в этот момент задержал бы
 * всю очередь. Надёжный — для хода и старта: их терять нельзя.
 *
 * Рукопожатие — два документа. Дожидаемся конца сбора кандидатов, и они
 * уезжают внутри самого `offer`; отдельных сообщений про кандидатов нет.
 * Платим полусекундой, которая проходит в лобби и потому невидима. Таймаут на
 * сбор три секунды: он иногда подвисает на неотвечающем STUN.
 *
 * Кто с кем. Звезда: гость соединяется только с ведущим, ведущий — с каждым
 * гостем. Через кого ходят сигналы, провод не знает: сигнальщик передан
 * снаружи, и в настоящей комнате это подколлекция в Firestore, а на стенде —
 * память той же страницы.
 */

import type { Msg, Wire } from './types'

export interface Signal {
  readonly from: string
  readonly to: string
  readonly kind: 'offer' | 'answer'
  /** SDP вместе с кандидатами, как есть. */
  readonly payload: string
}

export interface Signaler {
  send(signal: Signal): Promise<void>
  /** Сигналы, адресованные мне. */
  onSignal(cb: (signal: Signal) => void): () => void
  close(): void
}

export interface RtcWire extends Wire {
  /** Ведущий зовёт это на каждого нового гостя. Гость ждёт `offer`. */
  connect(peerId: string): void
  drop(peerId: string): void
}

export interface RtcOptions {
  readonly me: string
  readonly isHost: boolean
  readonly signaler: Signaler
  readonly iceServers: () => Promise<RTCIceServer[]>
}

/** Сколько ждать кандидатов, прежде чем отправить то, что есть. */
const GATHER_MS = 3000
/** Сколько ждать открытия канала после рукопожатия. Дальше — гонка за очками. */
const OPEN_MS = 12_000

/** Публичный STUN на случай, если свой список не приехал. */
export const DEFAULT_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]

/**
 * Список серверов — с нашего сервера, а не из бандла.
 *
 * STUN бесплатный и публичный, а вот TURN стоит денег за трафик, и его ключи
 * на страницу попадать не должны: ключ, уехавший в бандл, — это чужой трафик
 * за наш счёт. Функция выдаёт короткоживущие данные, страница знает только
 * путь. Не ответила — остаёмся с STUN.
 */
export async function fetchIceServers(): Promise<RTCIceServer[]> {
  try {
    // Пропуск родителя: список с TURN стоит денег, и раздавать его без входа
    // нельзя. Нет входа — функция ответит отказом, и мы останемся с STUN.
    const { auth } = await import('../../backend/app')
    const token = await auth().currentUser?.getIdToken().catch(() => null)
    const res = await fetch('/api/ice', token ? { headers: { authorization: `Bearer ${token}` } } : undefined)
    if (!res.ok) return DEFAULT_ICE
    const json = (await res.json()) as { iceServers?: RTCIceServer[] }
    return Array.isArray(json.iceServers) && json.iceServers.length > 0 ? json.iceServers : DEFAULT_ICE
  } catch {
    return DEFAULT_ICE
  }
}

interface Peer {
  readonly id: string
  readonly pc: RTCPeerConnection
  fast: RTCDataChannel | null
  sure: RTCDataChannel | null
  opened: boolean
  timer: ReturnType<typeof setTimeout> | null
}

export function rtcWire(o: RtcOptions): RtcWire {
  const peers = new Map<string, Peer>()
  const onMsg = new Set<(from: string, msg: Msg) => void>()
  const onLink = new Set<(ids: readonly string[]) => void>()

  const linked = (): string[] => [...peers.values()].filter((p) => p.opened).map((p) => p.id)
  const tellLinked = (): void => {
    const ids = linked()
    for (const cb of onLink) cb(ids)
  }

  /** Оба канала открыты — игрок в общем мире. Закрылся любой — выпал. */
  const check = (peer: Peer): void => {
    const open = peer.fast?.readyState === 'open' && peer.sure?.readyState === 'open'
    if (open === peer.opened) return
    peer.opened = open
    if (open && peer.timer) {
      clearTimeout(peer.timer)
      peer.timer = null
    }
    tellLinked()
  }

  const wireChannel = (peer: Peer, ch: RTCDataChannel): void => {
    ch.binaryType = 'arraybuffer'
    ch.onopen = () => check(peer)
    ch.onclose = () => check(peer)
    ch.onerror = () => check(peer)
    ch.onmessage = (e) => {
      let msg: Msg
      try {
        msg = JSON.parse(String(e.data)) as Msg
      } catch {
        return
      }
      if (!msg || typeof msg !== 'object' || typeof (msg as { k?: unknown }).k !== 'string') return
      for (const cb of onMsg) cb(peer.id, msg)
    }
  }

  const drop = (id: string): void => {
    const peer = peers.get(id)
    if (!peer) return
    peers.delete(id)
    if (peer.timer) clearTimeout(peer.timer)
    peer.fast?.close()
    peer.sure?.close()
    peer.pc.close()
    if (peer.opened) tellLinked()
  }

  const make = async (id: string): Promise<Peer> => {
    drop(id)
    const pc = new RTCPeerConnection({ iceServers: await o.iceServers() })
    const peer: Peer = { id, pc, fast: null, sure: null, opened: false, timer: null }
    peers.set(id, peer)
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        peer.opened = false
        tellLinked()
      }
    }
    // Не открылось за разумное время — этому гостю остаётся гонка за очками.
    // Соединение не рвём: оно может ещё дозвониться, и тогда он подключится.
    peer.timer = setTimeout(() => {
      peer.timer = null
      if (!peer.opened) tellLinked()
    }, OPEN_MS)
    return peer
  }

  /** Дождаться кандидатов, но не дольше трёх секунд. */
  const gathered = (pc: RTCPeerConnection): Promise<void> =>
    new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') return resolve()
      const timer = setTimeout(done, GATHER_MS)
      function done(): void {
        clearTimeout(timer)
        pc.removeEventListener('icegatheringstatechange', onChange)
        resolve()
      }
      function onChange(): void {
        if (pc.iceGatheringState === 'complete') done()
      }
      pc.addEventListener('icegatheringstatechange', onChange)
    })

  const offer = async (id: string): Promise<void> => {
    const peer = await make(id)
    peer.fast = peer.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 })
    peer.sure = peer.pc.createDataChannel('sure')
    wireChannel(peer, peer.fast)
    wireChannel(peer, peer.sure)
    await peer.pc.setLocalDescription(await peer.pc.createOffer())
    await gathered(peer.pc)
    const sdp = peer.pc.localDescription?.sdp
    if (!sdp || !peers.has(id)) return
    await o.signaler.send({ from: o.me, to: id, kind: 'offer', payload: sdp })
  }

  const answer = async (signal: Signal): Promise<void> => {
    const peer = await make(signal.from)
    peer.pc.ondatachannel = (e) => {
      if (e.channel.label === 'fast') peer.fast = e.channel
      else if (e.channel.label === 'sure') peer.sure = e.channel
      else return
      wireChannel(peer, e.channel)
    }
    await peer.pc.setRemoteDescription({ type: 'offer', sdp: signal.payload })
    await peer.pc.setLocalDescription(await peer.pc.createAnswer())
    await gathered(peer.pc)
    const sdp = peer.pc.localDescription?.sdp
    if (!sdp || !peers.has(signal.from)) return
    await o.signaler.send({ from: o.me, to: signal.from, kind: 'answer', payload: sdp })
  }

  const stopSignals = o.signaler.onSignal((signal) => {
    if (signal.to !== o.me) return
    if (signal.kind === 'offer' && !o.isHost) {
      answer(signal).catch((err) => console.error('рукопожатие не вышло:', err))
    } else if (signal.kind === 'answer' && o.isHost) {
      const peer = peers.get(signal.from)
      if (!peer || peer.pc.signalingState !== 'have-local-offer') return
      peer.pc.setRemoteDescription({ type: 'answer', sdp: signal.payload }).catch((err) => console.error('ответ не принялся:', err))
    }
  })

  return {
    connect(peerId) {
      if (!o.isHost || peers.has(peerId)) return
      offer(peerId).catch((err) => console.error('приглашение не ушло:', err))
    },
    drop,
    send(to, msg, sure) {
      const peer = peers.get(to)
      const ch = sure ? peer?.sure : peer?.fast
      if (!ch || ch.readyState !== 'open') return
      try {
        ch.send(JSON.stringify(msg))
      } catch {
        // Канал закрылся между проверкой и отправкой — следующий пакет не дойдёт
        // тоже, и `onclose` уже на подходе. Здесь ничего не делаем.
      }
    },
    onMessage(cb) {
      onMsg.add(cb)
      return () => onMsg.delete(cb)
    },
    onLinked(cb) {
      onLink.add(cb)
      cb(linked())
      return () => onLink.delete(cb)
    },
    close() {
      stopSignals()
      for (const id of [...peers.keys()]) drop(id)
      onMsg.clear()
      onLink.clear()
      o.signaler.close()
    },
  }
}

/**
 * Сигнальщик в памяти: обе стороны на одной странице.
 *
 * Для стенда в режиме «настоящий WebRTC»: рукопожатие проходит через память,
 * а пакеты — через настоящее соединение с самим собой. Это проверяет всё,
 * кроме сети между двумя машинами, и не требует ни входа, ни базы.
 */
export function memorySignalers(): { a: Signaler; b: Signaler } {
  const listeners = new Set<(s: Signal) => void>()
  const make = (): Signaler => {
    const mine = new Set<(s: Signal) => void>()
    return {
      async send(signal) {
        // Через макрозадачу: настоящий сигнал никогда не приходит синхронно,
        // и код, который на это рассчитывает, сломался бы в базе.
        setTimeout(() => {
          for (const cb of listeners) cb(signal)
        }, 0)
      },
      onSignal(cb) {
        listeners.add(cb)
        mine.add(cb)
        return () => {
          listeners.delete(cb)
          mine.delete(cb)
        }
      },
      close() {
        for (const cb of mine) listeners.delete(cb)
        mine.clear()
      },
    }
  }
  return { a: make(), b: make() }
}
