import * as Blockly from 'blockly/core'
import spikeCatalog from '../../../shared/assist/blocks.catalog.json'
import wedoCatalog from '../../../shared/assist/blocks.wedo.catalog.json'
import toolsJson from '../../../shared/assist/blocks.tools.json'
import { checkCall } from '../../../shared/assist/validate'
import type { PrimeHub } from '../../hub/prime-hub'
import type { SmartHub } from '../../hub/smarthub'
import type { LessonProgram } from '../../lesson/programs'
import { ringAt, ringOff } from '../ring'
import type { Applied, AssistModule, LocalReply, Mode, Snapshot, ToolCall, ToolSpec } from '../types'
import {
  directAnswer, localAnswer, suggestAsks,
  type BlocksSnapshot, type CatalogBlock, type Hardware, type Node, type Place, type SimSummary,
} from '../../../shared/assist-blocks/local.ts'

/**
 * Помощник в редакторе блоков.
 *
 * Единственное место, где помощник знает про Blockly. Отдаёт снимок
 * программы деревом с id блоков, применяет пять действий из словаря
 * (`shared/assist/blocks.tools.json`) и умеет вернуть всё как было.
 *
 * Живёт в двух местах: в уроке (с хабом) и в школе кода (без хаба —
 * программу исполняет динозавр на экране, `place: 'school'`). Снимок
 * говорит модели, где именно, а хаб в школе — `null`, не «не подключён».
 *
 * ПОЧЕМУ ВЫЗОВЫ, А НЕ НОВОЕ СОСТОЯНИЕ. В игровой мастерской модель возвращает
 * файлы целиком, и там это работает: файлы и так живут в Firestore. Здесь
 * мастерская ребёнка лежит в localStorage, сервер её не видит, а полная
 * сериализация Blockly от модели — это переставленные координаты и потерянный
 * блок, которого модель не поняла. Ребёнок этого не просил. Вызовы же
 * применяются по одному, на глазах, с фразой — и откатываются одной кнопкой.
 *
 * ПОЧЕМУ ID, А НЕ ПУТЬ ОТ СТАРТА. `Blockly.serialization` пишет id по
 * умолчанию (`saveIds = true`), мастерская сохраняется и грузится этой же
 * сериализацией — значит, id переживают перезагрузку и совпадают с тем, что
 * видела модель. Адресация «третий блок внутри второго» была бы отдельной
 * неприятной неделей.
 *
 * ПОЧЕМУ ОТМЕНА — СНИМОК, А НЕ СТЕК BLOCKLY. У Blockly есть свой undo, но он
 * общий: пока кнопка «верни как было» на экране, ребёнок мог сам потянуть
 * блок, и `workspace.undo()` откатил бы его правку, а не Бипа. Снимок до
 * применения возвращает ровно то, что было, — и прячется, как только ребёнок
 * пошёл дальше (`onSettled`).
 *
 * Всё, что считается без модели (вопросы про экран и кубики, разбор
 * программы по устройству, готовые вопросы), — в `shared/assist-blocks/local.ts`,
 * без Blockly и без DOM; тот же разбор читает воркер. Здесь только склейка с
 * холстом и страницей.
 */

/**
 * Два каталога на две палитры: уроки динозавров идут на WeDo 2.0
 * (`editor/wedo-blocks.ts`), школа кода и остальные уроки — на SPIKE Prime
 * (`editor/blocks.ts`). Типы кубиков совпадают, поля и железо — нет.
 */
const CATALOGS: Readonly<Record<Hardware, readonly CatalogBlock[]>> = {
  spike: spikeCatalog.blocks as CatalogBlock[],
  wedo: wedoCatalog.blocks as CatalogBlock[],
}
const TOOLS = toolsJson.tools as ToolSpec[]

/** Готовые вопросы, если `suggest` не собрался. Первые два — то, с чем приходят чаще всего. */
const QUICK = ['Почему не едет?', 'Что не так?', 'Почему не останавливается?', 'Как сделать, чтобы повторялось?']

/** Кнопки страницы, на которые Бип показывает пальцем. */
export type BlocksButton = 'run' | 'stop' | 'connect' | 'show' | 'help' | 'hand' | 'tilt'
const BUTTONS: ReadonlySet<string> = new Set<BlocksButton>(['run', 'stop', 'connect', 'show', 'help', 'hand', 'tilt'])

