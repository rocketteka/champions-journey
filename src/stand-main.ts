import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/game.css'
import './ui/stand.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { themeButton } from './ui/theme'
import { DEMOS } from './game/demos'
import { engine, type Engine } from './game/net/engine'
import { fakeHub, type FakeHub } from './game/net/fake'
import { DEFAULT_ICE, memorySignalers, rtcWire, type RtcWire } from './game/net/rtc'
import type { PlayerInfo, Presence, Shape, Wire } from './game/net/types'
import { sandbox, type Sandbox } from './game/sandbox'
import type { GameFiles } from './game/types'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Стенд: два айфрейма на одной странице, соединённые без сети.
 *
 * Мультиплеер нельзя проверить, глядя в один экран, и это тормозит
 * разработку сильнее всего остального. Поэтому стенд построен первым: два
 * игрока, тот же движок (`net/engine.ts`) и та же обвязка (`room-shell.js`),
 * что в настоящей комнате, — только провод фальшивый, с ручками задержки и
 * потерь. Или настоящий WebRTC, соединённый сам с собой: рукопожатие через
 * память, пакеты — через настоящий канал.
 *
 * Игра — одна из трёх встроенных (`demos.ts`), по одной на форму, или своя
 * по `?g=<id>`, если родитель вошёл.
 */

const style = document.createElement('style')
style.textContent = BRAND_CSS
document.head.append(style)

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

$('logo').innerHTML = LOGO
$('theme-slot').append(themeButton())

const els = {
  panel: $('panel'),
  demo: $<HTMLSelectElement>('demo'),
  transport: $<HTMLSelectElement>('transport'),
  latency: $<HTMLInputElement>('latency'),
  jitter: $<HTMLInputElement>('jitter'),
  loss: $<HTMLInputElement>('loss'),
  latencyOut: $('latency-out'),
  jitterOut: $('jitter-out'),
  lossOut: $('loss-out'),
  go: $<HTMLButtonElement>('go'),
  cut: $<HTMLButtonElement>('cut'),
  back: $<HTMLButtonElement>('back'),
  hint: $('hint'),
  frameHost: $('frame-host'),
  frameGuest: $('frame-guest'),
  stateHost: $('state-host'),
  stateGuest: $('state-guest'),
}

const HOST: PlayerInfo = { id: 'host_1', name: 'Лиса', champion: 'fox' }
const GUEST: PlayerInfo = { id: 'guest_1', name: 'Кот', champion: 'cat' }

interface Side {
  readonly info: PlayerInfo
  readonly engine: Engine
  readonly box: Sandbox
  readonly state: HTMLElement
}

let hub: FakeHub | null = null
let sides: Side[] = []
let wires: RtcWire[] = []

// ─── ручки ───────────────────────────────────────────────────────────────────

for (const d of DEMOS) {
  const opt = document.createElement('option')
  opt.value = d.shape
  opt.textContent = `${d.emoji} ${d.title} · ${d.shape}`
  els.demo.append(opt)
}

const knobs = { latency: 40, jitter: 15, loss: 0 }

function readKnobs(): void {
  knobs.latency = Number(els.latency.value)
  knobs.jitter = Number(els.jitter.value)
  knobs.loss = Number(els.loss.value) / 100
  els.latencyOut.textContent = String(knobs.latency)
  els.jitterOut.textContent = String(knobs.jitter)
  els.lossOut.textContent = els.loss.value
  // Ручки крутятся прямо во время партии: объект один и тот же.
  if (hub) Object.assign(hub.knobs, knobs)
}
for (const el of [els.latency, els.jitter, els.loss]) el.addEventListener('input', readKnobs)
readKnobs()

els.transport.addEventListener('change', () => {
  els.panel.classList.toggle('rtc', els.transport.value === 'rtc')
})

// ─── своя игра ───────────────────────────────────────────────────────────────

/**
 * Своя игра вместо встроенной.
 *
 * `?g=<id>` — из базы; нужен вход родителя, и без него молча остаёмся на
 * встроенных: стенд обязан работать и без базы. `?src=<url>` — файл
 * `{ files, shape }` откуда угодно: так на стенд попадает игра, которую
 * только что написала модель в `scripts/try-worker.mjs`, ещё до базы.
 */
