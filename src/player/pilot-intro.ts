import type { SlidesStage, SlidesStageOptions } from './slides'
import type { PilotMedia } from '../lesson/pilot-media'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { voiceOn, speak, stopSpeaking } from '../ui/speak'
import '../ui/dimetrodon-pilot.css'
import type { Button, Scene } from '../../shared/assist-lesson/local.ts'

/**
 * Что звучит в каждой сцене — для Бипа: мультик он не видит, а спрашивают
 * ровно про него («зачем парус?»). Слова — из сценария
 * `docs/concepts/dimetrodon-pilot-60s.md`; поменяли озвучку — поменяйте и здесь.
 */
const SAID: readonly string[] = [
  'Привет! Я Дима. Давай знакомиться! Я диметродон. Я жил, когда динозавров ещё не было! Посмотри: четыре лапы, длинный хвост и огромный парус! А если я спрячусь, ты узнаешь меня?',
  'Найди мой оранжевый парус!',
  'Как люди узнали, каким я был? Помогли ископаемые! Эти длинные косточки поддерживали мой парус. Учёные изучают находки и восстанавливают облик древних животных. Зачем нужен парус, ещё исследуют. Поможешь собрать находку?',
  'Нажми на кусочек, потом на пустое место.',
  'Теперь соберём моего робота! Узнаёшь парус? Мотор вращается. Механизм передаёт движение лапам. Нажмёшь — робот пойдёт. Отпустишь — остановится. Поможешь роботу дойти до станции? Давай строить!',
  'Теперь соберём робота Диму!',
]
const SCREENS: readonly Scene['screen'][] = ['episode', 'find', 'episode', 'puzzle', 'episode', 'ready']
const TASKS: readonly (string | null)[] = [null, 'Найди Диму: нажми туда, где он прячется за листьями.', null, 'Собери находку: кусочек скелета с высокими косточками поставь на пустое место.', null, null]
const FIND_CHOICES = ['Камень', 'Оранжевый парус', 'Растения']

