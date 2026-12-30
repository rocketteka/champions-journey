import { coachSeen, markCoachSeen } from '../ui/coach'
import { Icon } from '../ui/icons'
import { mascot } from '../ui/mascot'
import { sfx } from '../ui/sound'
import { speak, stopSpeaking } from '../ui/speak'
import { blockTile } from './tile'
import { CARDS, FOREVER, FORWARD, SCREEN, SOUND, SPEED, START, type IntroCard } from './intro-cards'

/**
 * Знакомство с кубиками — первый раз перед программой.
 *
 * Ребёнок 4–7 лет открывает часть «программируем» и видит сразу три новых
 * вещи: палитру, холст и кубики. Лесенка скажет, какой кубик взять, но не
 * объяснит, что кубик вообще такое. Поэтому в первый раз поверх редактора
 * идёт короткое знакомство: девять карточек, на каждой один кубик крупно,
 * маленькая сценка с роботом урока (идёт, останавливается перед ладонью,
 * пищит) и Бип, который говорит одну фразу. Текста на карточке — одно слово.
 *
 * Не все семнадцать блоков, а шесть семей, которые встретятся в курсе:
 * «запустить», мотор (крутить, скорость, секунды), «всегда», глаза (датчик),
 * голос и экран. Кнопку и датчик цвета в «Мире динозавров» не показываем
 * вовсе — их и в палитре урока нет (`DINO_PALETTE`).
 *
 * Показывается один раз на все уроки (`INTRO_KEY`), повторяется по «?».
 * После знакомства идёт обычный тур по редактору (`coachOnce` в
 * lesson-main.ts) — сначала «что такое кубик», потом «где он лежит».
 */

export const INTRO_KEY = 'robolab.intro.blocks'
/**
 * Отметка своя у каждого ребёнка — через ту же память, что у туров. Старую
 * общую отметку переносим туда, где её подберёт первый ребёнок.
 */
export function introSeen(): boolean {
  try {
    if (localStorage.getItem(INTRO_KEY) === '1') localStorage.setItem('robolab.coach.intro.blocks', '1')
  } catch { /* нет хранилища — покажем */ }
  return coachSeen('intro.blocks')
}
export const markIntroSeen = (): void => markCoachSeen('intro.blocks')

/** Ладонь перед носом робота — для сценки про датчик. */
const HAND = `<svg class="hand" viewBox="0 0 64 80" aria-hidden="true">
  <path d="M14 78V44q0-6 6-6t6 6V26q0-6 6-6t6 6V16q0-6 6-6t6 6v14q0-6 6-6t6 6v34q0 14-14 14H28q-10 0-14-6z" fill="#f6c9a0" stroke="#0f2540" stroke-width="3" stroke-linejoin="round"/>
</svg>`

const NOTES = `<span class="notes" aria-hidden="true">
  <svg viewBox="0 0 24 32"><path d="M9 4v18a5 5 0 1 1-3-4.6V4l14-3v18a5 5 0 1 1-3-4.6V6z" fill="currentColor"/></svg>
  <svg viewBox="0 0 24 32"><path d="M9 4v18a5 5 0 1 1-3-4.6V4l14-3v18a5 5 0 1 1-3-4.6V6z" fill="currentColor"/></svg>
  <svg viewBox="0 0 24 32"><path d="M9 4v18a5 5 0 1 1-3-4.6V4l14-3v18a5 5 0 1 1-3-4.6V6z" fill="currentColor"/></svg>
</span>`

/** Экран хаба пять на пять с улыбкой — ровно то, что покажет «показать улыбку». */
const HAPPY = [
  '01010',
  '01010',
  '00000',
  '10001',
  '01110',
]
const LED = `<span class="led" aria-hidden="true">${HAPPY.flatMap((row) => [...row].map((on) => `<i class="${on === '1' ? 'on' : ''}"></i>`)).join('')}</span>`

function scene(card: IntroCard, art: string): string {
  const robot = `<img class="robot" src="${art}" alt="">`
  switch (card.scene) {
    case 'stack':
      return `<span class="stack">${blockTile(START)}${blockTile(FORWARD)}${blockTile(SOUND)}</span>`
    case 'start':
      return `<span class="stack">${blockTile(START)}</span><span class="go-btn">${Icon.play}</span>`
    case 'walk':
    case 'speed':
      return robot
    case 'timer':
      return `${robot}<span class="count"></span>`
    case 'loop':
      return `<span class="loop-ring">${Icon.replay}</span>${robot}`
    case 'sensor':
      return `${robot}${HAND}<span class="bang">!</span>`
    case 'sound':
      return `${robot}${NOTES}<span class="led-box">${LED}${blockTile(SCREEN)}</span>`
    case 'go':
      return `<span class="stack">${blockTile(START)}${blockTile(SPEED)}${blockTile(FOREVER)}</span><span class="go-btn">${Icon.play}</span>`
  }
}

