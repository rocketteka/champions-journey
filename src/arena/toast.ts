/**
 * Короткое сообщение внизу экрана, само пропадает через пару секунд.
 *
 * Это не замена голосу: всё, что здесь показывается, говорящий вызывает
 * `speak()` сам. Тост нужен тому, у кого звук выключен или кто читает, — и
 * тому, кто хочет убедиться, что ссылка правда скопировалась.
 */

let el: HTMLElement | null = null
let timer = 0

export function toast(text: string): void {
  if (!el) {
    el = document.createElement('div')
    el.className = 'toast'
    el.setAttribute('role', 'status')
    document.body.append(el)
  }
  el.textContent = text
  el.classList.add('shown')
  clearTimeout(timer)
  timer = window.setTimeout(() => el?.classList.remove('shown'), 2400)
}
