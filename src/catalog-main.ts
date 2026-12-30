import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/game.css'
import './ui/catalog.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { coach, coachOnce, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { bipArt, MASCOT_CSS } from './ui/mascot'
import { mountNav } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'
import { avatarSvg } from './curriculum/avatars'
import { currentChild, progress } from './curriculum/progress'
import { sandbox, type Sandbox } from './game/sandbox'
import {
  author, countPlay, forkGame, remixGame, watchCatalog, type Author, type CatalogSort,
} from './game/store'
import { GameError, type Game } from './game/types'
import { canListen, listen } from './game/voice'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Каталог: игры, которые дети выложили сами.
 *
 * Три экрана, показывается один: список, чужая игра, вход. Роутера нет по той
 * же причине, что в мастерской, — страница помещается в один файл, и лишний
 * слой навигации здесь нечем оправдать.
 *
 * Отсюда есть ровно два выхода в свою мастерскую, и оба ведут на готовую
 * игру: «Хочу такую же» — копия как есть, «Переделать по-своему» — копия с просьбой к
 * модели. Разница между ними одна и она в деньгах: копия не стоит ничего,
 * переделка — одно обращение. Поэтому кнопки разные, а не одна с полем.
 *
 * Играется чужая игра прямо здесь, в той же песочнице, что в мастерской.
 * Уводить ребёнка на площадку друга (`play.html`) было бы дешевле кодом, но
 * она живёт на втором origin со своей сессией — и «взять себе» оттуда уже не
 * сделать. Каталог и есть то место, где смотрят и берут.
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

  loading: $('loading'),
  back: $<HTMLButtonElement>('back'),
  gate: $('gate'),
  gateMascot: $('gate-mascot'),

  list: $('list'),
  tabNew: $<HTMLButtonElement>('tab-new'),
  tabTop: $<HTMLButtonElement>('tab-top'),
  toMine: $<HTMLAnchorElement>('to-mine'),
  games: $('games'),
  empty: $('empty'),
  emptyMascot: $('empty-mascot'),
  emptyTitle: $('empty-title'),
  emptyText: $('empty-text'),
  emptyGo: $<HTMLAnchorElement>('empty-go'),

  play: $('play'),
  playBack: $<HTMLButtonElement>('play-back'),
  playFace: $('play-face'),
  playTitle: $('play-title'),
  playAuthor: $('play-author'),
  take: $<HTMLButtonElement>('take'),
  remix: $<HTMLButtonElement>('remix'),
  restart: $<HTMLButtonElement>('restart'),
  frame: $('frame'),
  wait: $('wait'),
  waitMascot: $('wait-mascot'),
  waitTitle: $('wait-title'),
  waitText: $('wait-text'),

  ask: $('ask'),
  askText: $<HTMLTextAreaElement>('ask-text'),
  askMic: $<HTMLButtonElement>('ask-mic'),
  askGo: $<HTMLButtonElement>('ask-go'),
  askBack: $<HTMLButtonElement>('ask-back'),
}

// ─── шапка ───────────────────────────────────────────────────────────────────

els.logo.innerHTML = LOGO
els.help.innerHTML = Icon.help
els.playBack.innerHTML = Icon.prev
els.back.innerHTML = Icon.prev
els.back.addEventListener('click', () => {
  if (!els.play.hidden) els.playBack.click()
  else location.href = '/game.html'
})
els.restart.innerHTML = Icon.replay
els.askMic.innerHTML = Icon.mic
// Не звёздочка: звёздочка на витрине значит «сделать игру», и здесь она
// обещала бы не то. Стрелка назад — то, что кнопка делает на самом деле.
els.toMine.innerHTML = `${Icon.prev}<span>Мои игры</span>`
els.emptyGo.innerHTML = `${Icon.spark}<span>Сделать игру</span>`
els.take.innerHTML = `${Icon.copy}<span>Хочу такую же</span>`
els.remix.innerHTML = `${Icon.pen}<span>Переделать по-своему</span>`
els.askGo.innerHTML = `${Icon.spark}<span>Сделай!</span>`
els.askBack.innerHTML = `${Icon.close}<span>Не сейчас</span>`
// На заставках Бип крупный, пластилиновый: он здесь персонаж, а не значок.
els.gateMascot.innerHTML = bipArt('wave')

els.waitMascot.innerHTML = bipArt('think')
els.themeSlot.append(themeButton())
// Каталог — часть места «Игры»: в навигации подсвечено оно.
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

if (!canListen()) els.askMic.hidden = true

// ─── экраны ──────────────────────────────────────────────────────────────────

type Screen = 'loading' | 'gate' | 'list' | 'play'

