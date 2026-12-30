import { requireAccess } from './backend/guard'
import { loadCatalog, loadModel } from './print/catalog'
import { estimate, fit, measure, type Measurements } from './print/measure'
import { PRINTERS, printerById } from './print/printers'
import { offersFor } from './print/targets'
import { hasPrinterBridge, onPrinterStatus, printerBridge, setTimelapse } from './print/printer-bridge'
import type { PrinterStatus } from './print/printer-bridge'
import { PartViewer } from './print/viewer'
import type { CatalogPart, PrinterProfile } from './print/types'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const els = {
  catalog: $('catalog'),
  count: $('count'),
  printer: $<HTMLSelectElement>('printer'),
  reset: $<HTMLButtonElement>('reset'),
  view: $('view'),
  spinner: $('spinner'),
  info: $('info'),
  fitPanel: $('fit-panel'),
  fit: $('fit'),
  ways: $('ways'),
  printerPanel: $('printer-panel'),
  prIp: $<HTMLInputElement>('pr-ip'),
  prSerial: $<HTMLInputElement>('pr-serial'),
  prCode: $<HTMLInputElement>('pr-code'),
  prSave: $<HTMLButtonElement>('pr-save'),
  prCheck: $<HTMLButtonElement>('pr-check'),
  prNote: $('pr-note'),
  prStatus: $('pr-status'),
  prTimelapse: $<HTMLInputElement>('pr-timelapse'),
  prFilms: $('pr-films'),
}

const viewer = new PartViewer(els.view)

let parts: readonly CatalogPart[] = []
let selected: CatalogPart | null = null
let sizes: Measurements | null = null
let printer: PrinterProfile = printerById(localStorage.getItem('printer') ?? '')

// ------------------------------------------------------------------ формат

const mm = (v: number): string => `${v.toFixed(1)} мм`

/** Объём показываем в см³: в мм³ у любой детали получается неразборчивое число. */
const cm3 = (v: number): string => `${(v / 1000).toFixed(1)} см³`

// ------------------------------------------------------------------ принтеры

for (const p of PRINTERS) {
  const option = document.createElement('option')
  option.value = p.id
  option.textContent = p.name
  els.printer.append(option)
}
els.printer.value = printer.id
viewer.setPrinter(printer)

els.printer.addEventListener('change', () => {
  printer = printerById(els.printer.value)
  localStorage.setItem('printer', printer.id)
  viewer.setPrinter(printer)
  if (selected) void select(selected)
})

els.reset.addEventListener('click', () => viewer.frame())

// ------------------------------------------------------------------ каталог

function renderCatalog(): void {
  els.catalog.replaceChildren()
  if (parts.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.textContent = 'каталог пуст — положите .stl в public/parts и запустите npm run parts'
    els.catalog.append(empty)
    return
  }

  for (const part of parts) {
    const button = document.createElement('button')
    button.className = 'part' + (part.id === selected?.id ? ' active' : '')

    const name = document.createElement('div')
    name.className = 'name'
    name.textContent = part.name
    button.append(name)

    if (part.note) {
      const note = document.createElement('div')
      note.className = 'note'
      note.textContent = part.note
      button.append(note)
    }
    if (part.sliced?.[printer.id]) {
      const badge = document.createElement('span')
      badge.className = 'badge'
      badge.textContent = '● нарезано, печатать сразу'
      button.append(badge)
    }

    button.addEventListener('click', () => void select(part))
    els.catalog.append(button)
  }
}

// ------------------------------------------------------------------ выбор

async function select(part: CatalogPart): Promise<void> {
  selected = part
  renderCatalog()
  els.spinner.hidden = false

  try {
    const geometry = await loadModel(part)
    geometry.computeBoundingBox()
    sizes = measure(geometry)
    const room = fit(sizes, printer)
    viewer.show(geometry, room.fits)
    renderInfo(sizes, part)
    renderFit(room, part)
  } catch (err) {
    sizes = null
    viewer.clear()
    els.info.className = 'warn'
    els.info.textContent = err instanceof Error ? err.message : String(err)
    els.fitPanel.hidden = true
  } finally {
    els.spinner.hidden = true
  }
}

function renderInfo(m: Measurements, part: CatalogPart): void {
  const cost = estimate(m, printer)
  els.info.className = ''
  els.info.replaceChildren()

  const rows: [string, string][] = [
    ['Размер', `${mm(m.size.x)} × ${mm(m.size.y)} × ${mm(m.size.z)}`],
    ['Объём', cm3(m.volume)],
    ['Треугольников', m.triangles.toLocaleString('ru-RU')],
    ['Пластика', `≈ ${cost.grams.toFixed(1)} г`],
    ['Прутка', `≈ ${(cost.length / 1000).toFixed(2)} м`],
  ]

  const table = document.createElement('table')
  for (const [label, value] of rows) {
    const tr = document.createElement('tr')
    const td1 = document.createElement('td')
    td1.textContent = label
    const td2 = document.createElement('td')
    td2.textContent = value
    tr.append(td1, td2)
    table.append(tr)
  }
  els.info.append(table)

  const hint = document.createElement('div')
  hint.className = 'hint'
  hint.textContent = `${part.model} · расход посчитан на глаз при 15% заполнении, слайсер даст точнее`
  els.info.append(hint)
}

