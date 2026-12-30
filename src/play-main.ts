import './ui/theme.css'
import './ui/game.css'
import './ui/party.css'
import './ui/play.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { Icon } from './ui/icons'
import { bipArt, MASCOT_CSS } from './ui/mascot'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'
import { avatarSvg } from './curriculum/avatars'
import { MAIN_ORIGIN } from './backend/config'
import type { Child } from './backend/children'
import { lobby, type Lobby } from './game/lobby'
import { fetchRoom, playerId, resolveCode, type PlayerInfo, type Room } from './game/net'
import { sandbox, type Sandbox } from './game/sandbox'
import { countPlay, fetchGame } from './game/store'
import { GameError, type GameFiles } from './game/types'

/**
 * Площадка друга: чужая игра по ссылке и игра вдвоём.
 *
 * Ссылка — это идентификатор игры и, если зовут в партию, идентификатор
 * комнаты:
 *
 *   /play.html?g=<gameId>              просто поиграть
 *   /play.html?g=<gameId>&r=<roomId>   зовут в комнату прямо сейчас
 *   /play.html                         ввести код, который сказал друг
 *
 * Второй игрок — такой же ребёнок нашей системы: у его родителя есть
 * аккаунт, у него профиль внутри. Анонимного входа нет (docs/MULTIPLAYER.md):
 * мы знаем обоих детей поимённо и показываем настоящих чемпионов.
 *
 * Вход — здесь же, а не на странице родителя. В продакшене площадка живёт
 * на втором сайте Hosting, у него свой origin и своя сессия: вход на главном
 * сайте сюда не доехал бы. Поэтому кнопка «Войти» открывает окно Google
 * прямо тут, и это единственное действие взрослого на детской странице.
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
  back: $<HTMLAnchorElement>('back'),
  loadingBack: $<HTMLAnchorElement>('loading-back'),
  brand: $<HTMLAnchorElement>('brand'),
  brandSub: $('brand-sub'),
  voice: $<HTMLButtonElement>('voice'),
  loading: $('loading'),
  gate: $('gate'),
  gateMascot: $('gate-mascot'),
  gateGo: $<HTMLButtonElement>('gate-go'),
  setup: $('setup'),
  setupMascot: $('setup-mascot'),
  setupGo: $<HTMLAnchorElement>('setup-go'),
  who: $('who'),
  kids: $('kids'),
  code: $('code'),
  codeMascot: $('code-mascot'),
  codeText: $<HTMLInputElement>('code-text'),
  codeGo: $<HTMLButtonElement>('code-go'),
  codeHint: $('code-hint'),
  desk: $('desk'),
  party: $('party'),
  lobby: $('lobby'),
  frame: $('frame'),
  wait: $('wait'),
  waitMascot: $('wait-mascot'),
  waitTitle: $('wait-title'),
  waitText: $('wait-text'),
  gone: $('gone'),
  goneMascot: $('gone-mascot'),
  goneTitle: $('gone-title'),
  goneText: $('gone-text'),
  goneGo: $<HTMLAnchorElement>('gone-go'),
}

$('logo').innerHTML = LOGO
$('theme-slot').append(themeButton())
els.brand.href = `${MAIN_ORIGIN}/index.html`
els.back.innerHTML = Icon.prev
els.back.href = `${MAIN_ORIGIN}/game.html`
els.loadingBack.innerHTML = `${Icon.prev}<span>К моим играм</span>`
els.loadingBack.href = `${MAIN_ORIGIN}/game.html`
els.gateGo.innerHTML = `${Icon.play}<span>Войти</span>`
els.codeGo.innerHTML = `${Icon.play}<span>Играть</span>`
// На заставках Бип крупный, пластилиновый: он здесь персонаж, а не значок.
els.gateMascot.innerHTML = bipArt('wave')
els.setupMascot.innerHTML = bipArt('think')
els.codeMascot.innerHTML = bipArt('happy')
els.goneMascot.innerHTML = bipArt('oops')
els.waitMascot.innerHTML = bipArt('think')
els.setupGo.href = `${MAIN_ORIGIN}/account.html`
els.goneGo.href = `${MAIN_ORIGIN}/game.html`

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

type Screen = 'loading' | 'gate' | 'setup' | 'who' | 'code' | 'desk' | 'gone'

function show(screen: Screen): void {
  for (const s of ['loading', 'gate', 'setup', 'who', 'code', 'desk', 'gone'] as const) els[s].hidden = s !== screen
  clearTimeout(stuck)
  els.loadingBack.hidden = true
  // Заставка не крутится вечно: через 10 секунд под ней появляется выход.
  if (screen === 'loading') stuck = setTimeout(() => { els.loadingBack.hidden = false }, 10_000)
}
let stuck: ReturnType<typeof setTimeout> | undefined
const inApp = location.protocol === 'robolab:'

const params = new URLSearchParams(location.search)
const gameId = params.get('g')
const roomId = params.get('r')

// ─── кто перед экраном ───────────────────────────────────────────────────────

let uid: string | null = null
let child: Child | null = null

const me = (): PlayerInfo => ({
  id: playerId(uid ?? '', child?.id ?? ''),
  name: child?.name ?? 'Друг',
  champion: child?.champion ?? 'bolt',
})

function fail(err: unknown, title = 'Не открылось'): void {
  const text = err instanceof GameError || err instanceof Error ? err.message : 'Что-то пошло не так'
  els.goneTitle.textContent = title
  els.goneText.textContent = text
  els.goneGo.textContent = 'Сделать свою игру'
  show('gone')
  sfx('nope')
  speak(`${title}. ${text}`)
}

/**
 * Взрослый входит здесь. Отменил окно — ничего не случилось, остаёмся на
 * том же экране; всё остальное показываем словами.
 */