function show(screen: Screen): void {
  for (const s of ['loading', 'gate', 'list', 'play'] as const) els[s].hidden = s !== screen
  // Чужая игра — экран полного внимания: навигация прячется, выход один —
  // «назад» слева (theme.css, `body.focus`).
  document.body.classList.toggle('focus', screen === 'play')
}

// ─── кто перед экраном ───────────────────────────────────────────────────────

/**
 * Вошедший родитель и выбранный ребёнок.
 *
 * Каталог без входа не показывается вовсе, и дело не в осторожности: правила
 * не отдадут ни одной игры, а пустой каталог ребёнок читает как «тут никого
 * нет». Лучше честно сказать, что нужен вход, и показать дверь.
 *
 * Имя и герой нужны не для чтения, а для того, что ребёнок отсюда унесёт:
 * взятая игра становится его, и в каталоге она подпишется им.
 */
let uid: string | null = null
let me: Author = author('', progress().champion)

/**
 * Имя ещё едет.
 *
 * Каталог читается и без него — карточки чужие, — а вот взятая отсюда игра
 * подписывается им, и подписаться она должна правильно. Ребёнок, нажавший
 * «Хочу такую же» в первые полсекунды, иначе унёс бы копию за подписью
 * «Чемпион», и увидел бы это уже в каталоге, когда её выложит.
 */
let meLoaded: Promise<unknown> = Promise.resolve()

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

// ─── список ──────────────────────────────────────────────────────────────────

/**
 * Цвет обложки — из id, как в мастерской. Одна и та же игра всегда одного
 * цвета: ребёнок, вернувшийся в каталог, узнаёт ту, в которую играл вчера,
 * раньше, чем прочитает название.
 */
