import { countCells, LEAGUE, parseMap, type MapData } from '../../shared/arena/index'

/**
 * Карта задания: сетка кистями и та же карта текстом.
 *
 * Карта в базе — список строк, и это единственная её форма (ядро читает
 * только строки). Поэтому здесь два вида на одни и те же данные: клетчатое
 * поле, где рисуют мышью, и textarea, куда ту же карту можно вставить из
 * чужого сообщения или из кода. Переключение туда-обратно ничего не теряет.
 *
 * Рамка из стен держится сама: при смене размера край новой карты всегда `#`,
 * а внутренность переносится из старой внутренности. Ядро за краем карты и
 * так видит стену, но организатор рисует то, что увидит ребёнок, и дырявая
 * рамка на экране читается как ошибка.
 *
 * Проверка идёт прямо под полем и говорит то же, что скажет `parseChallengeDoc`
 * при сохранении: два старта, нет финиша, чужая буква. Узнать это лучше
 * кистью в руке, чем красным списком после «Сохранить». Что именно нужно
 * карте, зависит от игры (гонке — финиш, линии — линия, миссии — задания),
 * поэтому смысловую проверку отдаёт хозяин через `check`.
 */

export type Brush = '#' | '.' | 'S' | 'F' | '*' | '^' | '-' | 'P' | 'R' | 'B'

const BRUSHES: readonly { readonly id: Brush; readonly text: string }[] = [
  { id: '#', text: 'Стена' },
  { id: '.', text: 'Пусто' },
  { id: 'S', text: 'Старт' },
  { id: 'F', text: 'Финиш' },
  { id: '*', text: 'Звезда' },
  { id: '^', text: 'Шипы' },
  { id: '-', text: 'Линия' },
  { id: 'P', text: 'Парковка' },
  { id: 'R', text: 'Кубик' },
  { id: 'B', text: 'Синяя' },
]

const CELL_CLASS: Readonly<Record<string, string>> = {
  '#': 'wall',
  '.': 'dot',
  S: 'start',
  F: 'finish',
  '*': 'star',
  '^': 'spike',
  '-': 'line',
  P: 'park',
  R: 'cube',
  B: 'blue',
}

export interface MapEditor {
  setMap(map: MapData): void
  getMap(): string[]
  setDisabled(off: boolean): void
  /** Перепроверить карту: игра сменилась, а карта та же. */
  recheck(): void
  destroy(): void
}

export interface MapEditorOptions {
  onChange(map: string[]): void
  /** Чего не хватает карте для выбранной игры. Пусто — годится. Нет — проверяется только финиш. */
  check?(map: string[]): string[]
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi)

/**
 * Карта только посмотреть: та же сетка и те же цвета клеток, что в редакторе,
 * но без кистей. Нужна там, где карту рисует не человек, а генератор, —
 * примеры случайных карт под редактором. Класс `mini` даёт мелкие клетки.
 */
export function mapGridEl(map: MapData, mini = true): HTMLElement {
  const grid = document.createElement('div')
  grid.className = mini ? 'map-grid mini' : 'map-grid'
  grid.style.setProperty('--cols', String(Math.max(map[0]?.length ?? 0, 1)))
  const cells: HTMLElement[] = []
  for (const row of map) {
    for (const ch of row) {
      const el = document.createElement('div')
      el.className = `mcell c-${CELL_CLASS[ch] ?? 'bad'}`
      el.textContent = ch === '.' ? '' : ch
      cells.push(el)
    }
  }
  grid.replaceChildren(...cells)
  return grid
}