/** Single active scene: no hidden video downloads, playback or offscreen canvases. */
export function createPilotIntro(options: Omit<SlidesStageOptions, 'deck'> & { assets: PilotMedia }): SlidesStage {
  const assets = options.assets
  const { host } = options
  const key = `robolab.pilot.v1.${options.lessonId}`
  const saved = new URLSearchParams(location.search).get('intro') === 'start' ? 0 : Number(localStorage.getItem(key) ?? 0)
  let index = Number.isInteger(saved) ? Math.max(0, Math.min(5, saved)) : 0
  let unlocked = index
  let audio: HTMLAudioElement | null = null
  let video: HTMLVideoElement | null = null
  let cleanup = () => undefined as void
  let active = true
  let completed = options.watched
  const labels = ['Знакомство', 'Найди Диму', 'Следы прошлого', 'Собери находку', 'Оживим робота', 'Пора строить']
  /** Задание текущей сцены выполнено; мультик не загрузился — для Бипа. */
  let solved = false
  let failed = false

  function hush(): void { audio?.pause(); audio = null; video?.pause(); stopSpeaking() }
  function say(name: string, fallback: string): void {
    audio?.pause(); stopSpeaking()
    if (!voiceOn()) return
    const url = (assets.audio.ru as Record<string, string>)[name]
    if (!url) { speak(fallback); return }
    audio = new Audio(url)
    audio.play().catch(() => { if (active) speak(fallback) })
  }
  function advance(): void {
    unlocked = Math.max(unlocked, index + 1)
    index = Math.min(5, index + 1)
    localStorage.setItem(key, String(index))
    render()
  }
  function render(): void {
    hush(); cleanup(); active = true
    solved = false; failed = false
    host.classList.add('dima-intro')
    host.innerHTML = `<div class="dima-scene"></div><nav class="dima-nav"><button class="icon-btn big dima-back" aria-label="Назад">${Icon.prev}</button><div class="dima-dots" aria-label="${labels[index]}">${labels.map((_, i) => `<i class="${i <= index ? 'lit' : ''}"></i>`).join('')}</div><button class="icon-btn big dima-repeat" aria-label="Повторить">${Icon.speaker}</button><button class="icon-btn big primary dima-next" aria-label="Дальше" disabled>${Icon.next}</button></nav>`
    const scene = host.querySelector<HTMLElement>('.dima-scene')!
    const next = host.querySelector<HTMLButtonElement>('.dima-next')!
    const back = host.querySelector<HTMLButtonElement>('.dima-back')!
    const repeat = host.querySelector<HTMLButtonElement>('.dima-repeat')!
    back.disabled = index === 0
    back.onclick = () => { index--; render() }
    next.onclick = advance
    const allowNext = () => { unlocked = Math.max(unlocked, index + 1); next.disabled = false; next.classList.add('dima-breathe') }

    if (index === 0 || index === 2 || index === 4) {
      const episode = Math.floor(index / 2)
      scene.innerHTML = `<video playsinline preload="none" poster="${assets.poster}" aria-label="${labels[index]}"></video><button class="dima-play" aria-label="Смотреть">${Icon.play}</button><div class="dima-video-progress"><i></i></div>`
      video = scene.querySelector('video')!
      const clip = video
      const play = scene.querySelector<HTMLButtonElement>('.dima-play')!
      clip.src = assets.episodes.ru[episode]!
      clip.muted = !voiceOn()
      const playClip = () => { active = true; clip.muted = !voiceOn(); void clip.play().then(() => { play.hidden = true }).catch(() => { play.hidden = false }) }
      play.onclick = playClip
      clip.onclick = () => { if (clip.paused) playClip(); else { clip.pause(); play.hidden = false } }
      clip.onended = () => { allowNext(); if (active) advance() }
      clip.ontimeupdate = () => { scene.querySelector<HTMLElement>('.dima-video-progress i')!.style.width = `${100 * clip.currentTime / (clip.duration || 20)}%` }
      clip.onerror = () => { failed = true; play.hidden = false; play.setAttribute('aria-label', 'Повторить загрузку'); play.onclick = () => { clip.load(); playClip() } }
      repeat.onclick = () => { clip.currentTime = 0; playClip() }
      cleanup = () => { clip.pause(); clip.removeAttribute('src'); clip.load(); video = null }
      // A fresh user tap starts sound reliably on Safari and WKWebView.
      return
    }
    cleanup = () => undefined
    if (index === 1) {
      scene.innerHTML = `<img class="dima-landscape" src="${assets.hide}" alt="Дима прячется у реки" draggable="false"><div class="dima-seek">${['Камень', 'Оранжевый парус', 'Растения'].map((label, i) => `<button data-choice="${i}" aria-label="${label}"><span>${Icon.help}</span></button>`).join('')}</div><div class="dima-reward" hidden>✨</div>`
      repeat.onclick = () => say('find', 'Найди мой оранжевый парус!')
      repeat.click()
      for (const button of scene.querySelectorAll<HTMLButtonElement>('[data-choice]')) button.onclick = () => {
        if (button.dataset.choice === '1') {
          solved = true
          button.classList.add('found'); scene.querySelector<HTMLElement>('.dima-reward')!.hidden = false
          say('found', 'Ты меня нашёл!'); sfx('tap'); allowNext()
        } else { button.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 250 }); say('again', 'Ищи оранжевый парус.') }
      }
    } else if (index === 3) {
      scene.innerHTML = `<div class="dima-fossil"><img src="/photos/dimetrodon/skeleton.jpg" alt="Скелет диметродона в музее"><button class="dima-gap" aria-label="Место для фрагмента"></button></div><button class="dima-piece" aria-label="Фрагмент с высокими косточками"><img src="/photos/dimetrodon/skeleton.jpg" alt=""></button><div class="dima-reward" hidden>✨</div>`
      let selected = false
      const piece = scene.querySelector<HTMLButtonElement>('.dima-piece')!
      const gap = scene.querySelector<HTMLButtonElement>('.dima-gap')!
      const solve = () => {
        if (!selected || solved) return
        solved = true; gap.hidden = true; piece.hidden = true
        scene.querySelector<HTMLElement>('.dima-reward')!.hidden = false
        say('puzzle-done', 'Картинка собрана!'); sfx('tap'); allowNext()
      }
      piece.onclick = () => { selected = true; piece.classList.add('selected'); gap.classList.add('dima-breathe') }
      gap.onclick = solve
      piece.onpointerdown = (e) => { selected = true; piece.setPointerCapture(e.pointerId); piece.classList.add('selected'); gap.classList.add('dima-breathe') }
      piece.onpointerup = (e) => { const r = gap.getBoundingClientRect(); if (e.clientX >= r.left - 30 && e.clientX <= r.right + 30 && e.clientY >= r.top - 30 && e.clientY <= r.bottom + 30) solve() }
      repeat.onclick = () => say('puzzle', 'Нажми на кусочек, потом на пустое место.')
      repeat.click()
    } else {
      scene.innerHTML = `<img class="dima-landscape" src="${assets.poster}" alt="Дима ждёт тебя"><button class="dima-build btn primary huge">${Icon.bricks}<span>Собираем!</span></button>`
      next.hidden = true
      repeat.onclick = () => speak('Теперь соберём робота Диму!', { force: true })
      scene.querySelector<HTMLButtonElement>('.dima-build')!.onclick = () => { if (!completed) { completed = true; options.onWatched() } else options.onNext() }
    }
  }
  const onHidden = () => { if (document.hidden) { hush(); active = false } }
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('robolab:voice', () => { if (video) video.muted = !voiceOn(); if (!voiceOn()) audio?.pause() })
  render()
  function element(name: Button): Element | null {
    const nextBtn = host.querySelector<HTMLButtonElement>('.dima-next')
    switch (name) {
      case 'next': return nextBtn && !nextBtn.hidden && !nextBtn.disabled ? nextBtn : null
      case 'prev': { const b = host.querySelector<HTMLButtonElement>('.dima-back'); return b && !b.disabled ? b : null }
      case 'repeat': return host.querySelector('.dima-repeat')
      case 'bar': return host.querySelector('.dima-dots')
      case 'play': return host.querySelector('.dima-play:not([hidden])') ?? host.querySelector('.dima-scene video')
      case 'choices': return host.querySelector('.dima-seek')
      case 'piece': return host.querySelector('.dima-piece:not([hidden])')
      case 'build': return host.querySelector('.dima-build')
      default: return null
    }
  }

  return {
    scene(): Scene {
      const nextBtn = host.querySelector<HTMLButtonElement>('.dima-next')
      const find = index === 1
      return {
        part: 'watch',
        screen: SCREENS[index]!,
        index,
        total: 6,
        title: labels[index]!,
        text: null,
        said: SAID[index] ?? null,
        task: TASKS[index] ?? null,
        options: find ? FIND_CHOICES : [],
        answer: find ? 'Оранжевый парус' : null,
        solved,
        canNext: Boolean(nextBtn && !nextBtn.hidden && !nextBtn.disabled),
        canPrev: index > 0,
        video: video || SCREENS[index] === 'episode'
          ? { playing: Boolean(video && !video.paused && !video.ended), at: video?.currentTime ?? 0, duration: video && Number.isFinite(video.duration) ? video.duration : null, failed, real: true }
          : null,
        status: null,
        hub: null,
        program: null,
      }
    },
    story: () => SAID.map((line, i) => `${labels[i]}: ${line}`),
    element,
    stop() { active = false; hush() },
    reset() { render() },
    go(delta) { const target = index + delta; if (target >= 0 && target <= Math.min(5, unlocked)) { index = target; render() } },
  }
}