const COVERS = ['#16a34a', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6'] as const

function coverOf(id: string): string {
  let sum = 0
  for (const ch of id) sum += ch.charCodeAt(0)
  return COVERS[sum % COVERS.length] ?? COVERS[0]
}

/** Счётчик на обложке. Ноль не показываем: «0 раз» — это не новость. */
function count(icon: string, n: number, title: string): HTMLElement | null {
  if (n <= 0) return null
  const el = document.createElement('span')
  el.title = title
  el.innerHTML = `${icon}${n}`
  return el
}

function card(g: Game): HTMLButtonElement {
  const own = g.ownerUid === uid
  const el = document.createElement('button')
  el.className = own ? 'game-card own' : 'game-card'
  el.type = 'button'

  const cover = document.createElement('div')
  cover.className = 'game-cover'
  cover.style.background = coverOf(g.id)
  cover.textContent = g.design?.emoji || g.title.trim().charAt(0).toUpperCase() || '?'

  if (g.shape !== 'solo') {
    const badge = document.createElement('span')
    badge.className = 'shape'
    badge.innerHTML = Icon.friends
    badge.title = 'Можно играть вдвоём'
    cover.append(badge)
  }

  const counts = document.createElement('div')
  counts.className = 'counts'
  const played = count(Icon.play, g.playedCount, 'Сколько раз играли')
  const taken = count(Icon.copy, g.remixCount, 'Сколько раз взяли себе')
  if (played) counts.append(played)
  if (taken) counts.append(taken)
  if (counts.childElementCount > 0) cover.append(counts)

  const by = document.createElement('span')
  by.className = 'by'
  by.innerHTML = avatarSvg(g.authorChampion, 1)
  cover.append(by)

  const meta = document.createElement('div')
  meta.className = 'game-meta'
  const name = document.createElement('b')
  name.textContent = g.title || 'Игра без названия'
  const sub = document.createElement('i')
  sub.textContent = own ? 'твоя игра' : g.authorName || 'чемпион'
  meta.append(name, sub)

  el.append(cover, meta)
  el.addEventListener('click', () => {
    sfx('tap')
    void openGame(g)
  })
  return el
}

let sort: CatalogSort = 'new'
let stopList: (() => void) | null = null
/** `null` — каталог не прочитался. Пустой список — прочитался и пуст. */
let games: Game[] | null = []

function renderList(): void {
  els.games.replaceChildren()
  for (const g of games ?? []) els.games.append(card(g))
  const has = (games?.length ?? 0) > 0
  els.games.hidden = !has
  els.empty.hidden = has

  /*
   * Два разных «ничего нет», и путать их нельзя. Пустой каталог — это
   * приглашение: «будь первым». Непрочитанный каталог — это поломка у нас, и
   * звать ребёнка быть первым в нём значит соврать ему и отправить делать
   * игру вместо того, чтобы показать те, что уже есть.
   */
  const broken = games === null
  els.emptyMascot.innerHTML = bipArt(broken ? 'oops' : 'happy')
  els.emptyTitle.textContent = broken ? 'Каталог не открылся' : 'Здесь пока пусто'
  els.emptyText.textContent = broken
    ? 'Это не из-за тебя. Загляни попозже — я починюсь.'
    : 'Будь первым: сделай игру и нажми «Показать всем»'
  els.emptyGo.hidden = broken

  if (has) hello()
}

/**
 * Приветствие — только когда есть на что смотреть.
 *
 * Подсказка подсвечивает сетку игр, а пустой каталог её прячет: подсветка
 * спрятанного элемента растягивается на всю ширину пустой строки и выглядит
 * поломкой. Пустому каталогу и так есть что сказать — «будь первым».
 */
function hello(): void {
  void coachOnce('catalog-hello', [
    {
      target: els.games,
      text: 'Это игры других ребят. Играй в любую, а понравится — забирай себе и переделывай как хочешь.',
      mood: 'happy',
      ok: 'Давай!',
    },
  ])
}

function subscribe(next: CatalogSort): void {
  sort = next
  els.tabNew.classList.toggle('on', next === 'new')
  els.tabTop.classList.toggle('on', next === 'top')
  stopList?.()
  stopList = watchCatalog(next, (list) => {
    games = list
    renderList()
  })
}

els.tabNew.addEventListener('click', () => {
  if (sort === 'new') return
  sfx('tap')
  subscribe('new')
})

els.tabTop.addEventListener('click', () => {
  if (sort === 'top') return
  sfx('tap')
  subscribe('top')
})

// ─── чужая игра ──────────────────────────────────────────────────────────────

let box: Sandbox | null = null
let showing: Game | null = null
/** Номер захода: ребёнок вправе уйти из игры, пока она собирается. */
let visit = 0

async function mount(g: Game): Promise<void> {
  const mine = visit
  box?.destroy()
  box = null
  els.wait.hidden = false
  els.waitTitle.textContent = 'Запускаю игру'
  els.waitText.textContent = 'Секундочку'

  const made = await sandbox(els.frame, g.files, {
    onReady: () => {
      if (mine !== visit) return
      els.wait.hidden = true
      box?.focus()
    },
    onError: () => {
      if (mine !== visit) return
      els.wait.hidden = false
      els.waitTitle.textContent = 'Эта игра не запускается'
      els.waitText.textContent = 'Возьми её себе — и попроси меня починить'
    },
  })
  if (mine !== visit) {
    made.destroy()
    return
  }
  box = made
  // На случай, если «готово» не придёт: белый прямоугольник без слов хуже.
  setTimeout(() => {
    if (mine === visit) els.wait.hidden = true
  }, 12_000)
}

async function openGame(g: Game): Promise<void> {
  visit += 1
  showing = g
  const own = g.ownerUid === uid

  els.playTitle.textContent = g.title || 'Игра без названия'
  els.playAuthor.textContent = own ? 'твоя игра' : `сделал ${g.authorName || 'чемпион'}`
  els.playFace.innerHTML = avatarSvg(g.authorChampion, 1)
  document.title = `CJ — ${g.title || 'Игра ребят'}`

  /*
   * Своя игра в каталоге — не ошибка: ребёнок нажимает на неё, чтобы
   * посмотреть, как она выглядит для других. Брать себя самого ему незачем,
   * поэтому вместо «взять» здесь дорога в свою мастерскую.
   */
  els.take.innerHTML = own ? `${Icon.pen}<span>Открыть у себя</span>` : `${Icon.copy}<span>Хочу такую же</span>`
  els.remix.hidden = own
  els.ask.hidden = true
  show('play')
  if (!own) void coachOnce('catalog-play', playTour())

  if (!own) void countPlay(g.id)

  try {
    await mount(g)
  } catch (err) {
    console.error(err)
    els.wait.hidden = false
    els.waitTitle.textContent = 'Игра не открылась'
    els.waitText.textContent = 'Попробуй другую — а эту я посмотрю позже'
    sfx('nope')
  }
}

function backToList(): void {
  visit += 1
  box?.destroy()
  box = null
  showing = null
  els.ask.hidden = true
  document.title = 'CJ — Игры ребят'
  show('list')
}

els.playBack.addEventListener('click', () => {
  sfx('tap')
  backToList()
})

els.restart.addEventListener('click', () => {
  if (!showing) return
  sfx('tap')
  void mount(showing).catch((err) => console.error(err))
})

// ─── взять себе ──────────────────────────────────────────────────────────────

/**
 * Ошибка — словами ребёнка.
 *
 * Каталог — не мастерская, ленты работы здесь нет, и показывать неудачу
 * негде, кроме подсказки с подсветкой той кнопки, которую он нажал.
 */
function nope(button: HTMLElement, err: unknown): void {
  const text = err instanceof GameError || err instanceof Error ? err.message : 'Не получилось. Попробуй ещё раз.'
  sfx('nope')
  void coach([{ target: button, text, mood: 'oops', ok: 'Ладно' }])
}

let busy = false

els.take.addEventListener('click', async () => {
  if (!showing || !uid || busy) return
  const game = showing

  // Своя игра: брать нечего, просто открываем её в мастерской.
  if (game.ownerUid === uid) {
    sfx('tap')
    location.href = `/game.html?g=${game.id}`
    return
  }

  busy = true
  els.take.disabled = true
  sfx('ok')
  speak('Забираю игру себе. Теперь её можно менять как хочешь.')
  try {
    await meLoaded
    const id = await forkGame({ uid, childId: currentChild() || null, author: me, from: game })
    location.href = `/game.html?g=${id}`
  } catch (err) {
    nope(els.take, err)
    els.take.disabled = false
    busy = false
  }
})

// ─── переделать по-своему ────────────────────────────────────────────────────

els.remix.addEventListener('click', () => {
  if (!showing) return
  sfx('tap')
  els.askText.value = ''
  els.ask.hidden = false
  els.askText.focus()
  speak('Что поменять в этой игре? Скажи или напиши своими словами.')
})

els.askBack.addEventListener('click', () => {
  sfx('tap')
  els.ask.hidden = true
})

els.askGo.addEventListener('click', async () => {
  if (!showing || !uid || busy) return
  const game = showing
  const prompt = els.askText.value.trim()
  if (!prompt) {
    sfx('nope')
    void coach([{ target: els.askText, text: 'Сначала расскажи, что поменять.', mood: 'think', ok: 'Ладно' }])
    return
  }

  busy = true
  els.askGo.disabled = true
  sfx('ok')
  try {
    await meLoaded
    const { gameId } = await remixGame({ uid, childId: currentChild() || null, author: me, from: game, prompt })
    location.href = `/game.html?g=${gameId}`
  } catch (err) {
    nope(els.askGo, err)
    els.askGo.disabled = false
    busy = false
  }
})

els.askText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    els.askGo.click()
  }
})

