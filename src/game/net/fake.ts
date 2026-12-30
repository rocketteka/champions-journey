/**
 * Фальшивая комната: два игрока на одной странице, без сети.
 *
 * Нужна стенду (`stand.html`). Мультиплеер нельзя проверить, глядя в один
 * экран, а настоящая сеть на одном макбуке ничего не показывает: задержка
 * ноль, потерь нет. Здесь задержку и потери крутят ручкой, и видно, как игра
 * выглядит при ста миллисекундах и пяти процентах потерь — ещё до того, как
 * написана хоть одна строчка рукопожатия.
 *
 * Провод и присутствие сделаны теми же интерфейсами, что и настоящие
 * (`types.ts`): движок (`engine.ts`) не отличает стенд от комнаты в базе, и
 * всё, что отлажено здесь, работает там без правок.
 */

import type { Msg, PlayerInfo, Presence, Wire } from './types'

export interface FakeKnobs {
  /** Задержка доставки в одну сторону, мс. */
  latency: number
  /** Разброс задержки, мс: пакеты приходят неровно, как в жизни. */
  jitter: number
  /** Доля потерянных пакетов быстрого канала, 0..1. Надёжный канал не теряет. */
  loss: number
}

interface Member {
  readonly info: PlayerInfo
  readonly onMsg: Set<(from: string, msg: Msg) => void>
  readonly onLinked: Set<(ids: readonly string[]) => void>
  readonly onPeers: Set<(peers: readonly PlayerInfo[]) => void>
  readonly onScore: Set<(id: string, score: number) => void>
  score: number
  /** Соединён ли с остальными. Ручка «оборвать связь» на стенде. */
  online: boolean
}

export interface FakeHub {
  readonly knobs: FakeKnobs
  join(info: PlayerInfo): { presence: Presence; wire: Wire }
  /** Игрок вышел: остальные видят разрыв, как при закрытой вкладке. */
  leave(id: string): void
  /** Оборвать или вернуть провод, не выходя из комнаты. */
  setOnline(id: string, online: boolean): void
}

export function fakeHub(knobs: FakeKnobs = { latency: 40, jitter: 15, loss: 0 }): FakeHub {
  const members = new Map<string, Member>()

  const others = (id: string): PlayerInfo[] => [...members.values()].filter((m) => m.info.id !== id).map((m) => m.info)
  const linked = (id: string): string[] =>
    [...members.values()].filter((m) => m.info.id !== id && m.online && members.get(id)?.online).map((m) => m.info.id)

  const tellPeers = (): void => {
    for (const m of members.values()) for (const cb of m.onPeers) cb(others(m.info.id))
  }
  const tellLinked = (): void => {
    for (const m of members.values()) for (const cb of m.onLinked) cb(linked(m.info.id))
  }

  const deliver = (fn: () => void): void => {
    const wait = Math.max(0, knobs.latency + (Math.random() * 2 - 1) * knobs.jitter)
    setTimeout(fn, wait)
  }

  return {
    knobs,

    join(info) {
      const me: Member = {
        info,
        onMsg: new Set(),
        onLinked: new Set(),
        onPeers: new Set(),
        onScore: new Set(),
        score: 0,
        online: true,
      }
      members.set(info.id, me)
      // Остальные узнают о новичке не сразу: так же, как узнали бы из базы.
      deliver(() => {
        tellPeers()
        tellLinked()
      })

      const presence: Presence = {
        me: info,
        onPeers(cb) {
          me.onPeers.add(cb)
          cb(others(info.id))
          return () => me.onPeers.delete(cb)
        },
        postScore(score) {
          me.score = score
          deliver(() => {
            for (const m of members.values()) {
              if (m.info.id === info.id) continue
              for (const cb of m.onScore) cb(info.id, score)
            }
          })
        },
        onScore(cb) {
          me.onScore.add(cb)
          for (const m of members.values()) if (m.info.id !== info.id && m.score) cb(m.info.id, m.score)
          return () => me.onScore.delete(cb)
        },
        close() {
          me.onPeers.clear()
          me.onScore.clear()
        },
      }

      const wire: Wire = {
        send(to, msg, sure) {
          const target = members.get(to)
          if (!target || !target.online || !me.online) return
          if (!sure && Math.random() < knobs.loss) return
          deliver(() => {
            if (!target.online || !me.online) return
            for (const cb of target.onMsg) cb(info.id, msg)
          })
        },
        onMessage(cb) {
          me.onMsg.add(cb)
          return () => me.onMsg.delete(cb)
        },
        onLinked(cb) {
          me.onLinked.add(cb)
          cb(linked(info.id))
          return () => me.onLinked.delete(cb)
        },
        close() {
          me.onMsg.clear()
          me.onLinked.clear()
        },
      }

      return { presence, wire }
    },

    leave(id) {
      members.delete(id)
      deliver(() => {
        tellPeers()
        tellLinked()
      })
    },

    setOnline(id, online) {
      const m = members.get(id)
      if (!m) return
      m.online = online
      deliver(tellLinked)
    },
  }
}
