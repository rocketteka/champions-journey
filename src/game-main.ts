import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/game.css'
import './ui/party.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { coach, coachOnce, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { bipArt, mascot, MASCOT_CSS } from './ui/mascot'
import { mountNav } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'
import { avatarSvg } from './curriculum/avatars'
import { championStage, currentChild, progress } from './curriculum/progress'

import type { Dino } from './game/dino'
import { editGame, fixGame, pending, waitTurn, type Made } from './game/generate'
import { IDEAS, type Idea } from './game/ideas'
import { sandbox, type Sandbox } from './game/sandbox'
import { PLAY_ORIGIN } from './backend/config'
import { lobby, type Lobby } from './game/lobby'
import { createRoom, playerId, type PlayerInfo, type Room } from './game/net'
import type { Engine } from './game/net/engine'
import {
  askTurn, author, createGame, publish, remove, rename, saveFiles, setVisibility, unpublish,
  watchGame, watchGames, watchTurns, type Author,
} from './game/store'
import { devFail, devNote } from './game/devlog'
import {
  type Design, type Game, GameError, type GameFiles, type Progress, type Source, type Stage, type Turn,
} from './game/types'
import { canListen, listen } from './game/voice'
import { mountAssist, type AssistHandle } from './assist'
import { createGameModule } from './assist/modules/game'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Игровая мастерская: ребёнок делает свою игру словами.
 *
 * Экранов три, и переключаются они показом одной секции из трёх — как в
 * мастерской моделей. Роутера нет по той же причине: страница помещается в
 * один файл, и лишний слой навигации здесь нечем оправдать.
 *
 *   витрина -> что сделать -> рабочий стол
 *
 * Рабочий стол — это две колонки. Слева разговор: справа в нём ребёнок (его
 * герой с карты пути и жёлтый пузырь), слева Бип — что делает и что вышло.
 * Справа игра: сначала Дино, пока модель пишет, потом его собственная.
 *
 * Всё, что здесь показывается, приходит из Firestore по подписке: игра,
 * её просьбы, их статусы. Страница ничего не считает сама и ничего не
 * помнит между открытиями — закрыл планшет посреди работы, открыл ноутбук,
 * и разговор на том же месте, а игра либо дописалась, либо дописывается.
 * Как это устроено на сервере — docs/GAME-MODULE.md.
 */

const style = document.createElement('style')
style.textContent = BRAND_CSS + MASCOT_CSS
document.head.append(style)

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const els = {
  logo: $('logo'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),

  shelf: $('shelf'),
  new: $<HTMLButtonElement>('new'),
  join: $<HTMLAnchorElement>('join'),
  toCatalog: $<HTMLAnchorElement>('to-catalog'),
  mineTitle: $('mine-title'),
  mine: $('mine'),
  ideas: $('ideas'),

  gate: $('gate'),
  gateMascot: $('gate-mascot'),

  ask: $('ask'),
  askBack: $<HTMLButtonElement>('ask-back'),
  askText: $<HTMLTextAreaElement>('ask-text'),
  askMic: $<HTMLButtonElement>('ask-mic'),
  askGo: $<HTMLButtonElement>('ask-go'),

  ideaSheet: $('idea-sheet'),
  ideaImg: $<HTMLImageElement>('idea-img'),
  ideaFace: $('idea-face'),
  ideaTitle: $('idea-title'),
  ideaClose: $<HTMLButtonElement>('idea-close'),
  back: $<HTMLButtonElement>('back'),
  ideaNo: $<HTMLButtonElement>('idea-no'),
  ideaYes: $<HTMLButtonElement>('idea-yes'),

  desk: $('desk'),
  sideBack: $<HTMLButtonElement>('side-back'),
  sideTitle: $<HTMLHeadingElement>('side-title'),
  sideDrop: $<HTMLButtonElement>('side-drop'),
  sideClose: $<HTMLButtonElement>('side-close'),
  feed: $('feed'),
  feedPeek: $<HTMLButtonElement>('feed-peek'),
  peekFace: $('peek-face'),
  peekText: $('peek-text'),
  peekArrow: $('peek-arrow'),
  sayText: $<HTMLInputElement>('say-text'),
  sayMic: $<HTMLButtonElement>('say-mic'),
  sayGo: $<HTMLButtonElement>('say-go'),

  tabPlay: $<HTMLButtonElement>('tab-play'),
  tabCode: $<HTMLButtonElement>('tab-code'),
  restart: $<HTMLButtonElement>('restart'),
  invite: $<HTMLButtonElement>('invite'),
  share: $<HTMLButtonElement>('share'),
  lobby: $('lobby'),
  party: $('party'),
  sayRow: $('say-row'),
  sayNote: $('say-note'),
  frame: $('frame'),
  code: $('code'),
  codeFiles: $('code-files'),
  codeEditor: $('code-editor'),

  blank: $('blank'),
  blankMascot: $('blank-mascot'),
  blankTitle: $('blank-title'),
  blankText: $('blank-text'),
  blankGo: $<HTMLButtonElement>('blank-go'),

  wait: $('wait'),
  waitMascot: $('wait-mascot'),
  waitTitle: $('wait-title'),
  waitText: $('wait-text'),
  waitBar: $('wait-bar'),
  waitPlayBtn: $<HTMLButtonElement>('wait-play-btn'),
  waitPlay: $('wait-play'),
}

// ─── шапка ───────────────────────────────────────────────────────────────────

els.logo.innerHTML = LOGO
els.help.innerHTML = Icon.help
els.new.innerHTML = `${Icon.spark}<span>Сделать игру</span>`
els.join.innerHTML = `${Icon.friends}<span>У меня есть код от друга</span>`
els.join.href = `${PLAY_ORIGIN}/play.html`
els.toCatalog.innerHTML = `${Icon.grid}<span>Игры других ребят</span>`
els.askGo.innerHTML = `${Icon.spark}<span>Сделай!</span>`
els.askBack.innerHTML = Icon.close
els.askMic.innerHTML = Icon.mic
els.sideBack.innerHTML = Icon.prev
els.sideDrop.innerHTML = Icon.close
// Не крестик: рядом стоит «удалить игру» с тем же крестиком, и два одинаковых
// круга подряд — это лотерея, в которой проигрыш стоит игры.
els.sideClose.innerHTML = Icon.down
els.peekArrow.innerHTML = Icon.up
els.sayMic.innerHTML = Icon.mic
els.sayGo.innerHTML = Icon.spark
els.restart.innerHTML = Icon.replay
els.invite.innerHTML = `${Icon.friends}<span>Позвать друга</span>`
els.waitPlayBtn.innerHTML = `${Icon.play}<span>Поиграть, пока жду</span>`
// На заставках Бип крупный, пластилиновый: он здесь персонаж, а не значок.
els.gateMascot.innerHTML = bipArt('wave')
els.themeSlot.append(themeButton())
mountNav('game')

function paintVoice(): void {
  els.voice.innerHTML = voiceOn() ? Icon.sound : Icon.mute
  els.voice.classList.toggle('on', voiceOn())
}
if (!speechSupported()) els.voice.hidden = true
paintVoice()
els.voice.addEventListener('click', () => {
  setVoiceOn(!voiceOn())
  paintVoice()
  sfx('tap')
})

// Микрофона нет — прячем обе кнопки целиком. Гасить нельзя: погашенная кнопка
// выглядит сломанной, а здесь она просто не существует на этой машине.
if (!canListen()) {
  els.askMic.hidden = true
  els.sayMic.hidden = true
}

// ─── экраны ──────────────────────────────────────────────────────────────────

type Screen = 'shelf' | 'gate' | 'ask' | 'desk'

function show(screen: Screen): void {
  els.shelf.hidden = screen !== 'shelf'
  els.gate.hidden = screen !== 'gate'
  els.ask.hidden = screen !== 'ask'
  els.desk.hidden = screen !== 'desk'
  // Стол — экран полного внимания: навигация между местами прячется, выход
  // один — «назад» в левой колонке (theme.css, `body.focus`).
  document.body.classList.toggle('focus', screen === 'desk')
  els.back.hidden = screen !== 'desk' && screen !== 'ask'
  if (screen !== 'desk') chat(false)
}

/**
 * Лента на телефоне — лист поверх игры (`#desk.chat`, game.css).
 *
 * На широком экране класс ничего не меняет: лента и так рядом с игрой.
 * Ставить и снимать его можно всегда, проверять ширину незачем.
 */
function chat(open: boolean): void {
  els.desk.classList.toggle('chat', open)
  if (open) els.feed.scrollTop = els.feed.scrollHeight
}

els.feedPeek.addEventListener('click', () => {
  sfx('tap')
  chat(true)
})
els.sideClose.addEventListener('click', () => {
  sfx('tap')
  chat(false)
})
// Нажатие мимо листа — по затемнённой игре — тоже сворачивает: затемнение
// рисует `#desk.chat::before`, и попадает такое нажатие в сам `#desk`.
els.desk.addEventListener('click', (e) => {
  if (e.target === els.desk) chat(false)
})

/**
 * Одна строка о последнем ответе Бипа — для полоски над строкой правок.
 * Текст пузыря целиком не годится: у живого ответа внутри четыре шага и
 * замысел, и их textContent — каша.
 */
function peek(mood: Parameters<typeof mascot>[0], text: string): void {
  els.peekFace.innerHTML = mascot(mood)
  els.peekText.textContent = text
}

// ─── кто перед экраном ───────────────────────────────────────────────────────

