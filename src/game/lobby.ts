/**
 * Лобби и партия: то, что видят оба ребёнка вокруг игры.
 *
 * Одна обвязка на две страницы. У хозяина (`game-main.ts`) она ложится
 * поверх его сцены, у друга (`play-main.ts`) — поверх его площадки, и
 * ведёт себя одинаково: кто пришёл, кто готов, счёт по ходу партии, кто
 * ушёл. Отличаются только права: хозяин зовёт и начинает, гость говорит
 * «готов».
 *
 * Здесь же собирается движок (`net/engine.ts`) из присутствия в Firestore и
 * провода WebRTC: лобби знает про комнату всё, а странице отдаёт готовый
 * движок, который остаётся подцепить к песочнице.
 */

import { SHARE_PLAY_ORIGIN } from '../backend/config'
import { avatarSvg } from '../curriculum/avatars'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { engine as makeEngine, type Engine } from './net/engine'
import {
  fetchIceServers, firestorePresence, firestoreSignaler, joinRoom, leaveRoom, MAX_PLAYERS, present,
  rtcWire, setReady, setStatus, watchPlayers, watchRoom, type Room, type RoomPlayer, type RtcWire,
} from './net'
import type { PlayerInfo } from './net/types'

export interface LobbyOptions {
  readonly roomId: string
  readonly role: 'host' | 'guest'
  readonly uid: string
  readonly childId: string
  readonly me: PlayerInfo
  /** Куда класть лобби: элемент поверх сцены. */
  readonly overlay: HTMLElement
  /** Полоса счёта над игрой. */
  readonly bar: HTMLElement
  /** Партия началась или перезапустилась: пересобрать игру и подцепить движок. */
  readonly onStart: (engine: Engine, room: Room) => void
  /** Комната закрылась: хозяин ушёл, партия окончена или её больше нет. */
  readonly onClosed: (why: 'host-left' | 'closed' | 'gone') => void
}

export interface Lobby {
  readonly engine: Engine | null
  /** Закончить: хозяин закрывает комнату, гость выходит. */
  leave(): Promise<void>
  close(): void
}

/** Сколько ждать провода, прежде чем честно сказать «на скорость». */
const LINK_WAIT_MS = 12_000

