import './coach.css'
import { Icon } from './icons'
import { MASCOT_CSS, mascot, type Mood } from './mascot'
import { sfx } from './sound'
import { activeChildId } from '../curriculum/progress'
import { speak, speechSupported, voiceOn } from './speak'

/**
 * Подсказки Бипа: затемняем экран, вырезаем дырку вокруг нужной кнопки,
 * рядом ставим пузырь с текстом и кнопкой «понятно».
 *
 * Так устроено обучение в code.org и в детских играх, и по той же причине:
 * ребёнку нельзя сказать «нажмите кнопку запуска в правом верхнем углу» —
 * ему надо показать пальцем. Затемнение убирает из поля зрения всё
 * остальное, поэтому промахнуться мимо подсвеченного элемента невозможно.
 *
 * Каждый тур показывается один раз и запоминается в localStorage. Повторить
 * можно кнопкой «?» — она вызывает тот же тур принудительно.
 */

export interface CoachStep {
  /** Что подсветить. Нет цели — просто пузырь по центру. */
  readonly target?: string | HTMLElement | null
  readonly text: string
  readonly mood?: Mood
  /** Подпись на кнопке. По умолчанию «Понятно». */
  readonly ok?: string
  /** Записанная реплика; есть — играет она, синтез запасной (см. speak). */
  readonly audio?: string
}

const SEEN_PREFIX = 'robolab.coach.'
/** Кто из детей унаследовал отметки, записанные до разделения по детям. */
const LEGACY_OWNER = 'robolab.coach-owner'

/**
 * Отметка «уже видел» — своя у каждого ребёнка. На одном планшете учатся
 * двое, и второй не должен пропустить знакомство, потому что его видел первый.
 *
 * Отметки, записанные раньше общими на устройство, забирает первый ребёнок,
 * открывший экран: ему повторять туры незачем, остальным — нужно.
 */
function seenKey(key: string): string {
  const child = activeChildId()
  return child === 'local' ? SEEN_PREFIX + key : `${SEEN_PREFIX}${child}.${key}`
}

export function coachSeen(key: string): boolean {
  try {
    if (localStorage.getItem(seenKey(key)) === '1') return true
    const child = activeChildId()
    if (child === 'local' || localStorage.getItem(SEEN_PREFIX + key) !== '1') return false
    const owner = localStorage.getItem(LEGACY_OWNER)
    if (owner && owner !== child) return false
    localStorage.setItem(LEGACY_OWNER, child)
    return true
  } catch {
    return false
  }
}

export function markCoachSeen(key: string): void {
  try { localStorage.setItem(seenKey(key), '1') } catch { /* приватный режим — покажем ещё раз */ }
}

/** Стили робота нужны везде, где он появляется, — вносим их один раз. */
let cssReady = false
function ensureCss(): void {
  if (cssReady) return
  const style = document.createElement('style')
  style.textContent = MASCOT_CSS
  document.head.append(style)
  cssReady = true
}

let active: (() => void) | null = null

/** Закрыть подсказку, если она открыта. Нужно при уходе со страницы урока. */
export function closeCoach(): void {
  active?.()
}

function resolve(target: CoachStep['target']): HTMLElement | null {
  if (!target) return null
  if (typeof target === 'string') return document.querySelector<HTMLElement>(target)
  return target
}

/**
 * Показать цепочку подсказок. Возвращает промис, который сходится, когда
 * ребёнок дошёл до конца или закрыл тур.
 */
