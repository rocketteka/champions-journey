import * as Blockly from 'blockly/core'
import * as Ru from 'blockly/msg/ru'
import { TOOLBOX, toolboxFor } from '../editor/blocks'
import { isDark } from '../ui/theme'
import { fits, readProgram, toWorkspace, type Prog, type Want } from './prog'

/**
 * Холст школы кода: тот же Blockly, те же кубики и тот же вид, что в части
 * «программируем» урока (`player/code.ts`) — ребёнок, прошедший школу,
 * в уроке ничего не переучивает. Отличие одно: палитра короткая, под
 * занятие, и меняется вместе с ним.
 *
 * Наружу холст отдаёт программу деревом (`prog.ts`), умеет положить готовую,
 * подсветить исполняемый кубик и найти кубик — в палитре или на холсте —
 * чтобы Бип показал на него кольцом.
 */

export type EditorSpot = { readonly palette: string } | { readonly block: Want }

export interface Editor {
  program(): Prog
  /** Сам холст — Бипу-помощнику: он читает кубики с id и правит их на месте. */
  workspace(): Blockly.WorkspaceSvg
  load(prog: Prog): void
  setPalette(types: readonly string[]): void
  highlight(id: string | null): void
  locate(spot: EditorSpot): Element | null
  resize(): void
  destroy(): void
}

export interface EditorOptions {
  readonly palette: readonly string[]
  readonly onChange: () => void
}

let theme: Blockly.Theme | null = null

/**
 * Порт мотора в школе кода не показываем: мотор здесь один, и список «любой,
 * A, B…» — лишнее слово на кубике для того, кто читает по слогам. Кубики те
 * же, что в уроке (там порт нужен: моторов бывает два), просто поле спрятано
 * на этой странице.
 */
let portsHidden = false
function hidePorts(): void {
  if (portsHidden) return
  portsHidden = true
  for (const type of ['robolab_motor_on', 'robolab_motor_speed', 'robolab_motor_direction', 'robolab_motor_for']) {
    const def = Blockly.Blocks[type] as { init(this: Blockly.Block): void } | undefined
    if (!def) continue
    const init = def.init
    def.init = function (this: Blockly.Block) {
      init.call(this)
      this.getField('PORT')?.setVisible(false)
    }
  }
}

/** Цвета холста — из токенов темы, взятыми один раз при создании (Blockly рисует в SVG). */
function themeFor(): Blockly.Theme {
  if (theme) return theme
  const dark = isDark()
  const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  theme = Blockly.Theme.defineTheme(dark ? 'cj-school-dark' : 'cj-school-light', {
    name: dark ? 'cj-school-dark' : 'cj-school-light',
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: token('--bg'),
      toolboxBackgroundColour: token('--panel'),
      flyoutBackgroundColour: token('--panel'),
      flyoutOpacity: 1,
      scrollbarColour: token('--line-strong'),
      insertionMarkerColour: token('--act'),
      insertionMarkerOpacity: 0.6,
    },
  })
  return theme
}

export function createEditor(host: HTMLElement, options: EditorOptions): Editor {
  Blockly.setLocale(Ru as unknown as Record<string, string>)
  hidePorts()
  const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const narrow = matchMedia('(max-width: 900px)').matches

  const box = document.createElement('div')
  box.className = 'school-canvas'
  host.replaceChildren(box)

  const workspace = Blockly.inject(box, {
    toolbox: toolboxFor(options.palette, TOOLBOX),
    theme: themeFor(),
    renderer: 'zelos',
    // Палитра лентой сверху, как в уроке на телефоне: колонка с кубиками в
    // полтора кубика шириной, а столбиком палитра съедала бы её целиком.
    horizontalLayout: true,
    toolboxPosition: 'start',
    grid: { spacing: 26, length: 3, colour: token('--line'), snap: true },
    zoom: { controls: false, wheel: true, startScale: narrow ? 0.78 : 0.9, minScale: 0.5, maxScale: 1.6 },
    // Корзины нет: кубик стирается перетаскиванием обратно в палитру, как в Scratch.
    trashcan: false,
    move: { scrollbars: true, drag: true, wheel: true },
  })

  workspace.addChangeListener((event: Blockly.Events.Abstract) => {
    if (event.isUiEvent) return
    options.onChange()
  })

  const observer = new ResizeObserver(() => Blockly.svgResize(workspace))
  observer.observe(box)

  function flyoutBlock(type: string): Blockly.BlockSvg | null {
    const flyout = workspace.getFlyout()
    const fw = flyout?.getWorkspace()
    const block = fw?.getBlocksByType(type, false)[0] as Blockly.BlockSvg | undefined
    if (!fw || !block) return null
    // Лента прокручивается своей полосой, а не `scrollBoundsIntoView`:
    // кладём кубик у левого края, как делает колёсико у самого Blockly.
    try {
      const metrics = fw.getMetricsManager()
      const view = metrics.getViewMetrics()
      const scroll = metrics.getScrollMetrics()
      const left = block.getBoundingRectangle().left * fw.scale - scroll.left - 16
      fw.scrollbar?.setX(Math.max(0, Math.min(left, scroll.width - view.width)))
    } catch {
      /* палитра без прокрутки — кубик и так виден */
    }
    return block
  }

  function canvasBlock(want: Want): Blockly.BlockSvg | null {
    const block = (workspace.getBlocksByType(want.type, false) as Blockly.BlockSvg[]).find((b) => {
      const fields: Record<string, string> = {}
      for (const [name] of Object.entries(want.fields ?? {})) fields[name] = String(b.getFieldValue(name))
      return fits({ type: b.type, fields, body: [] }, want)
    })
    if (!block) return null
    try {
      workspace.scrollBoundsIntoView(block.getBoundingRectangle(), 24)
    } catch {
      /* холст маленький — кубик уже в кадре */
    }
    return block
  }

  return {
    program: () => readProgram(workspace),
    workspace: () => workspace,
    load(prog) {
      Blockly.serialization.workspaces.load(toWorkspace(prog), workspace)
    },
    setPalette(types) {
      workspace.updateToolbox(toolboxFor(types, TOOLBOX))
    },
    highlight(id) {
      workspace.highlightBlock(id)
    },
    locate(spot) {
      const block = 'palette' in spot ? flyoutBlock(spot.palette) : canvasBlock(spot.block)
      return (block?.getSvgRoot() as Element | undefined) ?? null
    },
    resize: () => Blockly.svgResize(workspace),
    destroy() {
      observer.disconnect()
      workspace.dispose()
      box.remove()
    },
  }
}