/**
 * Родитель, который вошёл, и ребёнок, которого выбрали.
 *
 * Без входа мастерская не работает вовсе: игра живёт в Firestore, и класть
 * её некуда. Это не прихоть — ради того, чтобы игра ждала ребёнка на любом
 * устройстве, она и переехала в облако. Ребёнку это объясняется отдельным
 * экраном (`#gate`), и объясняется как дверь, а не как просьба кого-то
 * позвать: «здесь нужен вход», кнопка ведёт в кабинет.
 *
 * Firebase грузится динамически, как и в `make/api.ts`: витрина обязана
 * открываться быстро, и платить за это всем SDK она не должна.
 */
let uid: string | null = null

/** Герой ребёнка для пузырей разговора. Из локального прогресса, как на карте. */
function heroFace(): string {
  return avatarSvg(progress().champion, championStage())
}

async function signedIn(): Promise<string | null> {
  try {
    const { currentUser } = await import('./backend/auth')
    const user = await currentUser()
    return user?.uid ?? null
  } catch (err) {
    console.error(err)
    return null
  }
}

// ─── витрина ─────────────────────────────────────────────────────────────────

/**
 * Цвет обложки выводим из id, а не храним.
 *
 * Одна и та же игра всегда одного цвета, соседние — разного, и в базе для
 * этого ничего не лежит. Хранимое поле пришлось бы придумывать при создании,
 * возить при синхронизации и чинить у тех, у кого его нет.
 */
const COVERS = ['#16a34a', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6'] as const

function coverOf(id: string): string {
  let sum = 0
  for (const ch of id) sum += ch.charCodeAt(0)
  return COVERS[sum % COVERS.length] ?? COVERS[0]
}

interface TileOptions {
  readonly cover?: string
  /** Игра на двоих: значок на обложке. */
  readonly together?: boolean
  /** Игра выложена в каталог: второй значок, с другой стороны обложки. */
  readonly published?: boolean
  /**
   * Пластилиновая картинка на обложку (`/art/game-<id>.png`). Если файла
   * ещё нет — на её место встаёт `face`: набор дорисовывается, и плитка не
   * должна ждать его пустой.
   */
  readonly art?: string
  readonly face: string
  readonly title: string
  readonly sub: string
  readonly onClick: () => void
}

function tile(o: TileOptions): HTMLButtonElement {
  const card = document.createElement('button')
  card.className = 'game-card'
  card.type = 'button'

  const cover = document.createElement('div')
  cover.className = o.cover ? 'game-cover' : 'game-cover idea-cover'
  if (o.cover) cover.style.background = o.cover
  if (o.art) {
    const art = document.createElement('img')
    art.className = 'cover-art'
    art.src = o.art
    art.alt = ''
    art.draggable = false
    const face = document.createElement('span')
    face.className = 'cover-face'
    face.textContent = o.face
    face.hidden = true
    art.addEventListener('error', () => {
      art.remove()
      face.hidden = false
    })
    cover.append(art, face)
  } else {
    cover.textContent = o.face
  }
  if (o.together) {
    const badge = document.createElement('span')
    badge.className = 'shape'
    badge.innerHTML = Icon.friends
    badge.title = 'Можно играть вдвоём'
    cover.append(badge)
  }
  if (o.published) {
    const badge = document.createElement('span')
    badge.className = 'out'
    badge.innerHTML = Icon.grid
    badge.title = 'Эту игру видят все ребята'
    cover.append(badge)
  }

  const meta = document.createElement('div')
  meta.className = 'game-meta'
  const name = document.createElement('b')
  name.textContent = o.title
  const sub = document.createElement('i')
  sub.textContent = o.sub
  meta.append(name, sub)

  card.append(cover, meta)
  card.addEventListener('click', o.onClick)
  return card
}

/** Когда правили: «сегодня», «вчера», иначе дата. Так ребёнку понятнее числа. */
function when(at: number): string {
  const days = Math.floor((Date.now() - at) / 86_400_000)
  if (days <= 0) return 'сегодня'
  if (days === 1) return 'вчера'
  return new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

/** Подпись под игрой: что с ней сейчас. Пишется — так и говорим. */
function tileSub(g: Game): string {
  if (g.status === 'queued' || g.status === 'working') return 'пишется…'
  if (g.status === 'failed') return 'не вышло — попробуй ещё'
  return when(g.updatedAt?.toMillis() ?? Date.now())
}

let mine: Game[] = []

function renderShelf(): void {
  els.mine.replaceChildren()
  els.mine.hidden = mine.length === 0
  els.mineTitle.hidden = mine.length === 0

  for (const g of mine) {
    els.mine.append(
      tile({
        cover: coverOf(g.id),
        together: g.shape !== 'solo',
        published: g.visibility === 'public',
        face: g.design?.emoji || g.title.trim().charAt(0).toUpperCase() || '?',
        title: g.title || 'Новая игра',
        sub: tileSub(g),
        onClick: () => {
          sfx('tap')
          void open(g.id)
        },
      }),
    )
  }

  els.ideas.replaceChildren()
  for (const idea of IDEAS) {
    els.ideas.append(
      tile({
        art: `/art/game-${idea.id}.png`,
        face: idea.emoji,
        title: idea.title,
        sub: 'нажми — сделаю',
        onClick: () => {
          sfx('tap')
          askIdea(idea)
        },
      }),
    )
  }
}

renderShelf()

// ─── идея: сначала спросить ──────────────────────────────────────────────────

let pickedIdea: Idea | null = null

els.ideaClose.innerHTML = Icon.close
els.ideaNo.innerHTML = `${Icon.prev}<span>Другую</span>`
els.ideaYes.innerHTML = `${Icon.spark}<span>Да, сделай!</span>`
els.ideaImg.addEventListener('error', () => {
  els.ideaImg.hidden = true
  els.ideaFace.hidden = false
})

function askIdea(idea: Idea): void {
  pickedIdea = idea
  els.ideaImg.hidden = false
  els.ideaFace.hidden = true
  els.ideaFace.textContent = idea.emoji
  els.ideaImg.src = `/art/game-${idea.id}.png`
  els.ideaTitle.textContent = idea.title
  els.ideaSheet.hidden = false
  els.ideaYes.focus()
  speak(`Сделать игру «${idea.title}»?`)
}

function closeIdea(): void {
  if (els.ideaSheet.hidden) return
  pickedIdea = null
  els.ideaSheet.hidden = true
}

for (const el of [els.ideaClose, els.ideaNo, els.ideaSheet.querySelector('.idea-veil')!]) {
  el.addEventListener('click', () => {
    sfx('tap')
    closeIdea()
  })
}
els.ideaYes.addEventListener('click', () => {
  const idea = pickedIdea
  if (!idea) return
  sfx('tap')
  closeIdea()
  void wish(idea.prompt, 'idea')
})
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.ideaSheet.hidden) closeIdea()
})

// ─── что сделать ─────────────────────────────────────────────────────────────

els.new.addEventListener('click', () => {
  sfx('tap')
  els.askText.value = ''
  show('ask')
  els.askText.focus()
  speak('Какую игру сделать? Скажи или напиши своими словами.')
  // Дино понадобится через несколько секунд, а с ним приезжает three.js.
  // Просим его сейчас, пока ребёнок печатает: к нажатию «Сделай!» кусок уже
  // в кэше вкладки, и ожидание не начинается с пустого прямоугольника.
  void import('./game/dino')
})

els.back.innerHTML = Icon.prev
els.back.addEventListener('click', () => {
  if (!els.desk.hidden) els.sideBack.click()
  else els.askBack.click()
})

els.askBack.addEventListener('click', () => {
  sfx('tap')
  show('shelf')
})

els.askGo.addEventListener('click', () => {
  const text = els.askText.value.trim()
  if (!text) {
    sfx('nope')
    void coach([{ target: els.askText, text: 'Сначала расскажи, какую игру сделать.', mood: 'think', ok: 'Ладно' }])
    return
  }
  void wish(text, 'text')
})

// Enter отправляет, Shift+Enter переносит строку: ребёнок, дописавший фразу,
// жмёт Enter не задумываясь, и заставлять его искать глазами кнопку незачем.
els.askText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    els.askGo.click()
  }
})

/**
 * Микрофон. Одна обвязка на два поля — на витрине и в строке правок.
 *
 * Услышанное кладём в поле, но не отправляем: распознавание ошибается, и
 * ребёнок должен успеть увидеть, что услышали именно его. Отправляет он сам.
 */
function wireMic(button: HTMLButtonElement, field: HTMLInputElement | HTMLTextAreaElement, go: HTMLButtonElement): void {
  let active: { stop(): void } | null = null

  button.addEventListener('click', () => {
    sfx('tap')

    if (active) {
      active.stop()
      return
    }

    button.classList.add('listening')
    active = listen({
      onText: (text) => {
        field.value = text
        go.focus()
      },
      onFail: (why) => {
        sfx('nope')
        void coach([{ target: button, text: `${why} Давай напишем словами?`, mood: 'oops', ok: 'Ладно' }])
      },
      onEnd: () => {
        active = null
        button.classList.remove('listening')
      },
    })

    if (!active) button.classList.remove('listening')
  })
}

wireMic(els.askMic, els.askText, els.askGo)
wireMic(els.sayMic, els.sayText, els.sayGo)

// ─── разговор ────────────────────────────────────────────────────────────────

/**
 * Шаги, которые ребёнок видит в ответе Бипа.
 *
 * Первые два приходят с сервера (замысел и код), вторые два — свои: бандлер
 * работает во вкладке, и сервер про него не знает. Каждый — настоящее
 * событие, а не украшение; процентов нет, потому что их неоткуда взять.
 */
const STEPS: readonly (readonly [Stage, string, keyof typeof Icon])[] = [
  ['think', 'Придумала', 'bulb'],
  ['write', 'Пишу код', 'pen'],
  ['show', 'Запускаю', 'rocket'],
  ['check', 'Проверяю', 'shield'],
]

