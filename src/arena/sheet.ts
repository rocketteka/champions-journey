import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'

/**
 * Нижний лист: тёмная вуаль на весь экран и панель, выезжающая снизу.
 *
 * На арене им пользуются трое: выбор плитки в мозге, «Мой робот» и «подсмотреть
 * мозг» бота. Один и тот же лист, потому что ребёнок за пять минут открывает
 * их все, и каждый обязан закрываться одинаково — тапом мимо, крестиком,
 * клавишей Escape.
 *
 * Снизу, а не по центру: на планшете панель снизу дотягивается большим
 * пальцем, а модальное окно по центру — нет. Стили лежат в `arena.css`
 * (`.sheet-*`).
 */

export interface SheetHandle {
  readonly body: HTMLElement
  close(): void
}

export interface SheetOptions {
  readonly title: string
  /** Что сказать вслух при открытии. Пусто — молчим. */
  readonly speech?: string
  /** Собрать содержимое; `close` — закрыть лист из своей кнопки. */
  build(body: HTMLElement, close: () => void): void
  onClose?(): void
}

let open: SheetHandle | null = null

export function closeSheet(): void {
  open?.close()
}

export function openSheet(options: SheetOptions): SheetHandle {
  closeSheet()

  const root = document.createElement('div')
  root.className = 'sheet-root'
  root.innerHTML = `
    <div class="sheet-veil"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <i class="sheet-handle" aria-hidden="true"></i>
      <div class="sheet-head">
        <h3 class="sheet-title"></h3>
        <button class="icon-btn sheet-close" type="button" title="Закрыть" aria-label="Закрыть">${Icon.close}</button>
      </div>
      <div class="sheet-body"></div>
    </div>`

  const veil = root.querySelector<HTMLElement>('.sheet-veil')!
  const title = root.querySelector<HTMLElement>('.sheet-title')!
  const closeBtn = root.querySelector<HTMLButtonElement>('.sheet-close')!
  const body = root.querySelector<HTMLElement>('.sheet-body')!
  title.textContent = options.title

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close()
  }

  let closed = false
  const close = (): void => {
    if (closed) return
    closed = true
    removeEventListener('keydown', onKey)
    root.classList.add('closing')
    // Панель уезжает вниз столько же, сколько приезжала; убираем после.
    setTimeout(() => root.remove(), 180)
    if (open === handle) open = null
    options.onClose?.()
  }

  const handle: SheetHandle = { body, close }
  open = handle

  veil.addEventListener('click', close)
  closeBtn.addEventListener('click', () => {
    sfx('tap')
    close()
  })
  addEventListener('keydown', onKey)

  options.build(body, close)
  document.body.append(root)
  // Класс на следующем кадре: иначе переход не проигрывается, панель просто появляется.
  requestAnimationFrame(() => root.classList.add('shown'))
  if (options.speech) speak(options.speech)

  return handle
}