export function createMapEditor(host: HTMLElement, opts: MapEditorOptions): MapEditor {
  let rows: string[] = ['####', '#SF#', '####']
  let brush: Brush = '#'
  let text = false
  let disabled = false
  let painting = false

  host.classList.add('mapedit')
  host.innerHTML = `
    <div class="map-bar">
      <div class="map-brushes" role="group" aria-label="Кисть"></div>
      <span class="spacer"></span>
      <div class="map-size">
        <button class="icon-btn small" type="button" data-size="w-1" title="Уже" aria-label="Уже">−</button>
        <b class="map-dims"></b>
        <button class="icon-btn small" type="button" data-size="w+1" title="Шире" aria-label="Шире">+</button>
        <span class="map-sep"></span>
        <button class="icon-btn small" type="button" data-size="h-1" title="Ниже" aria-label="Ниже">−</button>
        <button class="icon-btn small" type="button" data-size="h+1" title="Выше" aria-label="Выше">+</button>
      </div>
      <button class="btn map-mode" type="button"></button>
    </div>
    <div class="map-grid" role="group" aria-label="Карта"></div>
    <textarea class="map-text selectable" spellcheck="false" hidden></textarea>
    <div class="map-check"></div>`

  const brushes = host.querySelector<HTMLElement>('.map-brushes')!
  const dims = host.querySelector<HTMLElement>('.map-dims')!
  const mode = host.querySelector<HTMLButtonElement>('.map-mode')!
  const grid = host.querySelector<HTMLElement>('.map-grid')!
  const area = host.querySelector<HTMLTextAreaElement>('.map-text')!
  const check = host.querySelector<HTMLElement>('.map-check')!
  const sizeButtons = [...host.querySelectorAll<HTMLButtonElement>('[data-size]')]

  const width = (): number => rows[0]?.length ?? 0

  // ─── кисти ────────────────────────────────────────────────────────────────

  brushes.replaceChildren(
    ...BRUSHES.map((b) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `brush brush-${CELL_CLASS[b.id] ?? 'bad'}`
      btn.dataset['brush'] = b.id
      btn.innerHTML = `<i>${b.id}</i><span>${b.text}</span>`
      btn.classList.toggle('on', b.id === brush)
      btn.addEventListener('click', () => {
        brush = b.id
        for (const el of brushes.children) el.classList.toggle('on', el === btn)
      })
      return btn
    }),
  )

  // ─── проверка ─────────────────────────────────────────────────────────────

  function paintCheck(): void {
    const h = rows.length
    const w = width()
    let ok = false
    let msg: string
    if (h < LEAGUE.mapMinH || h > LEAGUE.mapMaxH || w < LEAGUE.mapMinW || w > LEAGUE.mapMaxW) {
      msg = `Карта: от ${LEAGUE.mapMinW}×${LEAGUE.mapMinH} до ${LEAGUE.mapMaxW}×${LEAGUE.mapMaxH} клеток, сейчас ${w}×${h}`
    } else {
      try {
        const p = parseMap(rows)
        const problems = opts.check ? opts.check(rows) : p.finish ? [] : ['На карте нет финиша']
        if (problems.length === 0) {
          ok = true
          const bits = [`${countCells(rows, '*')} звёзд`]
          if (countCells(rows, '-') > 0) bits.push(`линия ${countCells(rows, '-')} клеток`)
          if (countCells(rows, 'P') > 0) bits.push('парковка')
          if (countCells(rows, 'R') > 0) bits.push(`кубиков ${countCells(rows, 'R')}`)
          msg = `карта в порядке, ${bits.join(', ')}`
        } else {
          msg = problems[0] as string
        }
      } catch (e) {
        msg = e instanceof Error ? e.message : String(e)
      }
    }
    check.textContent = msg
    check.classList.toggle('ok', ok)
    check.classList.toggle('err', !ok)
    dims.textContent = `${w}×${h}`
  }

  const changed = (): void => {
    paintCheck()
    opts.onChange([...rows])
  }

  // ─── сетка ────────────────────────────────────────────────────────────────

  function cellEl(x: number, y: number): HTMLElement | null {
    return grid.querySelector<HTMLElement>(`[data-xy="${x},${y}"]`)
  }

  function paintCell(el: HTMLElement, ch: string): void {
    el.className = `mcell c-${CELL_CLASS[ch] ?? 'bad'}`
    el.textContent = ch === '.' ? '' : ch
  }

  function renderGrid(): void {
    const w = width()
    grid.style.setProperty('--cols', String(Math.max(w, 1)))
    const cells: HTMLElement[] = []
    for (let y = 0; y < rows.length; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const ch = rows[y]?.[x] ?? ' '
        const el = document.createElement('div')
        el.dataset['xy'] = `${x},${y}`
        paintCell(el, ch)
        cells.push(el)
      }
    }
    grid.replaceChildren(...cells)
  }

  /** Кистью по клетке. Старт один на карту: новый гасит прежний. */
  function put(x: number, y: number): void {
    const row = rows[y]
    if (row === undefined || x < 0 || x >= row.length) return
    if (row[x] === brush) return
    if (brush === 'S') {
      for (let yy = 0; yy < rows.length; yy += 1) {
        const r = rows[yy]
        if (r === undefined) continue
        const at = r.indexOf('S')
        if (at < 0) continue
        rows[yy] = `${r.slice(0, at)}.${r.slice(at + 1)}`
        const prev = cellEl(at, yy)
        if (prev) paintCell(prev, '.')
      }
    }
    const cur = rows[y]
    if (cur === undefined) return
    rows[y] = `${cur.slice(0, x)}${brush}${cur.slice(x + 1)}`
    const el = cellEl(x, y)
    if (el) paintCell(el, brush)
    paintCheck()
  }

  function at(el: Element | null): void {
    if (!(el instanceof HTMLElement)) return
    const xy = el.dataset['xy']
    if (!xy) return
    const [sx, sy] = xy.split(',')
    put(Number(sx), Number(sy))
  }

  grid.addEventListener('pointerdown', (e) => {
    if (disabled) return
    const target = e.target
    if (!(target instanceof HTMLElement) || !target.dataset['xy']) return
    e.preventDefault()
    painting = true
    grid.setPointerCapture(e.pointerId)
    at(target)
  })
  grid.addEventListener('pointermove', (e) => {
    // Захват указателя оставляет события на сетке, поэтому клетку под пальцем
    // ищем сами: иначе рисование мазком превратилось бы в рисование тычками.
    if (!painting) return
    at(document.elementFromPoint(e.clientX, e.clientY))
  })
  const stop = (): void => {
    if (!painting) return
    painting = false
    changed()
  }
  grid.addEventListener('pointerup', stop)
  grid.addEventListener('pointercancel', stop)

  // ─── размер ───────────────────────────────────────────────────────────────

  /** Новый размер: край всегда стена, внутренность переезжает из старой. */
  function resize(nw: number, nh: number): void {
    const w = clamp(nw, LEAGUE.mapMinW, LEAGUE.mapMaxW)
    const h = clamp(nh, LEAGUE.mapMinH, LEAGUE.mapMaxH)
    const ow = width()
    const oh = rows.length
    const next: string[] = []
    for (let y = 0; y < h; y += 1) {
      let row = ''
      for (let x = 0; x < w; x += 1) {
        const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1
        const inside = x > 0 && y > 0 && x < ow - 1 && y < oh - 1
        row += edge ? '#' : inside ? (rows[y]?.[x] ?? '.') : '.'
      }
      next.push(row)
    }
    rows = next
    renderGrid()
    changed()
  }

  for (const btn of sizeButtons) {
    btn.addEventListener('click', () => {
      if (disabled) return
      const code = btn.dataset['size'] ?? ''
      const delta = code.includes('+') ? 1 : -1
      if (code.startsWith('w')) resize(width() + delta, rows.length)
      else resize(width(), rows.length + delta)
    })
  }

  // ─── текстом ──────────────────────────────────────────────────────────────

  /** Из textarea карта приходит какой угодно; сетке нужен прямоугольник. */
  function normalize(): void {
    const w = Math.max(1, ...rows.map((r) => r.length))
    rows = rows.map((r) => {
      let out = ''
      for (let x = 0; x < w; x += 1) {
        const ch = r[x] ?? '#'
        out += ch in CELL_CLASS ? ch : '.'
      }
      return out
    })
    if (rows.length === 0) rows = ['#'.repeat(w)]
  }

  function paintMode(): void {
    mode.textContent = text ? 'как сетку' : 'как текст'
    grid.hidden = text
    area.hidden = !text
    brushes.hidden = text
    for (const b of sizeButtons) b.hidden = text
    if (text) area.value = rows.join('\n')
  }

  mode.addEventListener('click', () => {
    text = !text
    if (!text) {
      normalize()
      renderGrid()
      changed()
    }
    paintMode()
  })

  area.addEventListener('input', () => {
    rows = area.value.split('\n')
    changed()
  })

  // ─── наружу ───────────────────────────────────────────────────────────────

  renderGrid()
  paintMode()
  paintCheck()

  return {
    setMap(map) {
      rows = [...map]
      renderGrid()
      if (text) area.value = rows.join('\n')
      paintCheck()
    },
    getMap: () => [...rows],
    recheck: paintCheck,
    setDisabled(off) {
      disabled = off
      host.classList.toggle('off', off)
      area.readOnly = off
      for (const b of sizeButtons) b.disabled = off
      for (const el of brushes.children) if (el instanceof HTMLButtonElement) el.disabled = off
    },
    destroy() {
      host.replaceChildren()
      host.classList.remove('mapedit', 'off')
    },
  }
}