const ORDER: readonly Stage[] = ['think', 'write', 'show', 'check']

/**
 * Что происходит с просьбой, которая делается прямо сейчас.
 *
 * Сервер знает только свои два шага; про запуск и проверку знает страница.
 * Поэтому «где мы» держится здесь, а не выводится из документа: пока
 * документ уже `done`, страница может ещё собирать игру в песочнице.
 */
interface Live {
  readonly turnId: string
  stage: Stage
  value: number
  text: string
  design: Design | null
}

let live: Live | null = null
let turns: Turn[] = []
/**
 * Ошибки, которые случились на странице, а не на сервере: обрыв ожидания,
 * песочница. Форма та же, что у серверных: фраза ребёнку, поможет ли повтор
 * и техническая причина — она уходит в лог, а не на экран.
 */
interface Oops {
  readonly text: string
  readonly retry: boolean
  readonly grown: string | null
}

const localErrors = new Map<string, Oops>()

/** Ошибка со страницы — в ту же форму, что приходит с сервера. */
function oops(err: unknown, fallback?: string): Oops {
  if (err instanceof GameError) return { text: err.message, retry: err.retry, grown: err.grown }
  return { text: fallback ?? reason(err), retry: true, grown: err instanceof Error ? err.message : null }
}

/** Наклейка — это `.pill` из theme.css; `.sticker` даёт ей зелёный по умолчанию. */
function sticker(text: string, kind: '' | 'gold' | 'bad' = ''): HTMLElement {
  const el = document.createElement('span')
  el.className = `pill sticker ${kind}`.trim()
  el.textContent = text
  return el
}

function noteLine(text: string): HTMLElement {
  const line = document.createElement('div')
  line.className = 'note'
  line.innerHTML = Icon.speaker
  line.append(document.createTextNode(text))
  // Это единственный текст на экране, который ребёнок обязан понять, а часть
  // детей читает по слогам. Динамик рядом делает его доступным всем
  // (CLAUDE.md, «Любой объясняющий текст умеет прозвучать вслух»).
  line.onclick = () => speak(text, { force: true })
  return line
}

function kidMsg(text: string): HTMLElement {
  const msg = document.createElement('div')
  msg.className = 'msg kid'
  // Пузырь жёлтый у всех героев (токены наград в game.css): кто говорит,
  // показывает лицо героя рядом, а не цвет пузыря.
  const bubble = document.createElement('div')
  bubble.className = 'bubble-kid'
  bubble.textContent = text
  const face = document.createElement('span')
  face.className = 'msg-face'
  face.innerHTML = heroFace()
  msg.append(bubble, face)
  return msg
}

function bipMsg(mood: Parameters<typeof mascot>[0], cls = ''): { msg: HTMLElement; bubble: HTMLElement } {
  const msg = document.createElement('div')
  msg.className = `msg bip ${cls}`.trim()
  const face = document.createElement('span')
  face.className = 'msg-face'
  face.innerHTML = mascot(mood)
  const bubble = document.createElement('div')
  bubble.className = 'bubble-bip'
  msg.append(face, bubble)
  return { msg, bubble }
}

function stepsPath(stage: Stage): HTMLElement {
  const reached = ORDER.indexOf(stage)
  const row = document.createElement('div')
  row.className = 'steps'
  STEPS.forEach(([id, text, icon], i) => {
    if (i > 0) {
      const thread = document.createElement('i')
      thread.className = i <= reached ? 'thread done' : 'thread'
      row.append(thread)
    }
    const step = document.createElement('div')
    step.className = i < reached ? 'step done' : i === reached ? 'step now' : 'step'
    const dot = document.createElement('span')
    dot.className = 'step-dot'
    dot.innerHTML = i < reached ? Icon.check : Icon[icon]
    const label = document.createElement('span')
    label.className = 'step-text'
    label.textContent = text
    step.append(dot, label)
    row.append(step)
    void id
  })
  return row
}

function designCard(d: Design): HTMLElement {
  const card = document.createElement('div')
  card.className = 'design'
  const head = document.createElement('div')
  head.className = 'design-head'
  const emoji = document.createElement('span')
  emoji.className = 'design-emoji'
  emoji.textContent = d.emoji
  const words = document.createElement('div')
  const title = document.createElement('div')
  title.className = 'design-title'
  title.textContent = d.title
  const goal = document.createElement('div')
  goal.className = 'design-goal'
  goal.textContent = d.goal
  words.append(title, goal)
  head.append(emoji, words)
  const chips = document.createElement('div')
  chips.className = 'design-chips'
  for (const j of d.juice.slice(0, 3)) {
    const chip = document.createElement('i')
    chip.textContent = j
    chips.append(chip)
  }
  card.append(head, chips)
  // Что будут делать вдвоём — раньше кода: ребёнок видит, во что превратится
  // просьба, ещё до того, как игра готова.
  if (d.multiplayer?.why) {
    const why = document.createElement('div')
    why.className = 'design-goal'
    why.innerHTML = Icon.friends
    why.append(document.createTextNode(` ${d.multiplayer.why}`))
    card.append(why)
  }
  return card
}

/**
 * Пузырь неудачи.
 *
 * Две разные неудачи и два разных пузыря, и разница между ними — главное, что
 * здесь есть.
 *
 * «Не вышло, скажи по-другому» — это про слова ребёнка, и он правда может
 * поправить их сам: красная рамка, кнопка повтора, подсказка попроще.
 *
 * «Кончились монетки», «ключ не настроен», «на сегодня хватит» — это не про
 * него вообще. Ребёнок, которому на закрытую мастерскую показать кнопку
 * «Попробовать ещё», нажмёт её пять раз подряд и решит, что просит
 * неправильно он (ровно это и было видно в ленте). Поэтому здесь спокойный
 * жёлтый вместо тревожного красного, наклейка «Не из-за тебя» — и никакой
 * кнопки вообще.
 *
 * Раньше кнопка была: «Позвать взрослого», и под ней строчка с причиной для
 * этого взрослого. Убрано намеренно. Ребёнок приходит сюда делать сам, и
 * единственное, чему учит кнопка «позови человека», — что, когда трудно, надо
 * звать человека. Починить `ключ не настроен` взрослый рядом всё равно не
 * может: это наша поломка, и чинится она у нас. Поэтому теперь просто сказано,
 * что мастерская отдыхает и вернётся, — а причина уходит в лог разработчика
 * (`devFail`), где от неё есть толк.
 */
function failMsg(turn: Turn, local?: Oops): HTMLElement {
  const text = local?.text ?? turn.error ?? 'Что-то пошло не так'
  const canRetry = local ? local.retry : turn.canRetry

  const { msg, bubble } = bipMsg(canRetry ? 'oops' : 'think', canRetry ? 'bad' : 'hold')
  const stickers = document.createElement('div')
  stickers.className = 'stickers'
  stickers.append(canRetry ? sticker('Ой', 'bad') : sticker('Не из-за тебя'))
  // Озвучка нужна именно здесь: фразу про неудачу читает вслух тот, кто
  // читает по слогам и уже расстроен.
  bubble.append(stickers, noteLine(text))

  if (canRetry) {
    const retry = document.createElement('button')
    retry.className = 'btn retry'
    retry.type = 'button'
    retry.innerHTML = `${Icon.replay}<span>Попробовать ещё</span>`
    retry.addEventListener('click', () => {
      sfx('tap')
      void again(turn)
    })
    bubble.append(retry)
  } else {
    bubble.append(noteLine('Я скоро починюсь и снова смогу делать игры. Загляни попозже.'))
  }
  return msg
}

/**
 * Перерисовать разговор целиком.
 *
 * Целиком, а не по одной записи: лента — это чистая функция от списка
 * просьб и от того, что происходит сейчас, и такой её проще держать в
 * согласии с базой, чем дописывать и править по месту. Десяток пузырей
 * перерисовывается за миллисекунды.
 */
function renderFeed(): void {
  els.feed.replaceChildren()
  peek('idle', 'Расскажи, что поменять')

  for (const turn of turns) {
    if (turn.kind === 'hand') {
      const sys = document.createElement('div')
      sys.className = 'sys'
      const chip = document.createElement('span')
      chip.innerHTML = Icon.wrench
      chip.append(document.createTextNode(turn.note ?? 'Ты поправил код сам'))
      sys.append(chip)
      els.feed.append(sys)
      continue
    }

    if (turn.kind !== 'fix') els.feed.append(kidMsg(turn.kind === 'together' ? 'Хочу играть вдвоём с другом!' : turn.prompt))

    const local = localErrors.get(turn.id)
    const isLive = live?.turnId === turn.id

    if (turn.status === 'failed' || local) {
      // У починки своего пузыря нет ни в удаче, ни в неудаче: её неудачу
      // показывает та просьба, из которой она выросла (см. `settle`). Иначе
      // ребёнок видит «Ой» на просьбе, которой не делал, а кнопка повтора под
      // ней отправляет к модели текст ошибки бандлера.
      if (turn.kind === 'fix') continue
      els.feed.append(failMsg(turn, local))
      peek('oops', local?.text ?? turn.error ?? 'Что-то пошло не так')
      continue
    }

    if (isLive || pending(turn)) {
      const { msg, bubble } = bipMsg('think', 'now')
      const stage = isLive && live ? live.stage : turn.status === 'write' ? 'write' : 'think'
      const design = (isLive && live?.design) || turn.design
      const head = document.createElement('div')
      head.className = 'bubble-head'
      const title = document.createElement('span')
      title.textContent = turn.kind === 'new' ? 'Делаю твою игру!' : turn.kind === 'together' ? 'Делаю на двоих!' : 'Меняю!'
      head.append(title, sticker(`шаг ${ORDER.indexOf(stage) + 1} из 4`))
      peek('think', `${title.textContent} Шаг ${ORDER.indexOf(stage) + 1} из 4`)
      const bar = document.createElement('div')
      bar.className = 'bar'
      const fill = document.createElement('i')
      fill.style.width = `${Math.round((isLive && live ? live.value : 0.04) * 100)}%`
      bar.append(fill)
      bubble.append(head, stepsPath(stage), bar)
      if (design) bubble.append(designCard(design))
      els.feed.append(msg)
      continue
    }

    // Готово.
    if (turn.kind === 'fix') continue
    const { msg, bubble } = bipMsg('happy')
    const stickers = document.createElement('div')
    stickers.className = 'stickers'
    stickers.append(sticker(turn.kind === 'new' ? 'Готово!' : turn.kind === 'together' ? 'Теперь вдвоём!' : 'Поменяла!'))
    if (turn.kind === 'new' && turns.indexOf(turn) === 0 && mine.length <= 1) stickers.append(sticker('первая игра', 'gold'))
    bubble.append(stickers, noteLine(turn.note ?? 'Готово'))
    els.feed.append(msg)
    peek('happy', turn.note ?? 'Готово!')
  }

  els.feed.scrollTop = els.feed.scrollHeight
  // Лента и сцена показывают одну и ту же неудачу и обязаны меняться вместе.
  paintBlank()
}

