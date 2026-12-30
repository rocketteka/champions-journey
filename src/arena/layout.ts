import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'

/**
 * Раскладка арены: сколько места мозгу, а сколько заезду.
 *
 * Мозг на широком экране — колонка в пикселях, заезд — всё остальное. Кому
 * тесно, тот тянет границу между ними (`#split`); кому мозг нужен во всю
 * ширину, тот отстёгивает сцену в окошко поверх мозга (`float`) или прячет
 * совсем (`hidden`). Три режима, и все три — про одну и ту же разметку:
 * колонки не пересобираются, меняются классы на `#arena` и переменные CSS.
 * Трёхмерный вид и холст Blockly меряют себя сами (`ResizeObserver`), поэтому
 * им ничего сообщать не надо.
 *
 * Окошко двигают за шапку и растягивают за уголок; и ширина мозга, и
 * положение окошка помнятся между заходами (`localStorage`). На телефоне
 * (столбик, ≤ 860px) режимов нет: там раскладка одна, и границу тянуть
 * некуда — модуль просто молчит.
 *
 * Заезд, запущенный при спрятанной сцене, сцену показывает (`show`): смотреть
 * заезд — то, ради чего страница, и прятать его от ребёнка нельзя даже по
 * его собственной просьбе.
 */

export type LayoutMode = 'dock' | 'float' | 'hidden'

export interface ArenaLayout {
  readonly mode: LayoutMode
  setMode(mode: LayoutMode): void
  /** Сцена нужна на экране: спрятанную — вернуть в окошко. */
  show(): void
  /** Широкий экран: режимы и граница есть. */
  wide(): boolean
  destroy(): void
}

export interface LayoutOptions {
  arena: HTMLElement
  left: HTMLElement
  right: HTMLElement
  onChange?(mode: LayoutMode): void
}

const KEY = 'cj.arena.layout'
/** Уже этого мозг не читается: палитра плюс одно правило с действиями. */
const MIN_LEFT = 380
/** Уже этого сцена — не сцена: карта в семь клеток не влезает. */
const MIN_RIGHT = 300
/** Ширина границы между колонками; столько же — отступ карточек друг от друга. */
const SPLIT_W = 24
/** Отступ `#arena` по бокам, как в arena.css. */
const ARENA_PAD = 24
const FLOAT_MIN_W = 300
const FLOAT_MAX_W = 760
const FLOAT_DEFAULT_W = 400
/** Насколько окошку можно выехать за край: остаётся хотя бы столько. */
const EDGE = 12
/** Шаг стрелок на границе с клавиатуры. */
const KEY_STEP = 24

const WIDE = '(min-width: 861px)'

interface Saved {
  mode: LayoutMode
  /** Ширина мозга в пикселях; `null` — по умолчанию из CSS. */
  left: number | null
  x: number | null
  y: number | null
  w: number
}

function load(): Saved {
  const dflt: Saved = { mode: 'dock', left: null, x: null, y: null, w: FLOAT_DEFAULT_W }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return dflt
    const v = JSON.parse(raw) as Partial<Saved>
    const num = (n: unknown): number | null => (typeof n === 'number' && Number.isFinite(n) ? n : null)
    return {
      mode: v.mode === 'float' || v.mode === 'hidden' ? v.mode : 'dock',
      left: num(v.left),
      x: num(v.x),
      y: num(v.y),
      w: num(v.w) ?? FLOAT_DEFAULT_W,
    }
  } catch {
    return dflt
  }
}

function save(s: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* приватный режим: раскладка доживёт до закрытия вкладки */
  }
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), Math.max(lo, hi))

/**
 * Перетаскивание указателем: мышь, палец, перо — одинаково. Захват указателя
 * держит события на ручке, даже когда палец уехал на холст Blockly или на
 * трёхмерную сцену, которые иначе забрали бы их себе.
 */