function renderFit(room: ReturnType<typeof fit>, part: CatalogPart): void {
  els.fitPanel.hidden = false
  els.fit.replaceChildren()
  els.ways.replaceChildren()

  if (!room.fits) {
    els.fit.className = 'warn'
    els.fit.textContent =
      `Не влезает на стол ${printer.name}: по оси ${room.axis.toUpperCase()} ` +
      `длиннее на ${mm(room.over)}. Стол ${printer.bed.x}×${printer.bed.y}×${printer.bed.z} мм.`
    return
  }

  els.fit.className = 'tag'
  els.fit.textContent = `Влезает на стол ${printer.bed.x}×${printer.bed.y}×${printer.bed.z} мм.`
  renderWays(part)
}

/** Лесенка способов: чем выше, тем меньше делать ребёнку. */
function renderWays(part: CatalogPart): void {
  const offers = offersFor(part, printer)

  offers.forEach((offer, index) => {
    const row = document.createElement('div')
    row.className = 'way'

    const button = document.createElement('button')
    // Верхний способ — самый простой, его и подсвечиваем.
    if (index === 0) button.className = 'primary'
    button.textContent = offer.label
    button.addEventListener('click', () => {
      void (async () => {
        button.disabled = true
        try {
          await offer.send()
        } catch (err) {
          hint.className = 'hint warn'
          hint.textContent = err instanceof Error ? err.message : String(err)
        } finally {
          button.disabled = false
        }
      })()
    })

    const hint = document.createElement('div')
    hint.className = 'hint'
    hint.textContent = offer.hint

    row.append(button, hint)
    els.ways.append(row)
  })
}

// ------------------------------------------------------------------ принтер

/**
 * Панель показывается только там, где до принтера вообще можно дотянуться,
 * то есть в приложении. В браузере её нет: обещать кнопку, которая заведомо
 * не сработает, хуже, чем не показывать её вовсе.
 */