/** Полоса и слова над Дино — те же, что в пузыре. */
function paintWait(p: Progress): void {
  els.waitText.textContent = p.text
  els.waitBar.style.width = `${Math.round(p.value * 100)}%`
}

function onProgress(turnId: string, p: Progress): void {
  if (!live || live.turnId !== turnId) return
  live.stage = p.stage
  live.value = p.value
  live.text = p.text
  if (p.design) live.design = p.design
  paintWait(p)
  renderFeed()
}

/**
 * Показать, что не получилось.
 *
 * Повторяем не сами: каждое обращение к модели стоит денег, а подсказка
 * закрывается не только кнопкой, но и нажатием по затемнению (`coach.ts`) —
 * то есть «повтор по закрытию» срабатывал бы от случайного тычка в экран.
 * Кнопка «попробовать ещё» стоит в самом пузыре, и жмёт её ребёнок сам.
 */
function reason(err: unknown): string {
  return err instanceof GameError || err instanceof Error ? err.message : 'Что-то пошло не так'
}

function failed(message: string): void {
  sfx('nope')
  void coach([{ text: message, mood: 'oops', ok: 'Ладно' }])
}

// ─── ожидание: Дино справа ─────────────────────────────────────────────────

/**
 * Игра на время ожидания.
 *
 * Грузится динамическим импортом вместе с three.js: витрина обязана
 * открываться быстро, а трёхмерный динозавр нужен только тому, кто уже нажал
 * «Сделай!». Просьбу на загрузку отправляем раньше — на экране «что сделать»
 * (см. обработчик `els.new`).
 *
 * `wanted` нужен из-за самого импорта: между просьбой и приездом куска
 * проходит время, за которое ребёнок успевает и передумать, и получить ответ
 * модели. Без флага динозавр поднимался бы поверх уже готовой игры.
 */
let runner: Dino | null = null
let runnerWanted = false

async function runnerOn(): Promise<void> {
  if (runnerWanted) return
  runnerWanted = true
  try {
    const { dino } = await import('./game/dino')
    if (!runnerWanted) return
    runner = dino(els.waitPlay)
  } catch (err) {
    // Не приехал кусок — не беда: ожидание останется просто ожиданием с
    // полосой. Ронять из-за этого просьбу ребёнка нельзя.
    console.error(err)
  }
}

function runnerOff(): void {
  runnerWanted = false
  runner?.destroy()
  runner = null
}

/**
 * Открыть ожидание. Три случая, и они правда разные.
 *
 * `dino` — новой игры ещё нет, показывать нечего вовсе, и динозавр занимает
 * всю правую половину сразу: ждать ответа модели полминуты, глядя на полосу,
 * восьмилетка не согласен.
 *
 * `peek` — правка: игра ребёнка уже на экране, и подменять её динозавром без
 * спроса нельзя. Поверх неё ложится полупрозрачная плёнка с ходом работы и
 * кнопкой «поиграть, пока жду»: захочет — нажмёт.
 *
 * `plain` — открыли готовую игру с витрины, идёт сборка. Ждать тут пару
 * секунд, поэтому ни динозавра, ни полосы: полоса, которая едва успевает
 * появиться, только дёргает экран. Но и белый прямоугольник без единого слова
 * оставлять нельзя — он выглядит как «не открылось».
 */
type Waiting = 'dino' | 'peek' | 'plain'

const WAIT_WORDS: Record<Waiting, readonly [string, string]> = {
  dino: ['Пока я делаю игру — поиграй!', 'Придумываю игру'],
  peek: ['Меняю твою игру', 'Читаю, что ты просишь'],
  plain: ['Запускаю твою игру', 'Секундочку'],
}

function waitOn(mode: Waiting): void {
  const [title, text] = WAIT_WORDS[mode]
  // Попросил — смотри на сцену: там Дино и ход работы, а не на лист с лентой.
  chat(false)
  els.wait.hidden = false
  els.wait.classList.toggle('peek', mode !== 'dino')
  els.wait.classList.toggle('plain', mode === 'plain')
  els.waitMascot.innerHTML = bipArt('think')
  els.waitTitle.textContent = title
  els.waitText.textContent = text
  els.waitPlayBtn.hidden = mode !== 'peek'
  els.waitBar.style.width = '4%'
  els.blank.hidden = true
  if (mode === 'dino') void runnerOn()
}

function waitOff(): void {
  els.wait.hidden = true
  els.wait.classList.remove('peek', 'plain')
  runnerOff()
  paintBlank()
}

/**
 * Пустая сцена: что показать там, где должна быть игра, когда её нет.
 *
 * Белый прямоугольник во весь правый экран — это то, что ребёнок видел до
 * сих пор, когда игра не собралась. Читается он однозначно: сломалось совсем.
 * А кнопка «Попробовать ещё» в это время лежала в ленте слева, куда ребёнок
 * не смотрит — он смотрит на белое.
 *
 * Три состояния, и они те же, что у пузыря в ленте (`failMsg`), чтобы экран
 * не спорил сам с собой:
 *
 * — игры ещё нет, но всё в порядке: «тут появится твоя игра»;
 * — не вышло, но повтор поможет: Бип «ой», крупная кнопка повтора здесь же;
 * — не вышло не из-за ребёнка: жёлтый спокойный экран и обещание вернуться.
 *   Кнопки здесь нет: нажимать нечего, и звать некого (см. `failMsg`).
 */
function paintBlank(): void {
  // Песочница поднята, идёт ожидание или открыт код — сцена занята.
  if (box || codeOpen || !els.wait.hidden) {
    els.blank.hidden = true
    return
  }

  const bad = lastFail()
  const hold = bad !== null && !bad.oops.retry
  els.blank.hidden = false
  els.blank.classList.toggle('hold', hold)
  // Пока игры просто ещё нет — Бип машет: «расскажи, какую». Не вышло — «ой».
  els.blankMascot.innerHTML = bipArt(bad ? (hold ? 'think' : 'oops') : 'wave')

  if (!bad) {
    els.blankTitle.textContent = 'Тут появится твоя игра'
    els.blankText.textContent = 'Расскажи словами, какую игру сделать, — и я её соберу.'
    els.blankGo.hidden = true
    return
  }

  els.blankTitle.textContent = hold ? 'Мастерская отдыхает' : 'Игры пока нет'
  els.blankText.textContent = hold
    ? `${bad.oops.text} Я скоро починюсь — загляни попозже.`
    : bad.oops.text
  els.blankGo.hidden = hold
  if (!hold) {
    els.blankGo.innerHTML = `${Icon.replay}<span>Попробовать ещё</span>`
    els.blankGo.onclick = () => {
      sfx('tap')
      void again(bad.turn)
    }
  }
}

/**
 * Чья это была просьба.
 *
 * Починка растёт из последней настоящей просьбы ребёнка и в ленте своего
 * пузыря не имеет. Не нашлась (лента ещё не приехала) — оставляем как есть:
 * потерять сообщение об ошибке хуже, чем показать его не на том пузыре.
 */
function parentTurn(fixId: string): string {
  const own = [...turns].reverse().find((t) => t.kind !== 'fix' && t.kind !== 'hand')
  return own?.id ?? fixId
}

/** Последняя неудача в ленте — если после неё ничего хорошего не случилось. */
function lastFail(): { turn: Turn; oops: Oops } | null {
  // Починка и ручная правка пузырей не имеют, и последней просьбой ребёнка
  // они тоже не считаются: кнопка на пустой сцене обязана повторять то, что
  // ребёнок сказал словами.
  const turn = [...turns].reverse().find((t) => t.kind !== 'fix' && t.kind !== 'hand')
  if (!turn) return null
  const local = localErrors.get(turn.id)
  if (local) return { turn, oops: local }
  if (turn.status !== 'failed') return null
  return { turn, oops: { text: turn.error ?? 'Что-то пошло не так', retry: turn.canRetry, grown: turn.grown } }
}

els.waitPlayBtn.addEventListener('click', () => {
  sfx('tap')
  els.wait.classList.remove('peek')
  els.waitPlayBtn.hidden = true
  els.waitTitle.textContent = 'Пока я меняю игру — поиграй!'
  void runnerOn()
})

