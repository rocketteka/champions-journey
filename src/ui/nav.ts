import { navInner, type Place } from './nav-markup'
import { onHomeworkChange, pendingHomework } from '../lesson/homework'

/**
 * Навигация между местами: Путь, Мастерская, Игры, Арена, Домашка.
 *
 * Это вкладки, а не ссылки в тексте: между местами нет «назад», у каждого
 * своё состояние. На широком экране — рейл слева, на узком — полоса снизу;
 * раскладку решает `theme.css`, здесь только разметка.
 *
 * Экраны полного внимания (урок, стол с игрой, заезд) навигацию не ставят:
 * там одно дело и один выход в шапке.
 */

/** Событие на `window`: ребёнок снова нажал на место, где уже стоит. */
export const NAV_AGAIN = 'cj:nav-again'

export type { Place }

export function mountNav(active: Place): HTMLElement {
  // Рейл уже вклеен в HTML сборкой (`vite.config.ts`, `navInHtml`) — берём
  // его, а не ставим второй. Страница без вклейки получает его отсюда.
  const nav = document.querySelector<HTMLElement>('body > nav.nav') ?? document.body.appendChild(document.createElement('nav'))
  if (!nav.childElementCount) {
    nav.className = 'nav'
    nav.setAttribute('aria-label', 'Места')
    nav.innerHTML = navInner(active)
  }
  document.body.classList.add('has-nav')

  // Нажали на место, где уже стоишь: как вкладка на iPad — страницу не
  // перезагружаем (иначе секунды пустой раскладки), а просим место вернуться
  // в начало. Кому это важно, слушает `NAV_AGAIN`.
  nav.addEventListener('click', (event) => {
    const link = (event.target as Element).closest('a')
    const again = link?.classList.contains('on') || (active === 'path' && link?.classList.contains('nav-brand'))
    if (!again) return
    event.preventDefault()
    dispatchEvent(new Event(NAV_AGAIN))
  })

  // На «Домашке» кружок: сколько заданий ждёт. Прогресс меняется и из
  // облака, поэтому слушаем, а не считаем один раз.
  const homework = nav.querySelector<HTMLElement>('[data-place="homework"]')!
  const paintBadge = (): void => {
    const count = pendingHomework().length
    homework.querySelector('.nav-badge')?.remove()
    if (count > 0) {
      const badge = document.createElement('b')
      badge.className = 'nav-badge'
      badge.textContent = String(count)
      badge.setAttribute('aria-label', `${count} ждёт`)
      homework.append(badge)
    }
  }
  paintBadge()
  onHomeworkChange(paintBadge)
  return nav
}
