import { WedoHub } from '../hub/wedo-hub'
import { NativeBridgeTransport, hasNativeBridge } from '../transport/native-bridge'
import { WebBluetoothTransport } from '../transport/web-bluetooth'
import { SERVICE_WEDO_HUB, SERVICE_WEDO_IO } from '../protocol/lego-services'
import { Icon } from '../ui/icons'
import { speak, voiceOn, stopSpeaking } from '../ui/speak'
import type { PilotMedia } from '../lesson/pilot-media'
import type { CodeStage } from './code'
import '../ui/dimetrodon-pilot.css'
import type { Button, Scene } from '../../shared/assist-lesson/local.ts'

/** Программа пилота вместе с тем, что про неё знает Бип. */
export type WedoPilotStage = CodeStage & {
  scene(): Scene
  element(name: Button): Element | null
}

export function createWedoPilot(host: HTMLElement, onDone: () => void, assets: PilotMedia): WedoPilotStage {
  host.classList.add('wedo-pilot-stage')
  const config = { services: [SERVICE_WEDO_HUB, SERVICE_WEDO_IO] }
  const hub = new WedoHub(hasNativeBridge() ? new NativeBridgeTransport(config) : new WebBluetoothTransport(config))
  let simulation = false, running = false, manualDone = false, programDone = false
  let seconds = 1, sequence: number[] = [], runToken = 0
  let narration: HTMLAudioElement | null = null
  const narrate = (name: string) => {
    narration?.pause(); stopSpeaking(); if (!voiceOn()) return
    const url = (assets.audio.ru as Record<string, string>)[name]; if (!url) return
    narration = new Audio(url); void narration.play().catch(() => undefined)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  host.innerHTML = `<section class="dima-control">
    <div class="dima-control-head"><h2>Оживим Диму!</h2><span class="dima-mode">WeDo 2.0</span></div>
    <div class="dima-track"><img src="/art/lesson-dimetrodon.png" alt="Робот Дима"><div class="dima-station">🏁</div></div>
    <p class="dima-status" role="status">Подключи хаб или попробуй на экране.</p>
    <div class="dima-connection"><button class="btn dima-connect">${Icon.bluetooth} Подключить WeDo</button><button class="btn dima-demo">${Icon.play} На экране</button></div>
    <div class="dima-manual"><button class="dima-hold" aria-label="Держи — мотор работает. Отпусти — стоп" disabled>${Icon.play}<span>Держи</span></button><button class="dima-halt" aria-label="Остановить">${Icon.stop}</button></div>
    <button class="btn primary dima-to-program" hidden>${Icon.puzzle} Составим команды</button>
    <div class="dima-program" hidden><div class="dima-slots" aria-label="Твоя программа"></div><div class="dima-palette"></div><div class="dima-durations" aria-label="Длительность ожидания">${[1,2,3].map(n => `<button data-seconds="${n}" aria-label="${n} секунд" class="${n === 1 ? 'selected' : ''}">${'●'.repeat(n)}</button>`).join('')}</div><div class="dima-program-actions"><button class="btn dima-clear" aria-label="Собрать заново">${Icon.prev}</button><button class="btn primary dima-run" disabled>${Icon.play} Пуск</button></div></div>
    <button class="btn primary huge dima-finish" hidden>${Icon.check} Получилось!</button>
  </section>`
  const q = <T extends HTMLElement>(s: string) => host.querySelector<T>(s)!
  const status = q('.dima-status')
  const hold = q<HTMLButtonElement>('.dima-hold')
  const connect = q<HTMLButtonElement>('.dima-connect')
  const run = q<HTMLButtonElement>('.dima-run')
  const robot = q<HTMLImageElement>('.dima-track img')
  const announce = (text: string) => { status.textContent = text; speak(text, { force: true }) }
  function paint(): void {
    hold.disabled = !simulation && !hub.motorReady
    run.disabled = sequence.length !== 3 || running || (!simulation && !hub.motorReady)
    q('.dima-mode').textContent = simulation ? 'На экране' : hub.connected ? 'WeDo подключён' : 'WeDo 2.0'
    q<HTMLButtonElement>('.dima-to-program').hidden = !manualDone || !q('.dima-program').hidden
    q<HTMLButtonElement>('.dima-finish').hidden = !programDone
    robot.classList.toggle('moving', running && simulation)
    hold.classList.toggle('held', running)
  }
  async function stop(): Promise<void> {
    runToken++; clearTimeout(timer); running = false; paint()
    try { await hub.stop() } catch { announce('Связь прервалась. Проверь, что робот остановился.'); await hub.disconnect().catch(() => undefined) }
  }
  hub.onError = () => { void stop() }
  hub.onChange = () => {
    if (!hub.motorReady) { void stop(); programDone = false }
    if (!simulation) status.textContent = hub.motorReady ? 'Держи зелёную кнопку. Отпусти — стоп.' : hub.connected ? 'Вынь и вставь штекер мотора в хаб.' : 'Подключи хаб WeDo 2.0.'
    paint()
  }
  connect.onclick = async () => {
    await stop(); simulation = false; connect.disabled = true
    try { await hub.connect(); hub.onChange() } catch (e) { announce(e instanceof Error ? e.message : 'Не удалось подключиться. Попробуй ещё раз.') }
    finally { connect.disabled = false; paint() }
  }
  q<HTMLButtonElement>('.dima-demo').onclick = async () => {
    await stop(); await hub.disconnect().catch(() => undefined); simulation = true
    status.textContent = 'Тренировка на экране. Держи — идёт, отпусти — стоп.'; narrate('play'); paint()
  }
  const beginHold = async () => {
    if (running || hold.disabled) return
    const token = ++runToken
    running = true; paint()
    try {
      if (!simulation) await hub.start()
      if (token !== runToken) return
      manualDone = true
      timer = setTimeout(() => { void stop() }, 8000)
    } catch (e) { await stop(); announce(e instanceof Error ? e.message : 'Мотор не запустился.') }
  }
  hold.onpointerdown = (e) => { if (e.button !== 0) return; hold.setPointerCapture(e.pointerId); void beginHold() }
  hold.onpointerup = hold.onpointercancel = hold.onlostpointercapture = () => { void stop() }
  hold.onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); void beginHold() } }
  hold.onkeyup = (e) => { if (e.key === ' ' || e.key === 'Enter') void stop() }
  q<HTMLButtonElement>('.dima-halt').onclick = () => { void stop() }
  q<HTMLButtonElement>('.dima-to-program').onclick = async () => {
    await stop(); q('.dima-manual').hidden = true; q('.dima-program').hidden = false
    status.textContent = 'Мотор → ждём → стоп'; narrate('program'); paint()
  }
  const blocks = [{ icon: Icon.play, label: 'Мотор' }, { icon: '⏳', label: 'Ждём' }, { icon: Icon.stop, label: 'Стоп' }]
  function renderSequence(): void {
    q('.dima-slots').innerHTML = [0,1,2].map((_,i) => `<span class="dima-block ${sequence[i] === undefined ? 'empty' : `block-${sequence[i]}`}">${sequence[i] === undefined ? '＋' : blocks[sequence[i]!]!.icon}</span>`).join('<b>→</b>')
    q('.dima-palette').innerHTML = blocks.map((b,i) => `<button class="dima-block block-${i}" data-block="${i}" aria-label="${b.label}">${b.icon}<small>${b.label}</small></button>`).join('')
    for (const btn of host.querySelectorAll<HTMLButtonElement>('[data-block]')) btn.onclick = () => {
      const n = Number(btn.dataset.block)
      if (n === sequence.length) { sequence.push(n); renderSequence() }
      else announce(sequence.length === 0 ? 'Сначала включим мотор.' : sequence.length === 1 ? 'Теперь выбери ожидание.' : 'В конце нужен стоп.')
    }
    paint()
  }
  for (const btn of host.querySelectorAll<HTMLButtonElement>('[data-seconds]')) btn.onclick = () => {
    if (running) return
    seconds = Number(btn.dataset.seconds)
    for (const item of host.querySelectorAll('[data-seconds]')) item.classList.toggle('selected', item === btn)
    programDone = false; paint()
  }
  q<HTMLButtonElement>('.dima-clear').onclick = async () => { await stop(); sequence = []; programDone = false; renderSequence() }
  run.onclick = async () => {
    if (run.disabled) return
    const token = ++runToken; running = true; programDone = false; paint()
    try {
      if (!simulation) await hub.start(seconds * 1000)
      if (token !== runToken) return
      timer = setTimeout(() => { void (async () => {
        if (token !== runToken) return
        await stop(); programDone = true; announce(simulation ? 'Команды выполнены на экране!' : 'Программа закончилась. Проверь: робот остановился?'); paint()
      })() }, seconds * 1000)
    } catch (e) { await stop(); announce(e instanceof Error ? e.message : 'Не получилось запустить мотор.') }
  }
  q<HTMLButtonElement>('.dima-finish').onclick = async () => { await stop(); onDone() }
  const hidden = () => { if (document.hidden) void stop() }
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('blur', () => { void stop() })
  window.addEventListener('pagehide', () => { void hub.disconnect() })
  renderSequence()

  function screen(): Scene['screen'] {
    if (programDone) return 'done'
    if (!q('.dima-program').hidden) return 'program'
    if (simulation || hub.connected) return 'hold'
    return 'connect'
  }

  return {
    scene: (): Scene => {
      const now = screen()
      const said: Record<string, string> = {
        connect: 'Подключи хаб или попробуй на экране.',
        hold: 'Держи зелёную кнопку — робот идёт. Отпусти — стоп. Попробуй дойти до флажка.',
        program: 'Составь команды: мотор, ожидание, стоп. Выбери время и нажми «Пуск». Пока идёт ожидание, мотор продолжает крутиться.',
        done: 'Команды выполнены! Жми «Получилось!».',
      }
      return {
        part: 'play',
        screen: now,
        index: ['connect', 'hold', 'program', 'done'].indexOf(now),
        total: 4,
        title: 'Оживим Диму!',
        text: status.textContent,
        said: said[now] ?? null,
        task: now === 'hold' ? 'Держи кнопку и доведи робота до флажка.' : now === 'program' ? 'Поставь три команды по порядку: «Мотор», «Ждём», «Стоп» — и нажми «Пуск».' : null,
        options: now === 'program' ? ['Мотор', 'Ждём', 'Стоп'] : [],
        answer: now === 'program' ? 'Мотор, Ждём, Стоп' : null,
        solved: now === 'done' || (now === 'hold' && manualDone),
        canNext: false,
        canPrev: false,
        video: null,
        status: status.textContent,
        hub: { connected: hub.connected, motorReady: hub.motorReady, simulation },
        program: { placed: sequence.length, seconds },
      }
    },
    element: (name: Button): Element | null => {
      const visible = (sel: string): Element | null => {
        const el = host.querySelector<HTMLElement>(sel)
        return el && !el.hidden && !el.closest('[hidden]') ? el : null
      }
      switch (name) {
        case 'connect': return visible('.dima-connect')
        case 'demo': return visible('.dima-demo')
        case 'hold': return visible('.dima-hold')
        case 'halt': return visible('.dima-halt')
        case 'palette': return visible('.dima-palette')
        case 'durations': return visible('.dima-durations')
        case 'run': return visible('.dima-run')
        case 'clear': return visible('.dima-clear')
        case 'finish': return visible('.dima-finish') ?? visible('.dima-to-program')
        default: return null
      }
    },
    resize: paint,
    leave: () => { narration?.pause(); stopSpeaking(); void stop() },
    introDone: Promise.resolve(),
    async showIntro() {
      narration?.pause()
      await stop()
      announce(q('.dima-program').hidden
        ? 'Подключи хаб или выбери «На экране». Держи зелёную кнопку — робот идёт. Отпусти — стоп.'
        : 'Составь команды: мотор, ожидание, стоп. Выбери время и нажми «Пуск».')
    },
  }
}