if (hasPrinterBridge()) {
  els.printerPanel.hidden = false

  void printerBridge
    .settings()
    .then((s) => {
      els.prIp.value = s.ip
      els.prSerial.value = s.serial
      // Код не приходит и не должен: показываем только, что он задан.
      els.prCode.placeholder = s.hasCode ? 'код сохранён, введите новый чтобы заменить' : '8 цифр с экрана принтера'
      if (s.localIp && !s.configured) {
        els.prIp.placeholder = s.localIp.replace(/\.\d+$/, '.___')
        els.prNote.textContent =
          `iPad в сети как ${s.localIp}. Код доступа появится на экране принтера ` +
          'только после включения LAN Only Mode.'
      }
      // Реквизиты уже есть — незачем заставлять жать кнопку, чтобы увидеть статус.
      if (s.configured) {
        els.prNote.textContent = 'подключаюсь к принтеру…'
        printerBridge
          .watch()
          .then(() => { els.prNote.textContent = 'связь есть, статус обновляется сам' })
          .catch((err: unknown) => {
            els.prNote.className = 'hint warn'
            els.prNote.textContent = err instanceof Error ? err.message : String(err)
          })
      }
    })
    .catch(() => undefined)

  els.prSave.addEventListener('click', () => {
    void (async () => {
      els.prSave.disabled = true
      try {
        const saved = await printerBridge.configure(els.prIp.value, els.prSerial.value, els.prCode.value)
        els.prCode.value = ''
        els.prCode.placeholder = saved.hasCode ? 'код сохранён, введите новый чтобы заменить' : '8 цифр с экрана принтера'
        els.prNote.className = 'hint'
        els.prNote.textContent = saved.configured ? 'сохранено' : 'заполните все три поля'
      } catch (err) {
        els.prNote.className = 'hint warn'
        els.prNote.textContent = err instanceof Error ? err.message : String(err)
      } finally {
        els.prSave.disabled = false
      }
    })()
  })

  els.prCheck.addEventListener('click', () => {
    void (async () => {
      els.prCheck.disabled = true
      els.prNote.className = 'hint'
      els.prNote.textContent = 'подключаюсь к принтеру…'
      try {
        await printerBridge.watch()
        els.prNote.textContent = 'связь есть, статус обновляется сам'
      } catch (err) {
        els.prNote.className = 'hint warn'
        els.prNote.textContent = err instanceof Error ? err.message : String(err)
      } finally {
        els.prCheck.disabled = false
      }
    })()
  })

  els.prTimelapse.addEventListener('change', () => {
    setTimelapse(els.prTimelapse.checked)
    if (els.prTimelapse.checked) void films()
  })

  /**
   * Что уже снято. Ролики лежат на карте принтера, качаем по требованию:
   * они по несколько мегабайт, тянуть их все ради списка незачем.
   */
  async function films(): Promise<void> {
    els.prFilms.replaceChildren()
    try {
      const { files } = await printerBridge.timelapses()
      if (files.length === 0) {
        const empty = document.createElement('div')
        empty.className = 'hint'
        empty.textContent = 'снятого пока нет — включите галочку и запустите печать'
        els.prFilms.append(empty)
        return
      }
      for (const file of files) {
        const button = document.createElement('button')
        button.textContent = `▶ ${file}`
        button.addEventListener('click', () => {
          void (async () => {
            button.disabled = true
            const was = button.textContent
            button.textContent = 'качаю…'
            try {
              await printerBridge.playTimelapse(file)
            } catch (err) {
              button.textContent = err instanceof Error ? err.message : String(err)
              return
            } finally {
              if (button.textContent === 'качаю…') button.textContent = was
              button.disabled = false
            }
          })()
        })
        els.prFilms.append(button)
      }
    } catch (err) {
      const box = document.createElement('div')
      box.className = 'hint warn'
      box.textContent = err instanceof Error ? err.message : String(err)
      els.prFilms.append(box)
    }
  }

  // Статус приходит сам, по мере того как принтер его шлёт.
  onPrinterStatus((status) => {
    if (!status) {
      els.prNote.className = 'hint warn'
      els.prNote.textContent = 'связь с принтером потеряна, восстанавливаю…'
      return
    }
    renderStatus(status)
    // Печать кончилась — ролик уже дописан, можно предлагать.
    if (status.state === 'FINISH' && els.prTimelapse.checked) void films()
  })

  /** Состояния принтера словами, а не как в протоколе. */
  const STATE_TEXT: Record<string, string> = {
    IDLE: 'ждёт',
    PREPARE: 'готовится',
    RUNNING: 'печатает',
    PAUSE: 'на паузе',
    FINISH: 'готово',
    FAILED: 'ошибка',
    SLICING: 'режет',
  }

  function renderStatus(st: PrinterStatus): void {
    const rows: [string, string][] = [
      ['Состояние', STATE_TEXT[st.state] ?? st.state],
      ['Сопло', heat(st.nozzle, st.nozzleTarget)],
      ['Стол', heat(st.bed, st.bedTarget)],
    ]
    if (st.totalLayers > 0) rows.push(['Слой', `${st.layer} из ${st.totalLayers}`])
    if (st.percent > 0 || st.state === 'RUNNING') rows.push(['Готово', `${st.percent}%`])
    if (st.remaining > 0) rows.push(['Осталось', `${st.remaining} мин`])
    if (st.job) rows.push(['Файл', st.job])

    const table = document.createElement('table')
    for (const [label, value] of rows) {
      const tr = document.createElement('tr')
      const a = document.createElement('td')
      a.textContent = label
      const b = document.createElement('td')
      b.textContent = value
      tr.append(a, b)
      table.append(tr)
    }
    els.prStatus.replaceChildren(table)

    // Полоска прогресса: ребёнку она понятнее любых цифр.
    if (st.state === 'RUNNING' || st.percent > 0) {
      const bar = document.createElement('div')
      bar.className = 'bar'
      const fill = document.createElement('div')
      fill.style.width = `${Math.max(0, Math.min(100, st.percent))}%`
      bar.append(fill)
      els.prStatus.append(bar)
    }
  }

  const heat = (now: number, target: number): string =>
    target > 0 ? `${Math.round(now)} → ${Math.round(target)} °C` : `${Math.round(now)} °C`
}

// ------------------------------------------------------------------ старт

loadCatalog()
  .then((list) => {
    parts = list
    els.count.textContent = `${list.length} деталей`
    renderCatalog()
    // Домашка из урока ведёт сюда с `?part=<id>` — открываем сразу нужную деталь.
    const wanted = new URLSearchParams(location.search).get('part')
    const first = list.find((p) => p.id === wanted) ?? list[0]
    if (first) void select(first)
  })
  .catch((err: unknown) => {
    els.catalog.replaceChildren()
    const box = document.createElement('div')
    box.className = 'warn'
    box.textContent = err instanceof Error ? err.message : String(err)
    els.catalog.append(box)
  })
