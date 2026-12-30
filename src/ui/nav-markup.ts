import { Icon } from './icons'
import { LOGO } from './brand'

/**
 * Разметка навигации между местами — без DOM, строкой.
 *
 * Отдельно от `nav.ts`, потому что её же вклеивает в HTML сборка
 * (`vite.config.ts`, плагин `navInHtml`): рейл должен стоять на экране в
 * первом кадре страницы, а не после того, как загрузится и отработает весь
 * скрипт места. На iPad каждая вкладка — новая страница в WKWebView, и пока
 * грузилась карта пути, рейл пропадал на секунду-другую: ребёнок видел
 * «Приземляемся…» без вкладок и думал, что приложение сломалось.
 */

export type Place = 'path' | 'make' | 'game' | 'arena' | 'homework'

export const PLACES: ReadonlyArray<{ id: Place; href: string; label: string; icon: string }> = [
  { id: 'path', href: '/index.html', label: 'Путь', icon: Icon.map },
  { id: 'make', href: '/make.html', label: 'Мастерская', icon: Icon.printer },
  { id: 'game', href: '/game.html', label: 'Игры', icon: Icon.gamepad },
  { id: 'arena', href: '/arena.html', label: 'Арена', icon: Icon.flag },
  { id: 'homework', href: '/homework.html', label: 'Домашка', icon: Icon.homework },
]

export const isPlace = (value: string): value is Place => PLACES.some((p) => p.id === value)

/** Внутренность `<nav class="nav">`. */
export function navInner(active: Place): string {
  return `
    <a class="nav-brand" href="/index.html" aria-label="CJ, на карту пути">${LOGO}</a>
    ${PLACES.map((p) => `
      <a class="nav-item${p.id === active ? ' on' : ''}" data-place="${p.id}" href="${p.href}"
         ${p.id === active ? 'aria-current="page"' : ''}>
        ${p.icon}<span>${p.label}</span>
      </a>`).join('')}`
}

/** Целиком, для вклейки в HTML. */
export function navHtml(active: Place): string {
  return `<nav class="nav" aria-label="Места" data-active="${active}">${navInner(active)}</nav>`
}
