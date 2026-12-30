import { Icon } from './icons'
import { bipArt, type BipArt, type Mood } from './mascot'
import { sfx } from './sound'
import { speak } from './speak'

/**
 * Большой момент: часть урока закончена, урок закончен, герой вырос.
 *
 * Награда обязана быть заметной. Ребёнок семи лет не считает проценты в
 * шапке — он считает звёзды, которые прилетели с хлопком. Это же и единственная
 * причина, по которой он откроет следующий урок завтра.
 */

export interface CelebrateAction {
  readonly label: string
  readonly icon?: string
  readonly primary?: boolean
  readonly onClick: () => void
}

export interface CelebrateOptions {
  readonly title: string
  readonly text?: string
  /** Сколько звёзд зажечь: они прилетают по очереди со звуком. */
  readonly stars?: number
  readonly mood?: Mood
  /** Картинка вместо Бипа — например, выросший герой. */
  readonly art?: string
  readonly actions: readonly CelebrateAction[]
  /**
   * Через сколько секунд главная кнопка нажмётся сама. Ребёнок, который не
   * читает, не обязан догадываться, что делать после победы: платформа сама
   * ведёт дальше. По кнопке ползёт полоска — видно, что сейчас поедем.
   */
  readonly auto?: number
}

/*
 * Победа — лист поверх затемнения, с зелёной рамкой и настоящей тенью: это
 * событие, а не сообщение. Звёзды крупные и жёлтые с той же «ступенькой», что
 * у звёзд на карте, — ребёнок должен узнать их как те самые.
 */
export const CELEBRATE_CSS = `
#celebrate {
  position: fixed; inset: 0; z-index: 960;
  background: var(--scrim);
  display: grid; place-items: center; padding: 20px;
  animation: fade-in 0.2s;
}
@keyframes fade-in { from { opacity: 0; } }
.celebrate-card {
  position: relative;
  width: min(520px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 26px 24px 22px;
  text-align: center;
  background: var(--panel);
  border: var(--bw) solid var(--act);
  border-radius: var(--r-sheet);
  box-shadow: var(--shadow-lift);
  animation: celebrate-pop 0.4s cubic-bezier(0.2, 1.4, 0.5, 1);
}
@keyframes celebrate-pop { from { transform: scale(0.82) translateY(20px); opacity: 0; } }
.celebrate-art { width: 150px; height: 150px; margin: 0 auto 8px; }
.celebrate-art svg, .celebrate-art img { width: 100%; height: 100%; overflow: visible; }
.celebrate-card h2 { margin: 0 0 6px; font-size: var(--fs-2xl); font-weight: 900; letter-spacing: -0.02em; line-height: 1.1; }
.celebrate-card p { margin: 0 0 14px; font-size: var(--fs-md); font-weight: 700; color: var(--muted); }
.celebrate-stars { display: flex; justify-content: center; gap: 12px; margin: 4px 0 18px; }
.celebrate-stars svg { width: 60px; height: 60px; color: var(--line-strong); }
.celebrate-stars svg.on {
  color: var(--star);
  filter: drop-shadow(0 3px 0 var(--star-deep));
  animation: star-in 0.45s cubic-bezier(0.2, 1.6, 0.4, 1) backwards;
}
@keyframes star-in { from { transform: scale(0) rotate(-60deg); opacity: 0; } }
.celebrate-actions { display: grid; gap: 12px; }
.celebrate-actions .btn { width: 100%; position: relative; overflow: hidden; }
/* Полоска отсчёта внутри главной кнопки: доползла до края — поехали дальше. */
.celebrate-actions .btn .auto-fill {
  position: absolute; left: 0; top: 0; bottom: 0; width: 0;
  background: rgba(255, 255, 255, 0.28);
  animation: auto-fill linear forwards;
  pointer-events: none;
}
@keyframes auto-fill { to { width: 100%; } }

/* Конфетти — десятки полосок, падающих с разной скоростью. Дешевле любой
   библиотеки и выглядит ровно так же. Цвета — из токенов, чтобы в ночи не
   светили чужие оттенки. */
.confetti { position: fixed; inset: 0; pointer-events: none; z-index: 959; overflow: hidden; }
.confetti i {
  position: absolute; top: -20px; width: 10px; height: 16px; border-radius: 2px;
  animation: confetti-fall linear forwards;
}
@keyframes confetti-fall {
  to { transform: translateY(105vh) rotate(720deg); opacity: 0.9; }
}
`

/* Зелёный, жёлтый и четыре цвета мест — всё, что в приложении и так есть. */
const COLORS = ['var(--act)', 'var(--star)', 'var(--place-path)', 'var(--place-make)', 'var(--place-game)', 'var(--place-arena)']

/** Какой пластилиновый Бип подходит настроению: поз четыре, настроений пять. */
const BIP_FOR_MOOD: Record<Mood, BipArt> = {
  idle: 'wave',
  happy: 'happy',
  cheer: 'happy',
  think: 'think',
  oops: 'oops',
}

export function confetti(count = 26): void {
  const host = document.createElement('div')
  host.className = 'confetti'
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('i')
    piece.style.left = `${Math.random() * 100}%`
    piece.style.background = COLORS[i % COLORS.length] ?? 'var(--act)'
    piece.style.animationDuration = `${1.6 + Math.random() * 1.4}s`
    piece.style.animationDelay = `${Math.random() * 0.5}s`
    host.append(piece)
  }
  document.body.append(host)
  setTimeout(() => host.remove(), 3600)
}

export function celebrate(options: CelebrateOptions): void {
  sfx(options.stars === 3 ? 'win' : 'ok')
  confetti(options.stars === 3 ? 40 : 22)

  const back = document.createElement('div')
  back.id = 'celebrate'
  const total = 3
  back.innerHTML = `
    <div class="celebrate-card">
      <div class="celebrate-art">${options.art ?? bipArt(BIP_FOR_MOOD[options.mood ?? 'happy'])}</div>
      <h2>${options.title}</h2>
      ${options.text ? `<p>${options.text}</p>` : ''}
      ${options.stars === undefined ? '' : `<div class="celebrate-stars">${
        Array.from({ length: total }, (_, i) =>
          `<span class="${i < (options.stars ?? 0) ? 'lit' : ''}" style="--i:${i}">${Icon.star}</span>`).join('')
      }</div>`}
      <div class="celebrate-actions"></div>
    </div>`

  const actions = back.querySelector<HTMLElement>('.celebrate-actions')!
  let timer = 0
  for (const action of options.actions) {
    const button = document.createElement('button')
    button.className = `btn huge${action.primary ? ' primary' : ''}`
    button.innerHTML = `${action.icon ?? ''}<span>${action.label}</span>`
    button.addEventListener('click', () => {
      clearTimeout(timer)
      sfx('tap')
      back.remove()
      action.onClick()
    })
    if (action.primary && options.auto) {
      const fill = document.createElement('i')
      fill.className = 'auto-fill'
      fill.style.animationDuration = `${options.auto}s`
      button.prepend(fill)
      timer = window.setTimeout(() => { if (back.isConnected) button.click() }, options.auto * 1000)
    }
    actions.append(button)
  }

  document.body.append(back)

  // Звёзды зажигаются по одной: так видно, что их именно столько.
  back.querySelectorAll<HTMLElement>('.celebrate-stars .lit').forEach((wrap, i) => {
    const star = wrap.querySelector('svg')
    if (!star) return
    setTimeout(() => {
      star.classList.add('on')
      sfx('step')
    }, 260 + i * 260)
  })

  speak(`${options.title}. ${options.text ?? ''}`, { force: true })
}