// ─── рабочий стол ────────────────────────────────────────────────────────────

/**
 * Что открыто. Приходит по подписке и обновляется само: воркер записал
 * файлы — они здесь; воркер придумал название — оно в заголовке.
 */
let current: Game | null = null
let box: Sandbox | null = null
/** Какую версию файлов песочница уже показала. Чтобы не пересобирать на каждый снимок. */
let shownVersion = -1

let stopGame: (() => void) | null = null
let stopTurns: (() => void) | null = null

/**
 * Идёт обращение к модели.
 *
 * Флаг нужен ровно для одного: не дать нажать «сделай» второй раз, пока
 * работает первый. Ребёнок жмёт повторно всегда — это не нетерпеливость, это
 * нормальная реакция на «ничего не происходит». Второй заход стоил бы денег и
 * приехал бы поверх первого.
 */
let working = false

/**
 * Какой заход на рабочем столе идёт сейчас.
 *
 * Ребёнок вправе уйти на витрину, не дождавшись ответа, и через полминуты
 * ответ всё равно придёт. Показывать его тому, кто уже ушёл, нельзя — он
 * увидит чужой экран поверх своего. Сделанное при этом не пропадает: воркер
 * допишет игру, и она появится на витрине готовой.
 */
let deskId = 0

/**
 * Подписаться на игру и её разговор.
 *
 * Отсюда страница узнаёт всё: название, файлы, замысел, статусы просьб.
 * Файлы, записанные воркером, уезжают в песочницу сами — по номеру версии,
 * чтобы не пересобирать игру на каждый снимок документа.
 */
function attach(gameId: string, note?: string): void {
  detach()
  const mine = deskId
  lastBuildError = null
  assist.show()

  stopGame = watchGame(gameId, (g) => {
    if (mine !== deskId) return
    if (!g) {
      failed('Эта игра куда-то делась')
      leave()
      return
    }
    current = g
    els.sideTitle.textContent = g.title || 'Новая игра'
    els.sideTitle.classList.toggle('blank', !g.title)
    els.sideDrop.hidden = false
    els.invite.hidden = party !== null || g.status !== 'ready'
    paintShare()

    /*
     * Игра без файлов, и никто над ней не работает: у неё не получилось в
     * прошлый раз. Ожидание надо снять — иначе ребёнок, открывший её с
     * витрины, смотрит на полосу, которая никогда не сдвинется. Вместо неё
     * пустая сцена со словами и кнопкой (`paintBlank` внутри `waitOff`).
     */
    if (!party && !live && !working && g.status !== 'working' && Object.keys(g.files).length === 0) waitOff()

    // Посреди партии версия зафиксирована в комнате: новые файлы подождут,
    // иначе у двоих окажутся разные игры на одном поле.
    if (party) return
    if (g.version !== shownVersion && Object.keys(g.files).length > 0) {
      shownVersion = g.version
      void showFiles(g.files, note)
    }
  })

  stopTurns = watchTurns(gameId, (list) => {
    if (mine !== deskId) return
    turns = list
    renderFeed()
    // Просьба, которую положили в прошлый раз и не дождались: подцепляемся к
    // ней, как будто и не уходили. Это и есть «вернулся — и всё на месте».
    const last = list.at(-1)
    if (last && pending(last) && !live && !working) void follow(gameId, last)
  })
}

function detach(): void {
  stopGame?.()
  stopTurns?.()
  stopGame = null
  stopTurns = null
}

/**
 * Бип на рабочем столе.
 *
 * Строка правок внизу разговора остаётся главным способом менять игру; Бип
 * рядом — для вопросов словами («почему не работает», «как в это играть»)
 * и для тех, кто не знает, как сформулировать правку: он сам предложит
 * строителю точную просьбу, а ребёнок нажмёт «да». Один экземпляр на все
 * игры: модуль читает `current` по функции.
 */
const assist: AssistHandle = mountAssist(
  createGameModule({
    game: () => current,
    lastError: () => lastBuildError,
    edit: (request) => change(request),
  }),
  { host: els.frame.parentElement ?? els.frame, greeting: 'Спроси про свою игру — или скажи, что поменять.' },
)
assist.hide()

/**
 * Файлы приехали — показать.
 *
 * Первый раз песочница создаётся, дальше обновляется: бандлер держит внутри
 * дерево модулей, и пересобирается только то, что изменилось.
 */
async function showFiles(files: GameFiles, note?: string): Promise<void> {
  pendingNote = note ?? pendingNote
  if (box) {
    box.show(files)
    armReadyGuard()
    if (codeOpen) void renderCode()
    return
  }
  await mount(files)
}

async function wish(prompt: string, source: Source): Promise<void> {
  if (working) return
  if (!uid) {
    // Вход ещё не ответил (или не прошёл). Молчаливый выход здесь выглядел
    // как мёртвая кнопка «Сделать игру». Ждём тот же вход, что и старт
    // страницы (он запоминается), — витрину подпишет старт.
    uid = await signedIn()
    if (!uid) {
      show('gate')
      speak('Здесь нужен вход. Нажми зелёную кнопку — и я сделаю тебе игру.')
      return
    }
  }
  const owner = uid
  working = true
  deskId += 1
  const mine = deskId

  box?.destroy()
  box = null
  current = null
  shownVersion = -1
  turns = []
  live = null
  localErrors.clear()
  els.feed.replaceChildren()
  els.sideTitle.textContent = 'Новая игра'
  els.sideTitle.classList.add('blank')
  els.sideDrop.hidden = true
  els.share.hidden = true
  els.sayText.value = ''
  tab('play')
  show('desk')
  waitOn('dino')
  speak('Придумываю твою игру. Пока я делаю — поиграй в динозаврика.')

  try {
    const { gameId, turnId } = await createGame({ uid: owner, childId: currentChild() || null, author: myAuthor(), prompt, source })
    if (mine !== deskId) return
    attach(gameId)
    live = { turnId, stage: 'think', value: 0.04, text: 'Придумываю игру', design: null }
    await settle(gameId, turnId, 'new', mine)
  } catch (err) {
    if (mine !== deskId) return
    const message = reason(err)
    devFail('новая игра', message, { просьба: prompt, откуда: source, причина: oops(err).grown, err })
    waitOff()
    // Возвращаем на тот экран, с которого просили, вместе с набранным текстом:
    // заставлять ребёнка печатать всё заново из-за упавшей сети — наказание
    // не по адресу.
    els.askText.value = prompt
    show('ask')
    failed(message)
  } finally {
    working = false
  }
}

/**
 * Дождаться воркера и довести игру до экрана.
 *
 * Общий хвост для новой игры, правки, починки и просьбы, к которой
 * подцепились после возвращения. Файлы придут по подписке (`attach`), здесь
 * только ожидание и то, что показать, когда оно кончится.
 */
async function settle(gameId: string, turnId: string, kind: Turn['kind'], mine: number): Promise<void> {
  let made: Made
  try {
    made = await waitTurn(gameId, turnId, kind, (p) => onProgress(turnId, p))
  } catch (err) {
    if (mine !== deskId) return
    const raw = oops(err)
    /*
     * Починка — не просьба ребёнка, и её неудача не может стать его неудачей.
     * Он просил игру, а не «почини скобку»; фраза модели про эту скобку ему
     * ничего не говорит, а кнопка «Попробовать ещё» на такой просьбе послала
     * бы к модели текст ошибки бандлера вместо слов ребёнка.
     *
     * Поэтому неудача починки ложится на ту просьбу, из которой она выросла,
     * своими словами, а настоящая причина уходит в лог разработчика.
     */
    const own = kind === 'fix'
    const bad: Oops = own
      ? { text: 'Тут что-то запуталось. Попробуй попросить по-другому — например, короче и проще.', retry: true, grown: raw.grown ?? raw.text }
      : raw
    const target = own ? parentTurn(turnId) : turnId
    devFail(`просьба ${kind}`, bad.text, {
      игра: gameId,
      заход: turnId,
      'на чью просьбу легло': target,
      'повтор поможет': bad.retry,
      причина: bad.grown,
      err,
    })
    localErrors.set(target, bad)
    live = null
    waitOff()
    renderFeed()
    sfx('nope')
    return
  }
  if (mine !== deskId) return

  pendingNote = made.note
  if (live && live.turnId === turnId) {
    live.stage = 'show'
    live.value = 0.97
    renderFeed()
  }
  freshFixBudget()
  // Файлы могли приехать по подписке раньше, чем `done` по просьбе, — тогда
  // песочница уже собирает, и ждать нужно только её. Иначе подписка догонит.
  if (current && current.version === shownVersion && box) {
    if (live) live.stage = 'check'
    renderFeed()
    armReadyGuard()
  }
}

/** Подцепиться к просьбе, положенной в прошлый раз. */
async function follow(gameId: string, turn: Turn): Promise<void> {
  if (working) return
  working = true
  const mine = deskId
  live = { turnId: turn.id, stage: turn.status === 'write' ? 'write' : 'think', value: 0.1, text: '', design: turn.design }
  waitOn(Object.keys(current?.files ?? {}).length > 0 ? 'peek' : 'dino')
  renderFeed()
  try {
    await settle(gameId, turn.id, turn.kind, mine)
  } finally {
    working = false
  }
}

