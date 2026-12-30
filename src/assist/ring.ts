/**
 * Кольцо «смотри сюда» вокруг элемента — блока, строки, шага.
 *
 * Не `coach.ts`: тот затемняет экран и ставит модальный пузырь с «понятно»,
 * а здесь ребёнок продолжает работать — тянуть блоки, жать пуск, — пока Бип
 * показывает пальцем. Поэтому кольцо не ловит нажатия и ничего не гасит.
 *
 * Держится за элемент кадр за кадром, как дырка в `coach.ts`: холст Blockly
 * прокручивается и масштабируется, и кольцо, посчитанное один раз, через
 * секунду показывает в пустоту.
 */

let active: (() => void) | null = null

export function ringOff(): void {
  active?.()
}

export function ringAt(target: Element | null): void {
  ringOff()
  if (!target) return

  const el = document.createElement('div')
  el.className = 'assist-ring'
  document.body.append(el)

  let seen = ''
  let frame = 0
  const follow = (): void => {
    if (!target.isConnected) {
      stop()
      return
    }
    const r = target.getBoundingClientRect()
    const now = `${r.top}|${r.left}|${r.width}|${r.height}`
    if (now !== seen) {
      seen = now
      const pad = 8
      el.style.left = `${r.left - pad}px`
      el.style.top = `${r.top - pad}px`
      el.style.width = `${r.width + pad * 2}px`
      el.style.height = `${r.height + pad * 2}px`
    }
    frame = requestAnimationFrame(follow)
  }
  const stop = (): void => {
    cancelAnimationFrame(frame)
    el.remove()
    if (active === stop) active = null
  }
  active = stop
  follow()
}
