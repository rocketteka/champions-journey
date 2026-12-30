/**
 * Светлая и тёмная тема. По умолчанию — как в системе: планшет в детской
 * вечером сам уходит в тёмную, и приложение не должно светить в лицо белым.
 * Выбор ребёнка (или родителя) переопределяет систему и запоминается.
 */

import { Icon } from './icons'

const KEY = 'robolab.theme'

export type Theme = 'light' | 'dark' | 'system'

export function currentTheme(): Theme {
  const saved = localStorage.getItem(KEY)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

export function applyTheme(theme: Theme = currentTheme()): void {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme')
    localStorage.removeItem(KEY)
  } else {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(KEY, theme)
  }
  // Внутри приложения нативные экраны (мастерская, урок) красятся сами —
  // сообщаем им выбор, иначе веб тёмный, а мастерская белая.
  void window.webkit?.messageHandlers?.robolabScreen?.postMessage({ method: 'theme', theme })?.catch?.(() => {})
}

/** Что сейчас на экране — с учётом системной темы. */
export function isDark(): boolean {
  const theme = currentTheme()
  if (theme !== 'system') return theme === 'dark'
  return matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * Кнопка-переключатель. Два состояния вместо трёх: «как в системе» ребёнку
 * объяснить нечем, а взрослому хватит того, что выбор сбрасывается очисткой
 * данных сайта.
 */
export function themeButton(): HTMLButtonElement {
  const button = document.createElement('button')
  button.className = 'icon-btn'
  button.title = 'Светлая или тёмная'
  button.setAttribute('aria-label', 'Сменить тему')
  const paint = () => { button.innerHTML = isDark() ? Icon.sun : Icon.moon }
  paint()
  button.addEventListener('click', () => {
    applyTheme(isDark() ? 'light' : 'dark')
    paint()
  })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint)
  return button
}

applyTheme()