/** Ещё раз то же самое: новая просьба того же вида с тем же текстом. */
async function again(turn: Turn): Promise<void> {
  if (!current || working) return
  working = true
  const mine = deskId
  const game = current
  localErrors.delete(turn.id)
  try {
    const kind = turn.kind === 'hand' ? 'edit' : turn.kind
    const turnId = await askTurn(game.id, kind, turn.prompt)
    if (mine !== deskId) return
    live = { turnId, stage: 'think', value: 0.04, text: '', design: null }
    waitOn(Object.keys(game.files).length > 0 ? 'peek' : 'dino')
    await settle(game.id, turnId, kind, mine)
  } catch (err) {
    if (mine !== deskId) return
    devFail('повтор просьбы', reason(err), { игра: game.id, было: turn.id, просьба: turn.prompt, err })
    failed(reason(err))
  } finally {
    working = false
  }
}

// ─── готовая игра ────────────────────────────────────────────────────────────

async function open(gameId: string): Promise<void> {
  deskId += 1
  freshFixBudget()
  box?.destroy()
  box = null
  current = null
  shownVersion = -1
  turns = []
  live = null
  localErrors.clear()
  els.feed.replaceChildren()
  els.sideTitle.textContent = ''
  els.sideDrop.hidden = true
  els.share.hidden = true
  els.sayText.value = ''
  tab('play')
  show('desk')
  void coachOnce('game-desk', deskTour())
  waitOn('plain')
  attach(gameId)
}

/**
 * Поднять песочницу под текущие файлы.
 *
 * Пересоздаём её на каждом открытии игры, а не переиспользуем: бандлер держит
 * внутри дерево модулей предыдущей игры, и «показать другую игру» через
 * `updateSandbox` оставил бы от прошлой файлы, которых в новой нет. Внутри
 * одной игры, наоборот, обновляем — там это и нужно.
 */
async function mount(files: GameFiles, note?: string): Promise<void> {
  pendingNote = note ?? pendingNote
  box?.destroy()
  box = null
  try {
    box = await sandbox(els.frame, files, { onError: onBuildError, onReady })
    els.blank.hidden = true
    // Партия идёт — новой песочнице нужен тот же движок: у него второй игрок.
    party?.engine?.attach(box.bridge)
    armReadyGuard()
  } catch (err) {
    devFail('песочница', 'песочница не поднялась', { файлы: Object.keys(files), err })
    const message = 'Не получилось запустить игру. Обнови страницу.'
    if (live) localErrors.set(live.turnId, { text: message, retry: true, grown: reason(err) })
    live = null
    waitOff()
    renderFeed()
    failed(message)
  }
}

/** Фраза модели, ждущая первой удачной сборки. */
let pendingNote = ''

/**
 * Бандлер собрал и запустил.
 *
 * Это единственный честный признак «игра работает», и только по нему гаснет
 * последняя галочка и убирается ожидание. До него на экране в лучшем случае
 * белый прямоугольник, и «готово» под ним читается как обман.
 */
function onReady(): void {
  clearReadyGuard()
  waitOff()

  if (live) {
    live = null
    renderFeed()
    if (pendingNote) speak(pendingNote)
    pendingNote = ''
    sfx('win')
  }

  // Половина игр управляется стрелками, и без фокуса на айфрейме они уезжают
  // в прокрутку страницы. Отбирать фокус у поля, в котором ребёнок печатает
  // следующую просьбу, при этом нельзя.
  const busy = document.activeElement
  const typing = busy instanceof HTMLInputElement || busy instanceof HTMLTextAreaElement
  if (!typing && !codeOpen) box?.focus()
}

/**
 * Страховка на случай, если «готово» не придёт.
 *
 * Сообщение о сборке — чужой протокол, и молчание в нём мы не контролируем.
 * Без страховки редкая пропажа сообщения оставила бы ребёнка перед вечно
 * крутящейся галочкой и Дино, из которого нет выхода. Двенадцать секунд —
 * заметно больше самой долгой сборки, которую мы видели.
 */
let readyGuard: ReturnType<typeof setTimeout> | null = null

function armReadyGuard(): void {
  clearReadyGuard()
  readyGuard = setTimeout(onReady, 12_000)
}

function clearReadyGuard(): void {
  if (readyGuard) clearTimeout(readyGuard)
  readyGuard = null
}

function leave(): void {
  deskId += 1
  assist.hide()
  clearReadyGuard()
  waitOff()
  endParty()
  detach()
  box?.destroy()
  box = null
  current = null
  live = null
  shownVersion = -1
  els.share.hidden = true
  disarmDrop()
  show('shelf')
}

els.sideBack.addEventListener('click', () => {
  sfx('tap')
  leave()
})

/**
 * Начать игру заново.
 *
 * Пересобираем песочницу целиком, а не просим игру перезапуститься: своей
 * кнопки «заново» у неё может и не быть, а какая переменная у неё считает
 * очки — не знает никто, включая модель, которая её написала.
 */
els.restart.addEventListener('click', () => {
  if (!current || working) return
  sfx('tap')
  tab('play')
  waitOn('plain')
  void mount(current.files)
})

/**
 * Удаление в два нажатия.
 *
 * Подсказка из `coach.ts` для подтверждения не годится: она закрывается и по
 * кнопке, и по нажатию на затемнение, и «да» от «случайно ткнул» в ней не
 * отличить. Нативный `confirm` на детской странице не появлялся ни разу, и
 * заводить его ради одной кнопки не хочется.
 *
 * Поэтому кнопка сначала взводится и говорит словами, что будет дальше. Через
 * четыре секунды сама возвращается в обычный вид: ребёнок, нажавший случайно и
 * отвлёкшийся, не найдёт под пальцем заряженную кнопку удаления.
 */
let dropArmed: ReturnType<typeof setTimeout> | null = null

function disarmDrop(): void {
  if (dropArmed) clearTimeout(dropArmed)
  dropArmed = null
  els.sideDrop.classList.remove('on')
  els.sideDrop.innerHTML = Icon.close
  els.sideDrop.title = 'Удалить игру'
}

els.sideDrop.addEventListener('click', () => {
  if (!current) return
  sfx('tap')

  if (!dropArmed) {
    els.sideDrop.classList.add('on')
    els.sideDrop.innerHTML = Icon.check
    els.sideDrop.title = 'Нажми ещё раз, чтобы удалить'
    void coach([
      { target: els.sideDrop, text: 'Удалить эту игру? Нажми красную кнопку ещё раз.', mood: 'think', ok: 'Ладно' },
    ])
    dropArmed = setTimeout(disarmDrop, 4000)
    return
  }

  const id = current.id
  leave()
  remove(id).then(() => sfx('ok'), (err) => failed(reason(err)))
})

/**
 * Переименование прямо в заголовке.
 *
 * Нажал — правишь на месте, Enter или уход фокуса записывают. Это дешевле
 * диалога и понятнее: ребёнок видит, что меняет именно эту надпись, а не
 * какое-то отдельное «свойство».
 */
els.sideTitle.addEventListener('click', () => {
  if (!current || els.sideTitle.isContentEditable) return
  els.sideTitle.contentEditable = 'true'
  els.sideTitle.focus()
  getSelection()?.selectAllChildren(els.sideTitle)
})

els.sideTitle.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    els.sideTitle.blur()
  }
  if (e.key === 'Escape') {
    els.sideTitle.textContent = current?.title ?? ''
    els.sideTitle.blur()
  }
})

els.sideTitle.addEventListener('blur', () => {
  els.sideTitle.contentEditable = 'false'
  if (!current) return

  const next = (els.sideTitle.textContent ?? '').trim().slice(0, 60)
  if (!next || next === current.title) {
    els.sideTitle.textContent = current.title
    return
  }
  els.sideTitle.textContent = next
  rename(current.id, next).then(() => sfx('ok'), (err) => failed(reason(err)))
})

// ─── правки словами ──────────────────────────────────────────────────────────

async function change(prompt: string): Promise<void> {
  if (!current || working) return
  working = true
  const mine = deskId
  const game = current

  freshFixBudget()
  els.sayText.value = ''
  tab('play')
  waitOn('peek')

  try {
    // `editGame` кладёт просьбу и ждёт её; ход дела рисует подписка на
    // разговор, а `live` включается, как только просьба появилась в ленте.
    const made = await editGame(game, prompt, (p) => {
      if (!live) {
        const last = turns.at(-1)
        if (last && pending(last)) live = { turnId: last.id, stage: 'think', value: 0.04, text: '', design: null }
      }
      if (live) onProgress(live.turnId, p)
    })
    if (mine !== deskId) return
    pendingNote = made.note
    if (live) live.stage = 'check'
    renderFeed()
    sfx('ok')
  } catch (err) {
    if (mine !== deskId) return
    const message = reason(err)
    devFail('правка', message, { просьба: prompt, причина: oops(err).grown, err })
    if (live) localErrors.set(live.turnId, oops(err))
    live = null
    waitOff()
    renderFeed()
    // Текст возвращаем в поле: просьба не виновата в том, что не долетела.
    els.sayText.value = prompt
    failed(message)
  } finally {
    working = false
  }
}

els.sayGo.addEventListener('click', () => {
  const text = els.sayText.value.trim()
  if (!text) {
    sfx('nope')
    void coach([{ target: els.sayText, text: 'Напиши, что поменять в игре.', mood: 'think', ok: 'Ладно' }])
    return
  }
  void change(text)
})

els.sayText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    els.sayGo.click()
  }
})

// ─── игра не собралась ───────────────────────────────────────────────────────

/**
 * Сколько раз чинить самим.
 *
 * Один. Модель, не справившаяся со второй попытки, не справится и с третьей, а
 * каждая попытка — это деньги и ещё двадцать секунд ожидания. После неё честнее
 * сказать ребёнку словами, что не вышло, чем крутить полосу дальше.
 */
const FIX_LIMIT = 1
let fixes = 0