export function coach(steps: readonly CoachStep[], options: { key?: string } = {}): Promise<void> {
  ensureCss()
  closeCoach()

  const usable = steps.filter((s) => !s.target || resolve(s.target))
  if (usable.length === 0) return Promise.resolve()

  return new Promise<void>((done) => {
    const root = document.createElement('div')
    root.className = 'coach-root blocking'
    root.innerHTML = `
      <div class="coach-veil"></div>
      <div class="coach-hole" hidden></div>
      <div class="coach-bubble" role="dialog" aria-live="polite">
        <div class="coach-face"></div>
        <div class="coach-body">
          <p class="coach-text"></p>
          <div class="coach-actions">
            <button class="btn primary coach-ok" type="button"></button>
            <button class="icon-btn coach-say" type="button" title="Прочитать вслух" aria-label="Прочитать вслух">${Icon.speaker}</button>
            <span class="coach-dots"></span>
          </div>
        </div>
      </div>`
    document.body.append(root)

    const veil = root.querySelector<HTMLElement>('.coach-veil')!
    const hole = root.querySelector<HTMLElement>('.coach-hole')!
    const bubble = root.querySelector<HTMLElement>('.coach-bubble')!
    const face = root.querySelector<HTMLElement>('.coach-face')!
    const text = root.querySelector<HTMLElement>('.coach-text')!
    const okBtn = root.querySelector<HTMLButtonElement>('.coach-ok')!
    const sayBtn = root.querySelector<HTMLButtonElement>('.coach-say')!
    const dots = root.querySelector<HTMLElement>('.coach-dots')!

    if (!speechSupported()) sayBtn.hidden = true
    dots.innerHTML = usable.map(() => '<i></i>').join('')
    if (usable.length < 2) dots.hidden = true

    let at = 0

    const place = (): void => {
      const step = usable[at]
      const el = step ? resolve(step.target) : null
      const margin = 14

      if (el) {
        const r = el.getBoundingClientRect()
        const pad = 8
        hole.hidden = false
        veil.hidden = true
        hole.style.left = `${r.left - pad}px`
        hole.style.top = `${r.top - pad}px`
        hole.style.width = `${r.width + pad * 2}px`
        hole.style.height = `${r.height + pad * 2}px`
        // Круглую кнопку подсвечиваем кругом, прямоугольную — прямоугольником:
        // квадратная дырка вокруг круглой кнопки читается как «нажми рядом».
        const radius = getComputedStyle(el).borderRadius
        hole.style.borderRadius = radius.includes('50%') ? '50%' : `${parseFloat(radius) + pad || 24}px`

        // Пузырь ставим под элементом, а если внизу не помещается — над ним.
        const bw = bubble.offsetWidth
        const bh = bubble.offsetHeight
        const below = r.bottom + margin + bh < innerHeight
        const top = below ? r.bottom + margin : r.top - bh - margin
        /*
         * И в любом случае — не за экраном. Цель бывает в прокручиваемой
         * панели и лежит ниже её дна: тогда `r.top` больше высоты экрана, а
         * пузырь уезжал следом, и кнопка «Понятно!» оказывалась там, где до
         * неё не дотянуться. Подсказка, которую нельзя закрыть, — это не
         * подсказка, а ловушка.
         */
        bubble.style.top = `${Math.min(Math.max(margin, top), Math.max(margin, innerHeight - bh - margin))}px`
        bubble.style.left = `${Math.min(Math.max(margin, r.left + r.width / 2 - bw / 2), innerWidth - bw - margin)}px`
      } else {
        hole.hidden = true
        veil.hidden = false
        bubble.style.top = `${Math.max(margin, innerHeight / 2 - bubble.offsetHeight / 2)}px`
        bubble.style.left = `${innerWidth / 2 - bubble.offsetWidth / 2}px`
      }
    }

    /*
     * Дырка держится за элемент сама, кадр за кадром, а не считается один раз.
     *
     * Разметка успевает переехать уже после того, как подсказка примерилась:
     * WebKit внутри приложения отдаёт `env(safe-area-inset-*)` не сразу, и
     * первые кадры страница живёт как на экране без выреза — нижняя панель
     * стоит на три десятка пикселей ниже, чем встанет через миг. Ни `resize`,
     * ни `scroll` при этом не приходят: размер окна не менялся, менялись
     * отступы. Подсветка оставалась там, где кнопка была, а не там, где она
     * есть, — и висела рядом с ней, промахиваясь мимо.
     *
     * Сравниваем прямоугольник перед перестановкой: пересчитывать стили
     * каждый кадр незачем, а вот заметить переезд надо обязательно.
     */
    let track = 0
    let seen = ''
    const follow = (): void => {
      const step = usable[at]
      const el = step ? resolve(step.target) : null
      const r = el?.getBoundingClientRect()
      const now = r ? `${r.top}|${r.left}|${r.width}|${r.height}` : ''
      if (now !== seen) {
        seen = now
        place()
      }
      track = requestAnimationFrame(follow)
    }

    const render = (): void => {
      const step = usable[at]
      if (!step) return
      face.innerHTML = mascot(step.mood ?? 'think')
      text.textContent = step.text
      okBtn.innerHTML = `${Icon.check}<span>${step.ok ?? (at === usable.length - 1 ? 'Понятно!' : 'Дальше')}</span>`
      for (const [i, dot] of [...dots.children].entries()) dot.classList.toggle('on', i === at)
      // Подсвечивать то, чего не видно, бессмысленно: список проверок лежит в
      // прокручиваемой панели и на телефоне обычно ниже дна экрана.
      resolve(step.target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      place()
      requestAnimationFrame(place) // размеры пузыря известны только после отрисовки
      if (voiceOn()) speak(step.text, { audio: step.audio })
    }

    const finish = (): void => {
      cancelAnimationFrame(track)
      removeEventListener('resize', place, true)
      removeEventListener('scroll', place, true)
      root.remove()
      active = null
      if (options.key) markCoachSeen(options.key)
      done()
    }

    active = finish

    okBtn.addEventListener('click', () => {
      sfx('tap')
      at += 1
      if (at >= usable.length) finish()
      else render()
    })
    sayBtn.addEventListener('click', () => {
      const step = usable[at]
      if (step) speak(step.text, { force: true, audio: step.audio })
    })
    // Клик по затемнению листает дальше: дети тыкают в экран, а не в кнопку.
    root.addEventListener('click', (e) => {
      if (e.target === root || e.target === veil || e.target === hole) okBtn.click()
    })

    addEventListener('resize', place, true)
    addEventListener('scroll', place, true)
    render()
    follow()
  })
}

/** Показать тур, если его ещё не видели. Основной способ вызова. */
export function coachOnce(key: string, steps: readonly CoachStep[]): Promise<void> {
  if (coachSeen(key)) return Promise.resolve()
  return coach(steps, { key })
}