async function ownGame(): Promise<{ files: GameFiles; shape: Shape } | null> {
  const params = new URLSearchParams(location.search)
  const src = params.get('src')
  const id = params.get('g')
  try {
    let own: { files: GameFiles; shape: Shape; title: string } | null = null
    if (src) {
      const json = (await (await fetch(src)).json()) as { files: GameFiles; shape?: Shape; design?: { title?: string; multiplayer?: { shape?: Shape } } }
      own = { files: json.files, shape: json.shape ?? json.design?.multiplayer?.shape ?? 'score', title: json.design?.title ?? src }
    } else if (id) {
      const { currentUser } = await import('./backend/auth')
      if (!(await currentUser())) return null
      const { fetchGame } = await import('./game/store')
      const game = await fetchGame(id)
      own = { files: game.files, shape: game.shape, title: game.title }
    }
    if (!own) return null
    const opt = document.createElement('option')
    opt.value = 'own'
    opt.textContent = `🎮 ${own.title} · ${own.shape}`
    els.demo.prepend(opt)
    els.demo.value = 'own'
    return own
  } catch (err) {
    console.error(err)
    return null
  }
}

let own: { files: GameFiles; shape: Shape } | null = null

// ─── партия ──────────────────────────────────────────────────────────────────

function stop(): void {
  for (const s of sides) {
    s.engine.close()
    s.box.destroy()
  }
  for (const w of wires) w.close()
  sides = []
  wires = []
  hub = null
  els.cut.hidden = true
  els.back.hidden = true
}

function paintStates(): void {
  for (const s of sides) {
    const peers = s.engine.peers()
    const linked = peers.filter((p) => p.linked)
    const words = linked.length > 0 ? `в игре: ${linked.map((p) => `${p.name} (${p.score})`).join(', ')}` : peers.length > 0 ? 'ждём провод' : 'один'
    s.state.textContent = `${s.engine.isHost ? 'ведущий' : 'гость'} · очки ${s.engine.myScore()} · ${words}`
    s.state.classList.toggle('on', linked.length > 0)
  }
}

async function play(): Promise<void> {
  stop()
  const chosen = els.demo.value === 'own' && own ? own : (DEMOS.find((d) => d.shape === els.demo.value) ?? DEMOS[0]!)
  const shape = chosen.shape
  const rtc = els.transport.value === 'rtc'

  hub = fakeHub({ ...knobs })
  const a = hub.join(HOST)
  const b = hub.join(GUEST)

  let hostWire: Wire = a.wire
  let guestWire: Wire = b.wire
  if (rtc) {
    // Настоящий WebRTC, сам с собой: присутствие и сигналы через память,
    // пакеты — по настоящему каналу. Проверяет рукопожатие и оба канала.
    const sig = memorySignalers()
    const ice = async () => DEFAULT_ICE
    const h = rtcWire({ me: HOST.id, isHost: true, signaler: sig.a, iceServers: ice })
    const g = rtcWire({ me: GUEST.id, isHost: false, signaler: sig.b, iceServers: ice })
    wires = [h, g]
    hostWire = h
    guestWire = g
    h.connect(GUEST.id)
  }

  const make = async (info: PlayerInfo, presence: Presence, wire: Wire, frame: HTMLElement, state: HTMLElement): Promise<Side> => {
    const eng = engine({ me: info, hostId: HOST.id, shape, presence, wire })
    const box = await sandbox(frame, chosen.files, {
      onError: (m) => {
        state.textContent = `не собралось: ${m}`
      },
    })
    eng.attach(box.bridge)
    eng.onChange(paintStates)
    return { info, engine: eng, box, state }
  }

  els.hint.textContent = 'Собираю обе песочницы…'
  sides = await Promise.all([
    make(HOST, a.presence, hostWire, els.frameHost, els.stateHost),
    make(GUEST, b.presence, guestWire, els.frameGuest, els.stateGuest),
  ])
  for (const s of sides) s.engine.start()
  paintStates()
  els.hint.textContent = rtc
    ? 'Партия идёт по настоящему WebRTC. Оборвать гостя — закрыть его канал.'
    : 'Партия идёт. Крути задержку и потери прямо сейчас — игра должна это пережить.'
  els.cut.hidden = false
  els.back.hidden = true
}

els.go.addEventListener('click', () => {
  els.go.disabled = true
  play()
    .catch((err) => {
      console.error(err)
      els.hint.textContent = `Не вышло: ${err instanceof Error ? err.message : String(err)}`
    })
    .finally(() => {
      els.go.disabled = false
    })
})

/** Разрыв: гость пропадает у ведущего так же, как при закрытой вкладке. */
els.cut.addEventListener('click', () => {
  if (wires.length > 0) {
    // У настоящего провода обрыв — это закрытое соединение, назад дороги нет:
    // в комнате его открыл бы заново ведущий, здесь — новая партия.
    for (const w of wires) w.drop(w === wires[0] ? GUEST.id : HOST.id)
    els.cut.hidden = true
    return
  }
  hub?.setOnline(GUEST.id, false)
  els.cut.hidden = true
  els.back.hidden = false
})

els.back.addEventListener('click', () => {
  hub?.setOnline(GUEST.id, true)
  els.cut.hidden = false
  els.back.hidden = true
})

void ownGame().then((g) => {
  own = g
})