export interface BlocksModuleOptions {
  /** Холст пересоздаётся при повороте телефона — поэтому функция, а не ссылка. */
  readonly workspace: () => Blockly.WorkspaceSvg
  /** Хаб; `null` — его нет вовсе (школа кода). */
  readonly hub: PrimeHub | SmartHub | null
  /** Какая палитра на холсте. По умолчанию — SPIKE Prime. */
  readonly hardware?: Hardware
  /** Урок или школа кода. По умолчанию — урок. */
  readonly place?: Place
  readonly lessonId: string
  readonly program: LessonProgram | null
  /** Одной фразой, что должно получиться. */
  readonly goal: string
  /** Последние строки из «что происходит». */
  readonly log: () => readonly string[]
  /** Сколько раз запускали программу за этот заход. */
  readonly runs: () => number
  /** Отчёт последнего прогона на симуляторе (школа кода). */
  readonly sim?: () => SimSummary | null
  /** Где на странице кнопка — для кольца. Нет — палец на кнопки не показывает. */
  readonly button?: (name: BlocksButton) => Element | null
}

export function createBlocksModule(o: BlocksModuleOptions): AssistModule {
  const openedAt = Date.now()
  const settled = new Set<() => void>()
  const place: Place = o.place ?? 'lesson'
  const hardware: Hardware = o.hardware ?? 'spike'
  const CATALOG_LIST = CATALOGS[hardware]
  const CATALOG = new Map(CATALOG_LIST.map((b) => [b.type, b]))

  /*
   * Ребёнок пошёл дальше: сам подвинул блок или поменял число. Правки самого
   * Бипа тоже приходят сюда событиями, поэтому на время применения слушатель
   * глушится флагом.
   */
  let applying = false
  o.workspace().addChangeListener((e: Blockly.Events.Abstract) => {
    if (applying || e.isUiEvent) return
    for (const cb of settled) cb()
  })

  // ─── снимок ────────────────────────────────────────────────────────────────

  /** Подпись блока с его значениями: «скорость мотора PORT=ANY (любой) SPEED=10». */
  function describe(block: Blockly.Block): string {
    const def = CATALOG.get(block.type)
    if (!def) return block.type
    const values = def.fields.map((f) => {
      const v = block.getFieldValue(f.name)
      if (f.kind === 'dropdown') {
        const text = f.options?.find((x) => x.key === v)?.text
        return `${f.name}=${v}${text ? ` (${text})` : ''}`
      }
      return `${f.name}=${v}`
    })
    const label = def.label.replace(/\s*\{[A-Z_]+\}/g, '').trim()
    return values.length ? `${label} ${values.join(' ')}` : label
  }

  function fieldsOf(block: Blockly.Block): Record<string, string | number> {
    const out: Record<string, string | number> = {}
    for (const f of CATALOG.get(block.type)?.fields ?? []) {
      const v = block.getFieldValue(f.name)
      out[f.name] = f.kind === 'number' ? Number(v) : String(v)
    }
    return out
  }

  interface Walk {
    readonly lines: string[]
    readonly ids: string[]
    readonly types: Record<string, string>
    readonly nodes: Node[]
  }

  function tree(block: Blockly.Block | null, depth: number, w: Walk, attached: boolean, inLoop: boolean): void {
    for (let b = block; b; b = b.getNextBlock()) {
      w.lines.push(`${'  '.repeat(depth)}[${b.id}] ${describe(b)}`)
      w.ids.push(b.id)
      w.types[b.id] = b.type
      const body = b.getInput('BODY')?.connection?.targetBlock() ?? null
      if (b.type !== 'robolab_start') {
        const node: Node = { id: b.id, type: b.type, fields: fieldsOf(b), attached, inLoop, last: !b.getNextBlock(), depth }
        w.nodes.push(CATALOG.get(b.type)?.body && !body ? { ...node, emptyBody: true } : node)
      }
      const loop = inLoop || b.type === 'robolab_forever' || b.type === 'robolab_repeat'
      if (body) tree(body, depth + 1, w, attached, loop)
      else if (CATALOG.get(b.type)?.body) w.lines.push(`${'  '.repeat(depth + 1)}(пусто)`)
    }
  }

  function build(): BlocksSnapshot {
    const ws = o.workspace()
    const w: Walk = { lines: [], ids: [], types: {}, nodes: [] }
    const tops = ws.getTopBlocks(true)
    const start = tops.find((b) => b.type === 'robolab_start') ?? null
    if (start) tree(start, 0, w, true, false)
    else w.lines.push('(нет блока «запустить программу»)')
    const loose = tops.filter((b) => b !== start)
    if (loose.length) {
      w.lines.push('ОТДЕЛЬНО (не прицеплены к старту, не исполняются):')
      for (const b of loose) tree(b, 1, w, false, false)
    }
    const hub = o.hub
    return {
      place,
      hardware,
      program: w.lines.join('\n'),
      ids: w.ids,
      types: w.types,
      nodes: w.nodes,
      palette: o.program?.palette ? [...o.program.palette] : null,
      lesson: { goal: o.goal, steps: o.program?.steps ?? [] },
      hub: hub
        ? {
            connected: hub.connected,
            battery: hub.batteryLevel ?? null,
            ports: hub.ports.map((p) => ({ port: p.port, name: p.name })),
          }
        : null,
      sim: o.sim?.() ?? null,
      runs: o.runs(),
      secondsHere: Math.round((Date.now() - openedAt) / 1000),
      log: o.log().slice(-5),
    }
  }

  const snapshot = (): Snapshot => build() as unknown as Snapshot

  // ─── показать пальцем ──────────────────────────────────────────────────────

  /** Кубик в палитре; палитра по дороге прокручивается к нему. */
  function paletteBlock(type: string): Element | null {
    const ws = o.workspace()
    const fw = ws.getFlyout()?.getWorkspace()
    const block = fw?.getBlocksByType(type, false)[0] as Blockly.BlockSvg | undefined
    if (!fw || !block) return null
    try {
      fw.scrollBoundsIntoView(block.getBoundingRectangle(), 24)
    } catch {
      // Палитра лентой не прокручивается этим способом — кольцо встанет и так.
    }
    return block.getSvgRoot()
  }

  /**
   * Куда показать: блок на холсте по id, кубик в палитре (`palette-<тип>`),
   * кнопка страницы (`run`, `connect`, `show`…). Незнакомое — ничего:
   * кольцо в пустоту хуже, чем без кольца.
   */
  function focus(id: string | null): void {
    const ws = o.workspace()
    ringOff()
    ws.highlightBlock(null)
    if (!id) return
    if (id.startsWith('palette-')) {
      ringAt(paletteBlock(id.slice('palette-'.length)))
      return
    }
    if (BUTTONS.has(id)) {
      ringAt(o.button?.(id as BlocksButton) ?? null)
      return
    }
    const block = ws.getBlockById(id)
    if (!block) return
    ws.centerOnBlock(id)
    ws.highlightBlock(id)
    ringAt(block.getSvgRoot())
  }

  // ─── объяснить ─────────────────────────────────────────────────────────────

  const quoted = (block: Blockly.Block | null): string =>
    block ? `«${describe(block).replace(/ PORT=ANY \(любой\)/g, '').replace(/ [A-Z_]+=/g, ' ').replace(/\s+\(/g, ' (')}»` : 'кубик'

  function fieldText(type: string, name: string, value: unknown): string {
    const f = CATALOG.get(type)?.fields.find((x) => x.name === name)
    if (f?.kind === 'dropdown') return f.options?.find((x) => x.key === String(value))?.text ?? String(value)
    return String(value)
  }

  /** Подпись нового кубика словами ребёнка; порт «любой» не произносим — его и на кубике почти не видно. */
  function newLabel(type: string, fields: Record<string, unknown> | undefined): string {
    const def = CATALOG.get(type)
    if (!def) return type
    return def.label
      .replace(/\{([A-Z_]+)\}/g, (_, name: string) => {
        const f = def.fields.find((x) => x.name === name)
        const v = fields?.[name] ?? f?.default
        if (name === 'PORT' && (v === 'ANY' || v === 'любой')) return ''
        return fieldText(type, name, v)
      })
      .replace(/\s+/g, ' ')
      .trim()
  }

  function explain(call: ToolCall): string {
    const ws = o.workspace()
    const a = call.args
    const block = ws.getBlockById(String(a.block))
    switch (call.tool) {
      case 'set_field': {
        const def = CATALOG.get(block?.type ?? '')
        const label = def?.label.replace(/\s*\{[A-Z_]+\}/g, '').trim() ?? 'кубик'
        const what = a.field === 'PORT' ? 'порт' : ''
        return `Ставлю в «${label}» ${what ? `${what} ` : ''}${fieldText(block?.type ?? '', String(a.field), a.value)}`
      }
      case 'insert_after':
        return `Добавляю «${newLabel(String(a.type), a.fields as Record<string, unknown>)}» после ${quoted(block)}`
      case 'insert_into':
        return `Кладу «${newLabel(String(a.type), a.fields as Record<string, unknown>)}» внутрь ${quoted(block)}`
      case 'wrap_in':
        return `Прячу ${quoted(block)} внутрь «${newLabel(String(a.type), a.fields as Record<string, unknown>)}»`
      case 'remove_block':
        return `Убираю ${quoted(block)}`
      default:
        return 'Меняю кубик'
    }
  }

  // ─── применить ─────────────────────────────────────────────────────────────

  function make(ws: Blockly.WorkspaceSvg, type: string, fields: Record<string, unknown> | undefined): Blockly.BlockSvg {
    if (!CATALOG.has(type)) throw new Error(`типа ${type} нет в каталоге`)
    const b = ws.newBlock(type)
    for (const [name, value] of Object.entries(fields ?? {})) {
      if (b.getField(name)) b.setFieldValue(String(value), name)
    }
    b.initSvg()
    b.render()
    return b
  }

  function one(ws: Blockly.WorkspaceSvg, call: ToolCall): Blockly.Block | null {
    const errors = checkCall(TOOLS, call)
    if (errors.length) throw new Error(errors.join('; '))
    const a = call.args
    const block = ws.getBlockById(String(a.block))
    if (!block) throw new Error(`блока ${String(a.block)} нет`)
    if (block.type === 'robolab_start' && call.tool !== 'insert_after') throw new Error('«запустить» не трогаем')

    switch (call.tool) {
      case 'set_field': {
        if (!block.getField(String(a.field))) throw new Error(`у ${block.type} нет поля ${String(a.field)}`)
        block.setFieldValue(String(a.value), String(a.field))
        return block
      }
      case 'insert_after': {
        const nb = make(ws, String(a.type), a.fields as Record<string, unknown>)
        if (!block.nextConnection || !nb.previousConnection) throw new Error('сюда не вставить')
        // Занятое соединение Blockly освобождает сам: то, что стояло ниже,
        // прицепляется под конец нового блока. Это и есть «вставить между».
        block.nextConnection.connect(nb.previousConnection)
        return nb
      }
      case 'insert_into': {
        const nb = make(ws, String(a.type), a.fields as Record<string, unknown>)
        const conn = block.getInput('BODY')?.connection
        if (!conn || !nb.previousConnection) throw new Error('у блока нет тела')
        conn.connect(nb.previousConnection)
        return nb
      }
      case 'wrap_in': {
        const wrap = make(ws, String(a.type), a.fields as Record<string, unknown>)
        const inner = wrap.getInput('BODY')?.connection
        if (!inner || !block.previousConnection) throw new Error('это не обёртка')
        const parent = block.previousConnection.targetConnection
        const { x, y } = block.getRelativeToSurfaceXY()
        // Вынимаем блок так, чтобы то, что было под ним, поднялось на его
        // место (heal); потом на это место встаёт обёртка, а блок — в неё.
        block.unplug(true)
        if (parent && wrap.previousConnection) parent.connect(wrap.previousConnection)
        else wrap.moveBy(x, y)
        inner.connect(block.previousConnection)
        return wrap
      }
      case 'remove_block': {
        const parent = block.previousConnection?.targetConnection ?? null
        const body = block.getInput('BODY')?.connection?.targetBlock() ?? null
        // Содержимое тела не пропадает, а поднимается на место блока.
        if (body) body.unplug(false)
        block.dispose(true)
        if (body?.previousConnection) {
          if (parent) parent.connect(body.previousConnection)
        }
        return null
      }
      default:
        throw new Error(`неизвестное действие ${call.tool}`)
    }
  }

  async function apply(calls: readonly ToolCall[], step: (text: string, focus?: string | null) => Promise<void>): Promise<Applied> {
    const ws = o.workspace()
    const before = Blockly.serialization.workspaces.save(ws)
    const undo = async (): Promise<void> => {
      applying = true
      try {
        Blockly.serialization.workspaces.load(before, o.workspace())
      } finally {
        applying = false
      }
    }

    applying = true
    try {
      for (const call of calls) {
        const text = explain(call)
        Blockly.Events.setGroup(true)
        let touched: Blockly.Block | null
        try {
          touched = one(ws, call)
        } finally {
          Blockly.Events.setGroup(false)
        }
        await step(text, touched?.id ?? null)
      }
      return { ok: true, undo }
    } catch (err) {
      console.warn('[бип] блоки:', err)
      await undo()
      return { ok: false, undo }
    } finally {
      applying = false
    }
  }

  return {
    id: 'blocks',
    version: toolsJson.version,
    tools: TOOLS,
    lessonId: place === 'school' ? `school:${o.lessonId}` : o.lessonId,
    quickAsks: QUICK,
    snapshot,
    mode: (): Mode | null => null,
    focus,
    explain,
    apply,
    onSettled(cb) {
      settled.add(cb)
      return () => settled.delete(cb)
    },
    suggest: () => suggestAsks(build()),
    offline: (prompt, mode): LocalReply | null => localAnswer(build(), prompt, mode, CATALOG_LIST),
    direct: (prompt): LocalReply | null => directAnswer(build(), prompt, CATALOG_LIST),
  }
}