/**
 * Микрофон: услышанное кладём в поле, но не отправляем. Распознавание
 * ошибается, и ребёнок должен успеть увидеть, что услышали именно его.
 */
let hearing: { stop(): void } | null = null

els.askMic.addEventListener('click', () => {
  sfx('tap')
  if (hearing) {
    hearing.stop()
    return
  }
  els.askMic.classList.add('listening')
  hearing = listen({
    onText: (text) => {
      els.askText.value = text
      els.askGo.focus()
    },
    onFail: (why) => {
      sfx('nope')
      void coach([{ target: els.askMic, text: `${why} Давай напишем словами?`, mood: 'oops', ok: 'Ладно' }])
    },
    onEnd: () => {
      hearing = null
      els.askMic.classList.remove('listening')
    },
  })
  if (!hearing) els.askMic.classList.remove('listening')
})

// ─── помощь ──────────────────────────────────────────────────────────────────

/** Тур по чужой игре: сам один раз, дальше — по «?». Шаг «переделать» у своей игры спрятан, coach его выбросит. */
const playTour = (): CoachStep[] => [
  { target: els.take, text: 'Нравится? Нажми — и такая же игра станет твоей. Её можно менять как хочешь.', mood: 'happy', ok: 'Понятно' },
  ...(els.remix.hidden ? [] : [{ target: els.remix, text: 'А тут можно сразу сказать, что в ней поменять. Я сделаю тебе такую же, но по-твоему.', mood: 'idle' as const, ok: 'Ясно' }]),
]

els.help.addEventListener('click', () => {
  sfx('tap')
  if (!els.play.hidden) {
    void coach(playTour())
    return
  }
  void coach([
    { target: els.games, text: 'Это игры, которые сделали другие ребята. Нажми на любую — и играй.', mood: 'happy', ok: 'Понятно' },
    { target: els.toMine, text: 'А свои игры — вот здесь. Любую из них можно выложить сюда, чтобы в неё играли все.', mood: 'idle', ok: 'Ясно' },
  ])
})

window.addEventListener('pagehide', () => {
  stopList?.()
  box?.destroy()
})

// ─── старт ───────────────────────────────────────────────────────────────────

void (async () => {
  uid = await signedIn()
  if (!uid) {
    show('gate')
    speak('Здесь нужен вход. Нажми зелёную кнопку — и я покажу игры других ребят.')
    return
  }

  subscribe('new')
  show('list')

  // Имя и герой — из профиля ребёнка: ими подпишется игра, которую он отсюда
  // унесёт. Список игр их не ждёт, «взять себе» — ждёт.
  meLoaded = import('./backend/children')
    .then(({ listChildren }) => listChildren(uid!))
    .then((kids) => {
      const kid = kids.find((k) => k.id === currentChild()) ?? kids[0]
      if (kid) me = author(kid.name, kid.champion)
    })
    .catch(() => {})
})()