els.gateGo.addEventListener('click', async () => {
  sfx('tap')
  // В приложении окна Google у страницы нет: вход — у нативного кабинета.
  if (inApp) {
    location.href = '/account.html'
    return
  }
  els.gateGo.disabled = true
  try {
    const { signIn } = await import('./backend/auth')
    await signIn('google')
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err)
    if (!raw.includes('popup-closed') && !raw.includes('cancelled')) {
      speak('Не получилось войти. Попробуй ещё раз.')
    }
  } finally {
    els.gateGo.disabled = false
  }
})

function pickKid(kids: Child[]): void {
  els.kids.replaceChildren()
  for (const k of kids) {
    const card = document.createElement('button')
    card.className = 'kid-card'
    card.type = 'button'
    const face = document.createElement('span')
    face.className = 'face'
    face.innerHTML = avatarSvg(k.champion, 1)
    const name = document.createElement('b')
    name.textContent = k.name
    card.append(face, name)
    card.addEventListener('click', () => {
      sfx('ok')
      child = k
      void go()
    })
    els.kids.append(card)
  }
  show('who')
  speak('Кто играет? Нажми на себя.')
}

// ─── куда идём ───────────────────────────────────────────────────────────────

let box: Sandbox | null = null
let party: Lobby | null = null
let goneOnce = false

async function mount(files: GameFiles): Promise<Sandbox> {
  box?.destroy()
  els.wait.hidden = false
  box = await sandbox(els.frame, files, {
    onReady: () => {
      els.wait.hidden = true
      box?.focus()
    },
    onError: () => {
      els.waitTitle.textContent = 'Игра не запускается'
      els.waitText.textContent = 'Скажи другу: пусть попросит поправить её'
    },
  })
  // На случай, если «готово» не придёт: белый прямоугольник без слов хуже.
  setTimeout(() => {
    els.wait.hidden = true
  }, 12_000)
  return box
}

async function go(): Promise<void> {
  if (goneOnce || !uid || !child) return
  goneOnce = true

  if (roomId) return joinParty(roomId)
  if (gameId) return playAlone(gameId)
  show('code')
  els.codeText.focus()
  speak('Введи код, который сказал друг.')
}

/** Просто поиграть в чужую игру. */
async function playAlone(id: string): Promise<void> {
  show('desk')
  try {
    const game = await fetchGame(id)
    if (game.visibility === 'private') throw new GameError('Эту игру спрятали', false)
    els.brandSub.textContent = game.title
    document.title = `CJ — ${game.title}`
    void countPlay(game.id)
    await mount(game.files)
  } catch (err) {
    fail(err, 'Игра не открылась')
  }
}