/**
 * Счётчик обнуляется на каждой новой просьбе ребёнка, а не один раз при
 * открытии игры. Иначе бюджет в одну попытку тратится на первой же неудаче и
 * не возвращается: пятая правка, сломавшаяся через полчаса работы, чинить
 * себя уже не станет.
 */
function freshFixBudget(): void {
  fixes = 0
}

/**
 * Бандлер сообщил об ошибке сборки.
 *
 * Для платформы это рабочий случай, а не поломка: модель иногда пишет код с
 * опечаткой. Чиним молча — ребёнок попросил игру, он получит игру, а то, что по
 * дороге пришлось сходить к модели второй раз, его не касается. В разговоре
 * починка не появляется отдельным пузырём (`renderFeed` пропускает `fix`), и
 * шаг «Проверяю» просто крутится чуть дольше.
 */
let lastBuildError: string | null = null

function onBuildError(message: string): void {
  lastBuildError = message
  if (!current || working) return
  clearReadyGuard()

  if (fixes >= FIX_LIMIT) {
    const words = 'Тут что-то запуталось. Попробуй попросить по-другому — например, короче и проще.'
    // Ребёнку — «запуталось», в консоль — то, на чём споткнулся бандлер:
    // ошибка сборки нигде больше не всплывает, и без этой строки её не видит
    // никто, включая того, кто пришёл её чинить.
    devFail('сборка', words, { 'ошибка бандлера': message, 'починок было': fixes })
    if (live) localErrors.set(live.turnId, { text: words, retry: true, grown: 'игра не собралась после починок' })
    live = null
    waitOff()
    renderFeed()
    sfx('nope')
    return
  }

  fixes += 1
  devNote('сборка', 'чиню молча', { 'ошибка бандлера': message, попытка: fixes })
  void repair(current, message)
}

async function repair(game: Game, message: string): Promise<void> {
  working = true
  const mine = deskId
  if (els.wait.hidden) waitOn('peek')
  els.waitText.textContent = 'Поправляю мелочи'

  try {
    const made = await fixGame(game, message)
    if (mine !== deskId) return
    pendingNote = made.note
  } catch (err) {
    if (mine !== deskId) return
    const words = 'Тут что-то запуталось. Попробуй попросить по-другому — например, короче и проще.'
    devFail('починка', words, { 'ошибка бандлера': message, причина: oops(err).grown, err })
    if (live) localErrors.set(live.turnId, { text: words, retry: true, grown: 'игра не собралась после починок' })
    live = null
    waitOff()
    renderFeed()
    sfx('nope')
  } finally {
    working = false
  }
}

// ─── вдвоём ──────────────────────────────────────────────────────────────────

/**
 * Позвать друга.
 *
 * Два случая. Игра уже умеет вдвоём (`shape` не `solo`) — открываем комнату:
 * батч из комнаты, кода и себя в игроках, поверх сцены лобби с кодом и
 * ссылкой. Игра одиночная — сначала просьба `together`: дизайнер перечитывает
 * замысел и выбирает форму, строитель переписывает. Это не правка, а
 * переписывание, и ребёнку так и говорится: «сделаю на двоих».
 *
 * Комната фиксирует версию файлов, поэтому на время партии строка правок
 * прячется: правка не сломает партию, но и не покажется до её конца.
 */
let party: Lobby | null = null

/** Кто я в комнате: профиль ребёнка, его герой с карты. */
let kidName = ''

/**
 * Имя ещё едет.
 *
 * Профили лежат в Firestore, а витрина не ждёт их — и правильно делает. Но
 * подпись в каталоге ждать обязана: игра, выложенная в первые полсекунды
 * после открытия страницы, подписалась бы «Чемпион» и осталась такой у всех
 * на виду. Комнате это не нужно — там имя показывается другу, который и так
 * знает, кого позвал.
 */
let kidLoaded: Promise<unknown> = Promise.resolve()

function meInfo(): { childId: string; me: PlayerInfo } {
  const childId = currentChild()
  return { childId, me: { id: playerId(uid ?? '', childId), name: kidName || 'Ты', champion: progress().champion } }
}

/**
 * Кем подписать игру в каталоге.
 *
 * Не `childId`: по нему в каталоге ничего не прочитать — профили детей лежат
 * внутри родителя, и чужого ребёнка правила не отдают. Поэтому имя и герой
 * едут в саму игру, и `author()` режет имя до первого слова.
 */
const myAuthor = (): Author => author(kidName, progress().champion)

async function invite(): Promise<void> {
  if (!current || !uid || working || party) return
  const game = current

  if (game.shape === 'solo') {
    sfx('tap')
    speak('Сейчас сделаю так, чтобы можно было играть вдвоём.')
    await together(game)
    return
  }

  sfx('tap')
  els.invite.disabled = true
  try {
    if (game.visibility === 'private') await setVisibility(game.id, 'link')
    const { childId, me } = meInfo()
    const { roomId } = await createRoom({ uid, childId, me, game })
    openParty(roomId, childId, me)
    speak('Скажи другу код или отправь ссылку.')
  } catch (err) {
    failed(reason(err))
  } finally {
    els.invite.disabled = false
  }
}

function openParty(roomId: string, childId: string, me: PlayerInfo): void {
  if (!uid) return
  const mine = deskId
  blockSay(true)
  els.invite.hidden = true
  els.share.hidden = true
  party = lobby({
    roomId,
    role: 'host',
    uid,
    childId,
    me,
    overlay: els.lobby,
    bar: els.party,
    onStart: (eng: Engine, room: Room) => {
      if (mine !== deskId) return
      // Свежая игра для обоих: партия начинается с первого кадра, а не с того
      // места, где хозяин остановился, пока ждал.
      tab('play')
      waitOn('plain')
      void mount(room.files).then(() => eng.attach(box!.bridge))
    },
    onClosed: (why) => {
      if (mine !== deskId) return
      party = null
      blockSay(false)
      els.invite.hidden = false
      if (why !== 'closed') failed('Комната закрылась. Позови друга ещё раз.')
      else speak('Игра вдвоём закончилась.')
      // Обратно в одиночную: свежая песочница без второго игрока.
      if (current) {
        shownVersion = current.version
        waitOn('plain')
        void mount(current.files)
      }
    },
  })
  // Песочница уже стоит — движку нужно к ней подцепиться, чтобы в лобби
  // хозяин мог играть, пока ждёт.
  const eng = party.engine
  if (eng && box) eng.attach(box.bridge)
}

function endParty(): void {
  if (!party) return
  const p = party
  party = null
  blockSay(false)
  els.invite.hidden = false
  paintShare()
  void p.leave()
}

/** На время партии строка правок уступает место одной фразе. */
function blockSay(blocked: boolean): void {
  els.sayRow.hidden = blocked
  els.sayNote.hidden = !blocked
}

/** Одиночную игру — на двоих. Та же лента, тот же ход работы, что у правки. */
async function together(game: Game): Promise<void> {
  if (working) return
  working = true
  const mine = deskId
  freshFixBudget()
  tab('play')
  waitOn('peek')
  try {
    const turnId = await askTurn(game.id, 'together', 'Хочу играть в эту игру вдвоём с другом')
    if (mine !== deskId) return
    live = { turnId, stage: 'think', value: 0.04, text: 'Придумываю, как играть вдвоём', design: null }
    await settle(game.id, turnId, 'together', mine)
  } catch (err) {
    if (mine !== deskId) return
    failed(reason(err))
  } finally {
    working = false
  }
}

els.invite.addEventListener('click', () => {
  void invite()
})

// ─── каталог ─────────────────────────────────────────────────────────────────

/**
 * Показать всем и спрятать.
 *
 * Одна кнопка на два состояния, потому что вопрос один: моя игра в каталоге
 * или нет. Две кнопки рядом заставляли бы выбирать из двух слов, одно из
 * которых всегда лишнее, — а выбирать тут не из чего.
 *
 * Показывает ребёнок сам, без очереди на проверку. Очередь превратила
 * бы кнопку в ожидание, а ожидание восьмилетка читает как «не сработало» и
 * жмёт ещё раз. Цена решения — то, что взрослый может убрать уже выложенное
 * (`blocked` в `firestore.rules`); тогда кнопка честно говорит, что случилось,
 * а не гаснет молча.
 *
 * Скрыта, пока игры нет или она ещё пишется: публиковать нечего. Во время
 * партии — тоже: на сцене в этот момент лобби, и лишнее действие там мешает.
 */
function paintShare(): void {
  const g = current
  const can = Boolean(g) && !party && g?.status === 'ready' && Object.keys(g?.files ?? {}).length > 0
  els.share.hidden = !can
  if (!g || !can) return

  const out = g.visibility === 'public'
  els.share.classList.toggle('on', out)
  /*
   * Слова и значок.
   *
   * «Опубликовать» с глазом ребёнок не понимает дважды: слова этого нет в
   * его словаре, а глаз не значит ничего — он про «посмотреть», а не про
   * «отдать другим». Поэтому «Показать всем» и та же решётка, что на кнопке
   * «Игры других ребят» на витрине: связь прямая, значок уже знакомый, и
   * видно, КУДА игра уедет. Обратное действие — замок: «спрятал».
   */
  els.share.innerHTML = out ? `${Icon.lock}<span>Спрятать</span>` : `${Icon.grid}<span>Показать всем</span>`
  els.share.title = out ? 'Спрятать из каталога' : 'Показать игру всем ребятам'
}