export interface IntroOptions {
  /** Куда класть оверлей — сцена части «программируем». */
  readonly host: HTMLElement
  /** Обложка робота урока. */
  readonly art: string
}

/** Показать знакомство. Обещание закрывается, когда ребёнок дошёл до конца или закрыл. */
export function showIntro(options: IntroOptions): Promise<void> {
  return new Promise((done) => {
    const root = document.createElement('div')
    root.className = 'intro'
    root.innerHTML = `
      <div class="intro-card card lift pop-in" role="dialog" aria-label="Знакомство с кубиками">
        <div class="intro-top">
          <span class="intro-title"></span>
          <button class="icon-btn intro-close" type="button" title="Закрыть" aria-label="Закрыть">${Icon.close}</button>
        </div>
        <div class="intro-scene"></div>
        <div class="intro-block"></div>
        <div class="intro-bottom">
          <button class="intro-bip" type="button" title="Повторить" aria-label="Повторить">${mascot('think')}</button>
          <span class="intro-dots">${CARDS.map(() => '<i></i>').join('')}</span>
          <button class="icon-btn big intro-prev" type="button" title="Назад" aria-label="Назад">${Icon.prev}</button>
          <button class="icon-btn big primary intro-next" type="button" title="Дальше" aria-label="Дальше">${Icon.next}</button>
        </div>
      </div>`
    options.host.append(root)

    const $ = <T extends HTMLElement>(sel: string): T => root.querySelector(sel) as T
    const title = $('.intro-title')
    const sceneEl = $('.intro-scene')
    const blockEl = $('.intro-block')
    const bip = $('.intro-bip')
    const prev = $<HTMLButtonElement>('.intro-prev')
    const next = $<HTMLButtonElement>('.intro-next')
    const dots = [...$('.intro-dots').children] as HTMLElement[]

    let at = 0
    let timer = 0

    function render(): void {
      const card = CARDS[at]!
      title.textContent = card.title
      sceneEl.dataset.scene = card.scene
      sceneEl.innerHTML = scene(card, options.art)
      blockEl.innerHTML = card.block ? blockTile(card.block) : ''
      blockEl.hidden = !card.block
      prev.hidden = at === 0
      const last = at === CARDS.length - 1
      next.innerHTML = last ? Icon.check : Icon.next
      next.title = last ? 'Поехали' : 'Дальше'
      bip.innerHTML = mascot(last ? 'cheer' : at === 0 ? 'happy' : 'think')
      for (const [i, dot] of dots.entries()) dot.classList.toggle('on', i === at)

      // Обратный счёт для «секунд»: цифры 3, 2, 1, потом пауза и снова.
      clearInterval(timer)
      if (card.scene === 'timer') {
        const count = $('.count')
        let n = 3
        count.textContent = String(n)
        timer = window.setInterval(() => {
          n = n <= 1 ? 3 : n - 1
          count.textContent = String(n)
          // Робот идёт, пока идёт счёт, и встаёт на нуле — перезапуск анимации.
          sceneEl.classList.toggle('stopped', n === 3)
        }, 1000)
      }
      // Урок мог открыться сразу на программе, без единого касания, — тогда
      // браузер звук не даст. Скажем первую карточку, как только ребёнок
      // коснётся чего угодно.
      if (!speak(card.say, { audio: card.audio })) {
        addEventListener('pointerdown', () => { if (CARDS[at] === card) speak(card.say, { audio: card.audio, force: true }) }, { once: true, capture: true })
      }
    }

    function go(delta: number): void {
      const n = at + delta
      if (n < 0) return
      if (n >= CARDS.length) { finish(); return }
      at = n
      sfx('tap')
      render()
    }

    function finish(): void {
      clearInterval(timer)
      stopSpeaking()
      removeEventListener('keydown', onKey)
      root.remove()
      done()
    }

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight') { go(1); e.preventDefault() }
      if (e.key === 'ArrowLeft') { go(-1); e.preventDefault() }
      if (e.key === 'Escape') { finish(); e.preventDefault() }
      e.stopPropagation()
    }
    addEventListener('keydown', onKey, true)

    next.addEventListener('click', () => go(1))
    prev.addEventListener('click', () => go(-1))
    $('.intro-close').addEventListener('click', () => { sfx('tap'); finish() })
    bip.addEventListener('click', () => { sfx('tap'); speak(CARDS[at]!.say, { force: true, audio: CARDS[at]!.audio }) })

    render()
  })
}