/** Зовут в комнату: лобби, потом партия. */
async function joinParty(id: string): Promise<void> {
  if (!uid || !child) return
  show('desk')
  let room: Room
  try {
    room = await fetchRoom(id)
  } catch (err) {
    fail(err, 'Комната закрылась')
    return
  }
  if (room.status === 'closed') {
    fail(new GameError('Хозяин уже вышел из игры. Хочешь сделать такую же себе?', false), 'Комната закрылась')
    return
  }
  els.brandSub.textContent = room.title
  document.title = `CJ — ${room.title}`

  // Игру показываем сразу, пока идёт лобби: пусть под плёнкой уже живёт.
  await mount(room.files).catch((err) => fail(err, 'Игра не открылась'))

  party = lobby({
    roomId: id,
    role: 'guest',
    uid,
    childId: child.id,
    me: me(),
    overlay: els.lobby,
    bar: els.party,
    onStart: (eng, r) => {
      void mount(r.files).then((b) => eng.attach(b.bridge)).catch((err) => fail(err, 'Игра не открылась'))
    },
    onClosed: (why) => {
      party = null
      box?.destroy()
      box = null
      if (why === 'host-left' || why === 'gone') {
        fail(new GameError('Хозяин вышел из игры. Хочешь сделать такую же себе?', false), 'Комната закрылась')
      } else {
        els.goneTitle.textContent = 'Игра вдвоём закончилась'
        els.goneText.textContent = 'Было здорово! Хочешь сделать свою игру?'
        show('gone')
        speak('Игра закончилась. Было здорово!')
      }
    },
  })
  const eng = party.engine
  if (eng && box) eng.attach(box.bridge)
}

// ─── код от друга ────────────────────────────────────────────────────────────

els.codeGo.addEventListener('click', async () => {
  const raw = els.codeText.value.trim()
  if (raw.length < 5) {
    sfx('nope')
    els.codeHint.textContent = 'Нужно пять знаков'
    return
  }
  sfx('tap')
  els.codeGo.disabled = true
  try {
    const found = await resolveCode(raw)
    if (!found) {
      sfx('nope')
      els.codeHint.textContent = 'Такого кода нет. Спроси у друга ещё раз'
      speak('Такого кода нет. Спроси у друга ещё раз.')
      return
    }
    const room = await fetchRoom(found)
    location.href = `/play.html?g=${room.gameId}&r=${room.id}`
  } catch (err) {
    els.codeHint.textContent = err instanceof Error ? err.message : 'Не получилось'
  } finally {
    els.codeGo.disabled = false
  }
})

els.codeText.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    els.codeGo.click()
  }
})

// ─── старт ───────────────────────────────────────────────────────────────────

/**
 * Состояние сессии — живое: родитель вошёл в окне Google, и экран должен
 * смениться сам. Детей несколько — «кто играет?», один — сразу дальше.
 */
void (async () => {
  show('loading')
  // Внутри приложения у страницы своей сессии Firebase нет: сначала входим
  // пропуском от нативной части (как игры и каталог), иначе сессия ждёт
  // родителя, которого здесь никто не впустит, и заставка крутится вечно.
  let nativeChild: string | null = null
  if (inApp) {
    const { currentUser } = await import('./backend/auth')
    const { nativeWho } = await import('./make/api')
    await currentUser().catch((err) => console.error(err))
    // Кто играет, на планшете уже решено: ребёнка выбрали в приложении.
    nativeChild = (await nativeWho())?.childId ?? null
  }
  const { initSession, onSession } = await import('./backend/session')
  initSession()
  onSession((s) => {
    switch (s.kind) {
      case 'loading':
        show('loading')
        return
      case 'signed-out':
        uid = null
        child = null
        goneOnce = false
        party?.close()
        show('gate')
        speak('Здесь нужен вход. Нажми зелёную кнопку — и поиграем вместе.')
        return
      case 'unapproved':
      case 'onboarding':
        uid = s.user.uid
        show('setup')
        return
      case 'ready':
        uid = s.user.uid
        if (goneOnce) return
        if (!child && nativeChild) child = s.children.find((k) => k.id === nativeChild) ?? null
        if (s.children.length > 1 && !child) pickKid(s.children)
        else {
          child = child ?? s.child
          void go()
        }
        return
    }
  })
})()

window.addEventListener('pagehide', () => {
  party?.close()
})