export function lobby(o: LobbyOptions): Lobby {
  const isHost = o.role === 'host'
  let room: Room | null = null
  let players: RoomPlayer[] = []
  let eng: Engine | null = null
  let wire: RtcWire | null = null
  let started = false
  let closed = false
  let joinedAt = 0
  /** Кого уже позвали проводом: `connect` на каждого гостя ровно один раз. */
  const invited = new Set<string>()
  const announced = new Set<string>()

  const stops: (() => void)[] = []

  // ─── движок ────────────────────────────────────────────────────────────────

  /**
   * Движок собирается, как только известна форма: у хозяина сразу, у гостя —
   * после того, как он записал себя в игроки. Провод нужен только общему миру
   * и ходам; гонке за очками хватает присутствия.
   */
  const build = (r: Room): void => {
    if (eng) return
    const presence = firestorePresence(o.roomId, o.me)
    if (r.shape !== 'score') {
      wire = rtcWire({
        me: o.me.id,
        isHost,
        signaler: firestoreSignaler(o.roomId, o.me.id, o.uid),
        iceServers: fetchIceServers,
      })
    }
    eng = makeEngine({ me: o.me, hostId: r.hostPlayerId, shape: r.shape, presence, wire })
    stops.push(eng.onChange(paintBar))
  }

  // ─── комната ───────────────────────────────────────────────────────────────

  stops.push(
    watchRoom(o.roomId, (r) => {
      if (closed) return
      if (!r) return finish('gone')
      const before = room
      room = r
      if (r.status === 'closed') return finish('closed')

      if (isHost) build(r)
      else if (!before) {
        // Гость входит один раз, после первого снимка: до него неизвестно,
        // жива ли комната, а писать себя в закрытую — лишний документ.
        joinRoom(o.roomId, { uid: o.uid, childId: o.childId, me: o.me })
          .then(() => {
            if (closed) return
            joinedAt = Date.now()
            build(r)
            paintLobby()
          })
          .catch((err) => {
            console.error(err)
            finish('gone')
          })
      }

      if (r.status === 'playing' && !started && eng) {
        started = true
        eng.start()
        o.overlay.hidden = true
        o.bar.hidden = false
        sfx('win')
        speak(isHost ? 'Играем вдвоём!' : 'Начинаем!')
        o.onStart(eng, r)
      }
      paintLobby()
      paintBar()
    }),
  )

  stops.push(
    watchPlayers(o.roomId, (list) => {
      if (closed) return
      players = list
      if (isHost && wire) {
        for (const p of list) {
          if (p.id === o.me.id || !present(p) || invited.has(p.id)) continue
          invited.add(p.id)
          wire.connect(p.id)
        }
      }
      for (const p of list) {
        if (p.id === o.me.id || announced.has(p.id) || !present(p)) continue
        announced.add(p.id)
        if (isHost) {
          sfx('ok')
          speak(`${p.name} пришёл!`)
        }
      }
      // Хозяин пропал — гостю здесь больше нечего делать. Полминуты тишины,
      // не меньше: планшет мог просто отойти от wi-fi на лестнице.
      if (!isHost && room) {
        const host = list.find((p) => p.id === room?.hostPlayerId)
        if (host && !present(host)) return finish('host-left')
      }
      paintLobby()
      paintBar()
    }),
  )

  const finish = (why: 'host-left' | 'closed' | 'gone'): void => {
    if (closed) return
    closed = true
    for (const s of stops) s()
    eng?.close()
    o.overlay.hidden = true
    o.bar.hidden = true
    o.onClosed(why)
  }

  // ─── лобби ─────────────────────────────────────────────────────────────────

  const link = (): string => (room ? `${SHARE_PLAY_ORIGIN}/play.html?g=${room.gameId}&r=${o.roomId}` : '')

  function playerCard(p: RoomPlayer | null): HTMLElement {
    const card = document.createElement('div')
    if (!p) {
      // Пустое место — серые человечки, а не эмодзи: эмодзи в хроме нет.
      card.className = 'lobby-player empty'
      card.innerHTML = `<span class="face">${Icon.friends}</span><b>Друг</b><i>ждём</i>`
      return card
    }
    const alive = present(p)
    card.className = `lobby-player ${p.ready && alive ? 'ready' : ''} ${alive ? '' : 'gone'}`.trim()
    const face = document.createElement('span')
    face.className = 'face'
    face.innerHTML = avatarSvg(p.champion, 1)
    const name = document.createElement('b')
    name.textContent = p.id === o.me.id ? 'Ты' : p.name
    const state = document.createElement('i')
    state.textContent = !alive ? 'ушёл' : p.ready ? 'готов' : 'думает'
    card.append(face, name, state)
    return card
  }

  function paintLobby(): void {
    if (closed || started || !room) return
    o.overlay.hidden = false
    o.overlay.replaceChildren()

    const card = document.createElement('div')
    card.className = 'lobby-card'

    const title = document.createElement('h3')
    title.textContent = isHost ? 'Позови друга' : `${room.emoji} ${room.title}`
    card.append(title)

    const alive = players.filter((p) => present(p))
    const guests = alive.filter((p) => p.id !== room?.hostPlayerId)

    if (isHost) {
      const hint = document.createElement('p')
      hint.textContent = 'Скажи другу этот код:'
      const code = document.createElement('div')
      code.className = 'lobby-code'
      code.textContent = room.code
      const or = document.createElement('p')
      or.textContent = 'или отправь ссылку'
      const row = document.createElement('div')
      row.className = 'lobby-link'
      const field = document.createElement('input')
      field.readOnly = true
      field.value = link()
      const copy = document.createElement('button')
      copy.className = 'icon-btn'
      copy.type = 'button'
      copy.title = 'Скопировать ссылку'
      copy.setAttribute('aria-label', 'Скопировать ссылку')
      copy.innerHTML = Icon.copy
      copy.addEventListener('click', () => {
        sfx('tap')
        navigator.clipboard?.writeText(link()).then(
          () => {
            copy.innerHTML = Icon.check
            copy.classList.add('on')
            speak('Ссылка скопирована')
          },
          () => field.select(),
        )
      })
      row.append(field, copy)
      card.append(hint, code, or, row)
    }

    const list = document.createElement('div')
    list.className = 'lobby-players'
    const meCard = players.find((p) => p.id === o.me.id)
    list.append(playerCard(meCard ?? null))
    for (const p of alive) if (p.id !== o.me.id) list.append(playerCard(p))
    if (guests.length === 0 && isHost) list.append(playerCard(null))
    card.append(list)

    const actions = document.createElement('div')
    actions.className = 'lobby-actions'

    if (isHost) {
      const go = document.createElement('button')
      go.className = 'btn primary huge'
      go.type = 'button'
      go.innerHTML = `${Icon.play}<span>Играть!</span>`
      go.addEventListener('click', () => {
        if (guests.length === 0) {
          sfx('nope')
          speak('Подожди друга: пусть введёт код или откроет ссылку.')
          return
        }
        if (guests.length >= MAX_PLAYERS) return
        sfx('tap')
        setStatus(o.roomId, 'playing').catch((err) => console.error(err))
      })
      actions.append(go)
    } else {
      const me = meCard
      const ready = document.createElement('button')
      ready.className = me?.ready ? 'btn huge' : 'btn primary huge'
      ready.type = 'button'
      ready.innerHTML = me?.ready ? `${Icon.check}<span>Готов!</span>` : `${Icon.check}<span>Я готов</span>`
      ready.addEventListener('click', () => {
        sfx('ok')
        setReady(o.roomId, o.me.id, !(me?.ready ?? false)).catch((err) => console.error(err))
      })
      actions.append(ready)
      const wait = document.createElement('p')
      wait.textContent = 'Ждём, когда хозяин нажмёт «Играть»'
      card.append(wait)
    }

    const out = document.createElement('button')
    out.className = 'btn'
    out.type = 'button'
    out.innerHTML = `${Icon.close}<span>${isHost ? 'Не сейчас' : 'Выйти'}</span>`
    out.addEventListener('click', () => {
      sfx('tap')
      void api.leave()
    })
    actions.append(out)

    card.append(actions)
    o.overlay.append(card)
  }

  // ─── полоса партии ─────────────────────────────────────────────────────────

  function paintBar(): void {
    if (closed || !started || !eng) return
    o.bar.hidden = false
    o.bar.replaceChildren()

    const chip = (p: PlayerInfo, score: number, cls: string): HTMLElement => {
      const el = document.createElement('span')
      el.className = `party-player ${cls}`.trim()
      const face = document.createElement('span')
      face.className = 'face'
      face.innerHTML = avatarSvg(p.champion, 1)
      const name = document.createElement('span')
      name.textContent = p.id === o.me.id ? 'Ты' : p.name
      const n = document.createElement('span')
      n.className = 'score'
      n.textContent = String(score)
      el.append(face, name, n)
      return el
    }

    o.bar.append(chip(o.me, eng.myScore(), 'me'))
    const peers = eng.peers()
    for (const p of peers) o.bar.append(chip(p, p.score, p.linked ? '' : 'off'))

    const note = document.createElement('span')
    note.className = 'party-note'
    const alive = players.filter((p) => p.id !== o.me.id && present(p))
    if (alive.length === 0) note.textContent = 'Друг вышел — играй дальше'
    else if (eng.shape === 'score') note.textContent = 'Кто больше очков?'
    else if (peers.some((p) => p.linked)) note.textContent = 'Вместе!'
    else if (Date.now() - Math.max(joinedAt, startedAt) > LINK_WAIT_MS) note.textContent = 'Играем на скорость: у вас разные поля'
    else note.textContent = 'Соединяю…'
    o.bar.append(note)

    const spacer = document.createElement('span')
    spacer.className = 'spacer'
    o.bar.append(spacer)

    const out = document.createElement('button')
    out.className = 'icon-btn'
    out.type = 'button'
    out.title = isHost ? 'Закончить игру вдвоём' : 'Выйти'
    out.setAttribute('aria-label', out.title)
    out.innerHTML = Icon.close
    out.addEventListener('click', () => {
      sfx('tap')
      void api.leave()
    })
    o.bar.append(out)
  }

  let startedAt = 0
  const barTimer = setInterval(() => {
    if (started && !startedAt) startedAt = Date.now()
    paintBar()
  }, 3000)
  stops.push(() => clearInterval(barTimer))

  const api: Lobby = {
    get engine() {
      return eng
    },
    async leave() {
      if (closed) return
      try {
        if (isHost) await setStatus(o.roomId, 'closed')
        else await leaveRoom(o.roomId, o.me.id)
      } finally {
        finish('closed')
      }
    },
    close() {
      finish('closed')
    },
  }
  return api
}