async function share(): Promise<void> {
  const g = current
  if (!g || !uid || els.share.disabled) return

  /*
   * Игру убрали из каталога. Кнопку не гасим: погашенная выглядит сломанной,
   * а дело не в поломке. Правила всё равно не дадут выложить её заново, и
   * честнее сказать это словами, чем показать отказ базы.
   *
   * Слов «спроси у взрослого» здесь нет намеренно: ребёнку не к кому идти и
   * незачем — решение принято и не отменяется разговором. Зато сказано, что
   * у него не отобрали ничего из того, ради чего он сюда пришёл.
   */
  if (g.blocked && g.visibility !== 'public') {
    sfx('nope')
    void coach([
      {
        target: els.share,
        text: 'Эта игра больше не может быть в каталоге. Играть в неё и менять её можно сколько хочешь — а в каталог давай выложим новую.',
        mood: 'think',
        ok: 'Ладно',
      },
    ])
    return
  }

  const out = g.visibility === 'public'
  els.share.disabled = true
  try {
    if (out) {
      await unpublish(g.id)
      sfx('tap')
      speak('Спрятала. Теперь твою игру никто не видит.')
    } else {
      await kidLoaded
      await publish(g.id, myAuthor())
      sfx('win')
      speak('Готово! Теперь твоя игра у всех ребят, и они могут в неё поиграть.')
      void coachOnce('game-published', [
        {
          target: els.share,
          text: 'Готово! Твоя игра теперь у всех ребят: они могут в неё поиграть и сделать из неё свою. Передумаешь — нажми сюда ещё раз, и я её спрячу.',
          mood: 'happy',
          ok: 'Здорово!',
        },
      ])
    }
  } catch (err) {
    failed(reason(err))
  } finally {
    els.share.disabled = false
    paintShare()
  }
}

els.share.addEventListener('click', () => {
  void share()
})

// ─── код ─────────────────────────────────────────────────────────────────────

/**
 * Показ кода.
 *
 * Здесь и есть мостик от «попросил словами» к «пишу сам»: ребёнок просил, чтобы
 * котик прыгал выше, — и видит число, от которого зависит прыжок. Ради этого
 * редактор настоящий (CodeMirror, он уже в проекте ради урока с блоками), а не
 * подсвеченный `<pre>`: в нём можно поправить строку и сразу увидеть, что вышло.
 *
 * Грузится он динамическим импортом: витрина обязана открываться быстро, а
 * CodeMirror нужен меньшинству детей и только на рабочем столе.
 */
let codeOpen = false
let editor: { set(code: string): void } | null = null
let openFile = '/App.js'

function tab(which: 'play' | 'code'): void {
  codeOpen = which === 'code'
  els.tabPlay.classList.toggle('on', !codeOpen)
  els.tabCode.classList.toggle('on', codeOpen)
  els.code.hidden = !codeOpen
  els.frame.hidden = codeOpen
  els.restart.hidden = codeOpen
  paintBlank()
  if (codeOpen) void renderCode()
  else box?.focus()
}

els.tabPlay.addEventListener('click', () => {
  sfx('tap')
  tab('play')
})

els.tabCode.addEventListener('click', () => {
  sfx('tap')
  tab('code')
})

async function renderCode(): Promise<void> {
  if (!current) return
  const files = current.files
  // App.js первым всегда: это тот файл, который ребёнок просил, остальные —
  // подробности. Сортировка по алфавиту засунула бы его в середину.
  const paths = Object.keys(files).sort((a, b) =>
    a === '/App.js' ? -1 : b === '/App.js' ? 1 : a.localeCompare(b),
  )
  if (!paths.includes(openFile)) openFile = paths[0] ?? '/App.js'

  els.codeFiles.replaceChildren()
  for (const path of paths) {
    const btn = document.createElement('button')
    btn.className = path === openFile ? 'file-tab on' : 'file-tab'
    btn.type = 'button'
    btn.textContent = path.replace(/^\//, '')
    btn.addEventListener('click', () => {
      sfx('tap')
      openFile = path
      void renderCode()
    })
    els.codeFiles.append(btn)
  }

  const code = files[openFile] ?? ''
  if (editor) editor.set(code)
  else editor = await mountEditor(els.codeEditor, code, onCodeEdit)
}

/**
 * Ребёнок поправил код руками.
 *
 * Показываем сразу и пишем в базу сразу — без кнопки «применить». Кнопка была
 * бы лишним шагом между действием и результатом, а весь смысл этого экрана в
 * том, чтобы связь «поменял число — прыгнул выше» была мгновенной.
 *
 * Задержка нужна, чтобы не пересобирать на каждую букву: посреди слова
 * `classNam` код невалиден всегда, и бандлер честно ругался бы на него.
 */
let editTimer: ReturnType<typeof setTimeout> | null = null

function onCodeEdit(code: string): void {
  if (!current) return
  if (editTimer) clearTimeout(editTimer)

  editTimer = setTimeout(() => {
    if (!current) return
    freshFixBudget()
    const files = { ...current.files, [openFile]: code }
    box?.show(files)
    saveFiles(current.id, files, openFile).catch((err) => failed(reason(err)))
  }, 700)
}

/**
 * Поднять CodeMirror.
 *
 * Обёртка отдаёт наружу одну функцию вместо самого `EditorView`, чтобы отсюда
 * не протёк ни один тип из CodeMirror: иначе динамический импорт перестанет
 * быть динамическим и редактор приедет в общий кусок сборки за компанию
 * с типами.
 */
async function mountEditor(
  host: HTMLElement,
  code: string,
  onChange: (code: string) => void,
): Promise<{ set(code: string): void }> {
  const [view, state, lang, commands] = await Promise.all([
    import('@codemirror/view'),
    import('@codemirror/state'),
    import('@codemirror/lang-javascript'),
    import('@codemirror/commands'),
  ])

  const editorView = new view.EditorView({
    parent: host,
    state: state.EditorState.create({
      doc: code,
      extensions: [
        view.lineNumbers(),
        commands.history(),
        view.keymap.of([...commands.defaultKeymap, ...commands.historyKeymap]),
        lang.javascript({ jsx: true }),
        view.EditorView.lineWrapping,
        view.EditorView.updateListener.of((u) => {
          // `docChanged` приходит и на нашу собственную подстановку текста;
          // отличаем её по `isUserEvent`, иначе перезапись файла из ответа
          // модели уехала бы обратно в базу как «правка руками».
          if (u.docChanged && u.transactions.some((t) => t.isUserEvent('input') || t.isUserEvent('delete'))) {
            onChange(u.state.doc.toString())
          }
        }),
      ],
    }),
  })

  return {
    set(next) {
      if (next === editorView.state.doc.toString()) return
      editorView.dispatch({ changes: { from: 0, to: editorView.state.doc.length, insert: next } })
    },
  }
}

// ─── помощь ──────────────────────────────────────────────────────────────────

/** Тур по столу: сам один раз при первой открытой игре, дальше — по «?». */
const deskTour = (): CoachStep[] => [
  { target: els.sayText, text: 'Скажи здесь, что поменять, и я поменяю.', mood: 'idle', ok: 'Понятно' },
  { target: els.feed, text: 'А тут наш разговор: что ты просил и что я сделала.', mood: 'idle', ok: 'Ясно' },
  { target: els.tabCode, text: 'А здесь видно, из чего сделана твоя игра.', mood: 'idle', ok: 'Ясно' },
]

els.help.addEventListener('click', () => {
  sfx('tap')
  if (!els.desk.hidden) {
    void coach(deskTour())
    return
  }
  void coach([
    { target: els.new, text: 'Нажми сюда и расскажи, какую игру ты хочешь. Я её сделаю.', mood: 'happy', ok: 'Понятно' },
    { target: els.ideas, text: 'А если не придумывается — возьми готовую идею отсюда.', mood: 'idle', ok: 'Ясно' },
  ])
})

// ─── старт ───────────────────────────────────────────────────────────────────

/**
 * Сначала — кто вошёл. Без ответа Firebase витрину не показываем: она
 * мигнула бы пустой перед тем, кто уже вошёл, а это выглядит как потеря игр.
 */
void (async () => {
  uid = await signedIn()
  if (!uid) {
    show('gate')
    speak('Здесь нужен вход. Нажми зелёную кнопку — и я сделаю тебе игру.')
    return
  }

  watchGames(uid, (list) => {
    mine = list
    renderShelf()
  })
  show('shelf')

  // Имя ребёнка — для комнаты и для подписи в каталоге: и друг, и чужие дети
  // должны видеть, кто это сделал. Имён у прогресса нет, они в профилях
  // родителя. Просим их до всего остального: витрина их не ждёт, а вот
  // публикация ждёт (`kidLoaded`), и чем раньше начали, тем короче ожидание.
  kidLoaded = import('./backend/children')
    .then(({ listChildren }) => listChildren(uid!))
    .then((kids) => {
      kidName = kids.find((k) => k.id === currentChild())?.name ?? kids[0]?.name ?? ''
    })
    .catch(() => {})

  /*
   * Пришли по ссылке на конкретную игру — открываем её сразу.
   *
   * Так возвращается ребёнок из каталога: взял чужую игру себе или заказал
   * ремикс, и оказался на рабочем столе уже своей копии. Витрину при этом
   * показывать нельзя — искать среди своих игр ту, которую только что взял,
   * ему негде и незачем.
   *
   * Адрес чистим сразу: обновление страницы не должно открывать игру заново
   * после того, как ребёнок ушёл на витрину.
   */
  const wanted = new URLSearchParams(location.search).get('g')
  if (wanted) {
    history.replaceState(null, '', location.pathname)
    await open(wanted)
    return
  }

  void coachOnce('game-hello', [
    {
      target: els.new,
      text: 'Привет! Здесь ты можешь сделать свою игру. Просто расскажи, какую хочешь, — и в неё можно будет играть.',
      mood: 'happy',
      ok: 'Давай!',
    },
  ])
})()