function drag(
  handle: HTMLElement,
  on: { start(): void; move(dx: number, dy: number): void; end(): void },
): () => void {
  let id: number | null = null
  let sx = 0
  let sy = 0
  const down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if ((e.target as HTMLElement | null)?.closest('button')) return
    id = e.pointerId
    sx = e.clientX
    sy = e.clientY
    try {
      handle.setPointerCapture(id)
    } catch {
      /* синтетическое событие без живого указателя: тянуть можно и без захвата */
    }
    on.start()
    e.preventDefault()
  }
  const move = (e: PointerEvent): void => {
    if (e.pointerId !== id) return
    on.move(e.clientX - sx, e.clientY - sy)
  }
  const up = (e: PointerEvent): void => {
    if (e.pointerId !== id) return
    id = null
    on.end()
  }
  handle.addEventListener('pointerdown', down)
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
  handle.addEventListener('pointercancel', up)
  return () => {
    handle.removeEventListener('pointerdown', down)
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    handle.removeEventListener('pointercancel', up)
  }
}

const $ = <T extends HTMLElement>(root: ParentNode, id: string): T => {
  const el = root.querySelector<T>(`#${id}`)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el
}

export function mountArenaLayout(o: LayoutOptions): ArenaLayout {
  const { arena, left, right } = o
  const split = $<HTMLElement>(arena, 'split')
  const head = $<HTMLElement>(right, 'float-head')
  const grip = $<HTMLElement>(head, 'float-grip')
  const toDock = $<HTMLButtonElement>(head, 'to-dock')
  const toHide = $<HTMLButtonElement>(head, 'to-hide')
  const toFloat = $<HTMLButtonElement>(right, 'to-float')
  const sizer = $<HTMLElement>(right, 'float-size')
  const showBtn = $<HTMLButtonElement>(arena, 'show-stage')

  grip.innerHTML = Icon.grip
  toDock.innerHTML = Icon.columns
  toHide.innerHTML = Icon.eyeOff
  toFloat.innerHTML = Icon.pip
  showBtn.innerHTML = `${Icon.eye}<span>Показать заезд</span>`

  const media = matchMedia(WIDE)
  const state = load()
  /** Откуда спрятали: туда и вернём по «показать». */
  let before: Exclude<LayoutMode, 'hidden'> = 'dock'
  const stops: (() => void)[] = []

  const wide = (): boolean => media.matches

  // ─── ширина мозга ──────────────────────────────────────────────────────

  /** Самая большая ширина мозга, при которой сцене ещё хватает места. */
  function maxLeft(): number {
    return Math.max(MIN_LEFT, arena.clientWidth - ARENA_PAD - SPLIT_W - MIN_RIGHT)
  }

  function applyLeft(): void {
    if (state.left === null) {
      arena.style.removeProperty('--left-w')
      split.removeAttribute('aria-valuenow')
      return
    }
    const w = clamp(state.left, MIN_LEFT, maxLeft())
    arena.style.setProperty('--left-w', `${w}px`)
    split.setAttribute('aria-valuenow', String(w))
    split.setAttribute('aria-valuemin', String(MIN_LEFT))
    split.setAttribute('aria-valuemax', String(maxLeft()))
  }

  // ─── окошко ────────────────────────────────────────────────────────────

  /**
   * Окошко целиком на экране: уехало за край — подвинем обратно. Ширина
   * задаётся первой, высота от неё зависит (сцена — доля ширины), поэтому
   * высоту меряем уже после того, как ширина встала.
   */
  function applyFloat(): void {
    const w = clamp(state.w, FLOAT_MIN_W, Math.min(FLOAT_MAX_W, innerWidth - EDGE * 2))
    right.style.setProperty('--float-w', `${w}px`)
    arena.style.setProperty('--float-w', `${w}px`)
    const h = right.offsetHeight || Math.round(w * 0.66) + 190
    const top = document.querySelector<HTMLElement>('.topbar')?.getBoundingClientRect().bottom ?? 64
    const x = state.x ?? innerWidth - w - 20
    const y = state.y ?? top + 12
    const cx = clamp(x, EDGE, innerWidth - w - EDGE)
    const cy = clamp(y, EDGE, innerHeight - h - EDGE)
    right.style.setProperty('--float-x', `${Math.round(cx)}px`)
    right.style.setProperty('--float-y', `${Math.round(cy)}px`)
  }

  // ─── режим ─────────────────────────────────────────────────────────────

  function apply(): void {
    const mode: LayoutMode = wide() ? state.mode : 'dock'
    arena.classList.toggle('mode-dock', mode === 'dock')
    arena.classList.toggle('mode-float', mode === 'float')
    arena.classList.toggle('mode-hidden', mode === 'hidden')
    showBtn.hidden = mode !== 'hidden'
    right.hidden = mode === 'hidden'
    if (mode === 'dock') applyLeft()
    if (mode === 'float') applyFloat()
  }

  const SAID: Record<LayoutMode, string> = {
    dock: 'Сцена снова рядом с мозгом',
    float: 'Сцена в окошке. Его можно двигать за верх и тянуть за уголок',
    hidden: 'Сцена спрятана. Нажми «Поехали» — и она вернётся',
  }

  function setMode(mode: LayoutMode, say = true): void {
    if (mode === state.mode) return
    if (state.mode !== 'hidden') before = state.mode
    state.mode = mode
    save(state)
    apply()
    if (say) {
      sfx('tap')
      speak(SAID[mode])
    }
    o.onChange?.(mode)
  }

  // ─── граница между колонками ───────────────────────────────────────────

  let startLeft = 0
  stops.push(
    drag(split, {
      start() {
        startLeft = left.getBoundingClientRect().width
        arena.classList.add('dragging')
      },
      move(dx) {
        state.left = clamp(Math.round(startLeft + dx), MIN_LEFT, maxLeft())
        applyLeft()
      },
      end() {
        arena.classList.remove('dragging')
        save(state)
      },
    }),
  )
  // Двойной тап по границе — как было: ширина по умолчанию из CSS.
  split.addEventListener('dblclick', () => {
    state.left = null
    save(state)
    applyLeft()
    sfx('tap')
    speak('Ширина как была')
  })
  split.addEventListener('keydown', (e) => {
    const cur = state.left ?? left.getBoundingClientRect().width
    let next: number | null = null
    if (e.key === 'ArrowRight') next = cur + KEY_STEP
    else if (e.key === 'ArrowLeft') next = cur - KEY_STEP
    else if (e.key === 'Home') next = MIN_LEFT
    else if (e.key === 'End') next = maxLeft()
    if (next === null) return
    e.preventDefault()
    state.left = clamp(Math.round(next), MIN_LEFT, maxLeft())
    save(state)
    applyLeft()
  })

  // ─── окошко: двигать за шапку, тянуть за уголок ────────────────────────

  let sx = 0
  let sy = 0
  stops.push(
    drag(head, {
      start() {
        const r = right.getBoundingClientRect()
        sx = r.left
        sy = r.top
        arena.classList.add('moving')
      },
      move(dx, dy) {
        state.x = sx + dx
        state.y = sy + dy
        applyFloat()
      },
      end() {
        arena.classList.remove('moving')
        save(state)
      },
    }),
  )
  let sw = 0
  stops.push(
    drag(sizer, {
      start() {
        sw = right.getBoundingClientRect().width
        arena.classList.add('dragging')
      },
      move(dx) {
        state.w = clamp(Math.round(sw + dx), FLOAT_MIN_W, FLOAT_MAX_W)
        applyFloat()
      },
      end() {
        arena.classList.remove('dragging')
        save(state)
      },
    }),
  )

  toFloat.addEventListener('click', () => setMode('float'))
  toDock.addEventListener('click', () => setMode('dock'))
  toHide.addEventListener('click', () => setMode('hidden'))
  showBtn.addEventListener('click', () => setMode(before))

  // Экран поменялся: ширина мозга и окошко должны остаться в его пределах.
  const ro = new ResizeObserver(() => apply())
  ro.observe(arena)
  const onMedia = (): void => apply()
  media.addEventListener('change', onMedia)

  apply()

  return {
    get mode() {
      return state.mode
    },
    setMode,
    show() {
      if (state.mode === 'hidden' && wide()) setMode(before, false)
    },
    wide,
    destroy() {
      for (const stop of stops) stop()
      ro.disconnect()
      media.removeEventListener('change', onMedia)
    },
  }
}
