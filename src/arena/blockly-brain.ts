import * as Blockly from 'blockly/core'
import * as Ru from 'blockly/msg/ru'
import {
  ARG_TEXT, BLOCK_LIST, BLOCKS, MAX_ACTIONS, MAX_DEPTH, MAX_REPEAT, SENSORS, SIDE_TEXT, blockSpeech, blockText, isControl,
  ruleText,
  type Action, type ActionId, type Arg, type Block, type BlockId, type Brain, type Cond, type ControlId,
  type PlainAction, type Rule, type Side, type Thing,
} from '../../shared/arena/index'
import { speak } from '../ui/speak'
import { isDark } from '../ui/theme'
import '../ui/arena-blockly.css'
import { blockIcon } from './block-icons'
import type { BrainEditor, BrainEditorOptions, EditorSpot, HatInfo } from './brain-editor'
import { toast } from './toast'

/**
 * Редактор мозга: скрипты на холсте Blockly, как в Scratch.
 *
 * Мозг — список правил «когда → шаги». На холсте каждое правило — это
 * шапка и столбик под ней. Шапок может быть несколько, они лежат где
 * угодно; ребёнок собирает их параллельно, как скрипты в Scratch.
 *
 * Порядок правил — сверху вниз по холсту: срабатывает первая подходящая
 * шапка, и та, что выше, важнее. У каждой шапки номер, чтобы порядок был
 * виден, а не угадывался; подсказки разбора говорят «подними правило
 * выше», и это буквально — перетащить шапку вверх.
 *
 * Четыре рода блоков, как в настоящем языке — события, датчики, команды,
 * управление:
 *   • шапки: «при старте», «всегда» и одна общая «когда ⬡» с гнездом для
 *     датчика (`arena_when`). Не по шапке на датчик: датчик — один и тот же
 *     блок, куда бы его ни положили — в «когда», в «если», в «пока не».
 *   • датчик `arena_see` — шестиугольник с двумя списками «[где] [что]»:
 *     впереди / слева / справа / подо мной × стена / шипы / звезда / линия…
 *     Один блок вместо двадцати; второй список показывает только те вещи,
 *     что выданы на неделю. Ещё есть «везу кубик» — память робота.
 *   • `arena_<действие>` — команда: стык сверху и снизу; у «повернуть» и
 *     «ехать вперёд» — список варианта.
 *   • `arena_if`, `arena_if_else`, `arena_repeat`, `arena_until` —
 *     управление: С-образные блоки с гнездом для датчика (кроме
 *     «повторить», у него число) и телом для шагов.
 *
 * Чтение холста — `workspaceToBrain`: шапки в порядке (y, x), под каждой —
 * цепочка шагов через `getNextBlock()`, тела управления — рекурсивно.
 * Пустая шапка, пустое гнездо датчика, бесхозные стопки — в `problems`.
 *
 * Мест нет — блоки не удаляем: лишние шапки и лишние шаги краснеют и
 * носят восклицательный знак, `getBrain()` их не берёт.
 */

// ─── цвета ───────────────────────────────────────────────────────────────────

/** Те же цвета, что в палитре урока (`src/editor/blocks.ts`): события синие, датчики бирюзовые, моторы оранжевые. */
const COLOR_ACTION = '#f2a33c'
const COLOR_FLOW = '#5b8def'
const COLOR_SENSE = '#2ea3c9'
/** Управление — своё, фиолетовое: не датчик и не мотор. */
const COLOR_CONTROL = '#8e5fd6'
/** Сверх лимита. Не «отключено», а «перебор» — блок живой. */
const COLOR_OVER = '#e0574f'

const ICON_STROKE = '#ffffff'
const ICON_SIZE = 36
const ICON_SMALL = 28

const LIMIT_RULES = 'Мест для правил больше нет — убери одно'
const LIMIT_ACTIONS = `В одном столбике не больше ${MAX_ACTIONS} шагов`
const LIMIT_DEPTH = `Слишком глубоко: не больше ${MAX_DEPTH} уровней вложенности`

/** Раскладка при `setBrain`: отступ слева, первая шапка, высота шапки и шага, зазор. */
const LAYOUT = { x: 30, y: 24, hat: 78, action: 52, gap: 28 }

// ─── имена и картинки ────────────────────────────────────────────────────────

/** Типы блоков Blockly, которых нет в реестре один к одному. */
const T = {
  start: 'arena_when_start',
  always: 'arena_when_always',
  when: 'arena_when',
  see: 'arena_see',
  carrying: 'arena_is_carrying',
} as const

const actionType = (id: ActionId): string => `arena_${id}`
const controlType = (id: ControlId): string => `arena_${id.replace(/-/g, '_')}`

const ACTION_ID: ReadonlyMap<string, ActionId> = new Map(
  BLOCK_LIST.filter((b) => b.kind === 'action').map((b) => [actionType(b.id as ActionId), b.id as ActionId]),
)
const CONTROL_ID: ReadonlyMap<string, ControlId> = new Map(
  BLOCK_LIST.filter(isControl).map((b) => [controlType(b.id), b.id]),
)
const HAT_TYPES: readonly string[] = [T.start, T.always, T.when]

const isThing = (id: string): id is Thing => (SENSORS as readonly string[]).includes(id)
const sidesOf = (thing: Thing): readonly Side[] => (BLOCKS[thing].args ?? []) as readonly Side[]

/** Варианты команд в выпадающем списке: «повернуть» и «ехать вперёд». */
function argOptions(b: Block): readonly (readonly [string, Arg])[] {
  return (b.args ?? []).map((a) => [ARG_TEXT[b.id]?.[a] ?? a, a] as const)
}

function iconSrc(id: BlockId | 'when', arg?: Arg): string {
  const svg = blockIcon(id, arg)
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replaceAll('currentColor', ICON_STROKE)
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function iconField(id: BlockId | 'when', arg: Arg | undefined, alt: string, size = ICON_SIZE): object {
  return { type: 'field_image', name: 'IMG', src: iconSrc(id, arg), width: size, height: size, alt }
}

// ─── что выдано на неделю ────────────────────────────────────────────────────

/**
 * Какие вещи датчик показывает во втором списке. Одно на страницу: реестр
 * блоков Blockly общий, а генератор списка читает это при каждом открытии.
 */
let things: Thing[] = [...SENSORS]

const thingsOf = (ids: readonly BlockId[]): Thing[] => SENSORS.filter((t) => ids.includes(t))

// ─── определения блоков ──────────────────────────────────────────────────────

let blocksDefined = false

function bareHatDef(id: 'start' | 'always'): object {
  const b = BLOCKS[id]
  return {
    type: id === 'start' ? T.start : T.always,
    message0: '%1 %2 %3',
    args0: [{ type: 'field_label', name: 'NO', text: '' }, iconField(id, undefined, b.ui.speech), { type: 'field_label', text: b.ui.text }],
    hat: 'cap',
    nextStatement: 'arena_step',
    colour: COLOR_FLOW,
    tooltip: id === 'start'
      ? 'При старте: один раз, в самом начале, раньше всех правил. Сюда пишут алгоритм по шагам'
      : 'Всегда: срабатывает, когда ничего выше не подошло. Всё, что ниже «всегда», не сработает никогда',
  }
}

function whenHatDef(): object {
  return {
    type: T.when,
    message0: '%1 %2 когда %3',
    args0: [
      { type: 'field_label', name: 'NO', text: '' },
      iconField('when', undefined, 'когда'),
      { type: 'input_value', name: 'COND', check: 'Boolean' },
    ],
    hat: 'cap',
    nextStatement: 'arena_step',
    colour: COLOR_FLOW,
    tooltip: 'Когда датчик в гнезде говорит «да» — робот делает то, что под шапкой',
  }
}

function carryingDef(): object {
  const b = BLOCKS.carrying
  return {
    type: T.carrying,
    message0: '%1 %2',
    args0: [iconField('carrying', undefined, b.ui.speech, ICON_SMALL), { type: 'field_label', text: b.ui.text }],
    output: 'Boolean',
    colour: COLOR_SENSE,
    tooltip: 'Кубик в руке. Память робота, а не клетка мира',
  }
}

/**
 * Датчик «[где] [что]». Списки живые: второй показывает только вещи этой
 * недели, первый прячет «подо мной» у стены и «свободно» — под роботом
 * стены не бывает. Поэтому блок определён не JSON, а руками: JSON-списку
 * функцию не дать.
 */
function defineSee(): void {
  const whatOptions = (): Blockly.MenuOption[] => {
    const list = things.length > 0 ? things : [...SENSORS]
    return list.map((t) => [BLOCKS[t].ui.text, t])
  }
  const sideOptions = function (this: Blockly.FieldDropdown): Blockly.MenuOption[] {
    const block = this.getSourceBlock()
    const raw = block?.getFieldValue('WHAT')
    const thing: Thing = raw && isThing(raw) ? raw : (things[0] ?? 'wall')
    return sidesOf(thing).map((s) => [SIDE_TEXT[s], s])
  }
  Blockly.Blocks[T.see] = {
    init(this: Blockly.Block) {
      const what = new Blockly.FieldDropdown(whatOptions)
      const side = new Blockly.FieldDropdown(sideOptions)
      // Сменил вещь на такую, у которой этой стороны нет, — сторона сама становится «впереди».
      what.setValidator((v: string) => {
        const block = what.getSourceBlock()
        if (block && isThing(v) && !(sidesOf(v) as readonly string[]).includes(block.getFieldValue('SIDE') ?? '')) {
          block.setFieldValue('ahead', 'SIDE')
        }
        return v
      })
      this.appendDummyInput()
        .appendField(new Blockly.FieldImage(iconSrc('wall', 'ahead'), ICON_SMALL, ICON_SMALL, 'датчик'), 'IMG')
        .appendField(side, 'SIDE')
        .appendField(what, 'WHAT')
      this.setOutput(true, 'Boolean')
      this.setColour(COLOR_SENSE)
      this.setTooltip('Датчик: что робот видит в клетке впереди, слева, справа или под собой')
    },
  }
}

function actionDef(b: Block): object {
  const first = b.args?.[0]
  const args: object[] = [iconField(b.id, first, b.ui.speech), { type: 'field_label', text: b.ui.text }]
  const options = argOptions(b)
  if (options.length > 0) args.push({ type: 'field_dropdown', name: 'ARG', options: options.map(([text, arg]) => [text, arg]) })
  return {
    type: actionType(b.id as ActionId),
    message0: options.length > 0 ? '%1 %2 %3' : '%1 %2',
    args0: args,
    previousStatement: 'arena_step',
    nextStatement: 'arena_step',
    colour: COLOR_ACTION,
    tooltip: TOOLTIP[b.id] ?? blockText(b.id, first),
  }
}

const TOOLTIP: Readonly<Partial<Record<BlockId, string>>> = {
  forward: 'Ехать вперёд: одна клетка в скрипте, а под шапкой в одиночку — пока условие держит. Медленно — вдвое тише, шипы не оглушают',
  turn: 'Повернуть на месте: налево, направо или кругом. Один тик',
  stop: 'Стоять этот тик. Робот, который стоит три секунды, заканчивает заезд',
  wait: 'Постоять одну секунду',
  take: 'Взять то, что под роботом: звезду — в счёт, кубик — в руку',
  drop: 'Положить кубик из руки под робота',
}

function controlDefs(): object[] {
  const common = { previousStatement: 'arena_step', nextStatement: 'arena_step', colour: COLOR_CONTROL }
  return [
    {
      type: controlType('if'),
      message0: '%1 если %2',
      args0: [iconField('if', undefined, 'если', ICON_SMALL), { type: 'input_value', name: 'COND', check: 'Boolean' }],
      message1: 'то %1',
      args1: [{ type: 'input_statement', name: 'THEN', check: 'arena_step' }],
      tooltip: 'Если датчик говорит «да» — робот делает то, что внутри. Нет — идёт дальше',
      ...common,
    },
    {
      type: controlType('if-else'),
      message0: '%1 если %2',
      args0: [iconField('if-else', undefined, 'если, иначе', ICON_SMALL), { type: 'input_value', name: 'COND', check: 'Boolean' }],
      message1: 'то %1',
      args1: [{ type: 'input_statement', name: 'THEN', check: 'arena_step' }],
      message2: 'иначе %1',
      args2: [{ type: 'input_statement', name: 'ELSE', check: 'arena_step' }],
      tooltip: '«Да» — делает первое, «нет» — второе. Так робот сам решает, объезжать слева или справа',
      ...common,
    },
    {
      type: controlType('repeat'),
      message0: '%1 повторить %2 раз',
      args0: [
        iconField('repeat', undefined, 'повторить', ICON_SMALL),
        { type: 'field_number', name: 'TIMES', value: 3, min: 1, max: MAX_REPEAT, precision: 1 },
      ],
      message1: '%1',
      args1: [{ type: 'input_statement', name: 'DO', check: 'arena_step' }],
      tooltip: `Повторить то, что внутри, столько раз (от 1 до ${MAX_REPEAT}). Пока повторяет — по сторонам не смотрит`,
      ...common,
    },
    {
      type: controlType('until'),
      message0: '%1 пока не %2',
      args0: [iconField('until', undefined, 'пока не', ICON_SMALL), { type: 'input_value', name: 'COND', check: 'Boolean' }],
      message1: '%1',
      args1: [{ type: 'input_statement', name: 'DO', check: 'arena_step' }],
      tooltip: 'Делает то, что внутри, снова и снова, пока датчик не скажет «да»: «пока не впереди стена — ехать вперёд»',
      ...common,
    },
  ]
}

/** Определить блоки — ровно один раз на страницу: реестр Blockly общий. */
function defineBlocks(): void {
  if (blocksDefined) return
  blocksDefined = true
  const defs: object[] = [bareHatDef('start'), whenHatDef(), bareHatDef('always'), carryingDef()]
  for (const b of BLOCK_LIST) if (b.kind === 'action') defs.push(actionDef(b))
  defs.push(...controlDefs())
  Blockly.defineBlocksWithJsonArray(defs)
  defineSee()
}

let cachedTheme: Blockly.Theme | null = null

function arenaTheme(dark: boolean): Blockly.Theme {
  if (cachedTheme) return cachedTheme
  cachedTheme = Blockly.Theme.defineTheme(dark ? 'cj-arena-dark' : 'cj-arena-light', {
    name: dark ? 'cj-arena-dark' : 'cj-arena-light',
    base: Blockly.Themes.Classic,
    // Blockly рисует холст прямо в SVG и переменных CSS не понимает, поэтому
    // здесь те же цвета, что у токенов «Вершины» в src/ui/theme.css, руками:
    // холст — --panel-2, палитра — --panel, ползунки — --line-strong. Метка
    // вставки — зелёный действия (--act): «сюда встанет».
    componentStyles: {
      workspaceBackgroundColour: dark ? '#1e3157' : '#f3f8fd',
      toolboxBackgroundColour: dark ? '#17284a' : '#ffffff',
      flyoutBackgroundColour: dark ? '#17284a' : '#ffffff',
      flyoutOpacity: 1,
      scrollbarColour: dark ? '#3b5787' : '#b9cadb',
      insertionMarkerColour: '#1fa457',
      insertionMarkerOpacity: 0.6,
    },
  })
  return cachedTheme
}

// ─── чтение холста ───────────────────────────────────────────────────────────

/** Датчик из гнезда: «[где] [что]» или «везу кубик». `null` — гнездо пустое или там что-то чужое. */
function condOf(block: Blockly.Block | null): Cond | null {
  if (!block) return null
  if (block.type === T.carrying) return { id: 'carrying' }
  if (block.type !== T.see) return null
  const what: unknown = block.getFieldValue('WHAT')
  if (typeof what !== 'string' || !isThing(what)) return null
  const raw: unknown = block.getFieldValue('SIDE')
  const side = sidesOf(what).find((s) => s === raw) ?? 'ahead'
  return { id: what, arg: side }
}

/** Условие шапки: у «при старте» и «всегда» своё, у «когда» — из гнезда. */
function hatCond(hat: Blockly.Block): Cond | null {
  if (hat.type === T.start) return { id: 'start' }
  if (hat.type === T.always) return { id: 'always' }
  return condOf(hat.getInputTargetBlock('COND'))
}

/** Вариант команды из списка; вариант по умолчанию («быстро») в мозг не пишется. */
function argOf(block: Blockly.Block, id: ActionId): Arg | undefined {
  const reg = BLOCKS[id]
  if (!reg.args || reg.args.length === 0) return undefined
  const raw: unknown = block.getFieldValue('ARG')
  const arg = reg.args.find((a) => a === raw) ?? reg.args[0]
  return arg === reg.defaultArg ? undefined : arg
}

function plainOf(block: Blockly.Block): PlainAction | null {
  const id = ACTION_ID.get(block.type)
  if (!id) return null
  const arg = argOf(block, id)
  return arg ? { id, arg } : { id }
}

const isHat = (b: Blockly.Block): boolean => HAT_TYPES.includes(b.type)

/** Шапки холста сверху вниз, при равной высоте — слева направо. */
function hatsOf(workspace: Blockly.Workspace): Blockly.Block[] {
  return workspace
    .getTopBlocks(false)
    .filter(isHat)
    .map((b) => ({ b, at: b.getRelativeToSurfaceXY() }))
    .sort((p, q) => (p.at.y - q.at.y) || (p.at.x - q.at.x))
    .map((p) => p.b)
}

/** Цепочка блоков под шапкой или внутри тела, по стыкам вниз. */
function chain(first: Blockly.Block | null): Blockly.Block[] {
  const out: Blockly.Block[] = []
  for (let b = first; b; b = b.getNextBlock()) out.push(b)
  return out
}

const stepsUnder = (hat: Blockly.Block): Blockly.Block[] => chain(hat.getNextBlock())
const body = (block: Blockly.Block, name: string): Blockly.Block[] => chain(block.getInputTargetBlock(name))

/**
 * Шаги из цепочки блоков. Управление читается рекурсивно; недоделанное
 * («если» без датчика, пустое тело) — в `problems`, и шаг пропускается.
 */
function stepsOf(blocks: readonly Blockly.Block[], n: number, problems: string[]): Action[] {
  const out: Action[] = []
  for (const b of blocks) {
    const plain = plainOf(b)
    if (plain) {
      out.push(plain)
      continue
    }
    const control = CONTROL_ID.get(b.type)
    if (!control) continue
    if (control === 'repeat') {
      const raw = Number(b.getFieldValue('TIMES'))
      const times = Number.isFinite(raw) ? Math.min(MAX_REPEAT, Math.max(1, Math.round(raw))) : 1
      const inner = stepsOf(body(b, 'DO'), n, problems)
      if (inner.length === 0) {
        problems.push(`Правило ${n}: в «повторить» пусто`)
        continue
      }
      out.push({ repeat: times, do: inner })
      continue
    }
    const cond = condOf(b.getInputTargetBlock('COND'))
    if (!cond) {
      problems.push(`Правило ${n}: в «${control === 'until' ? 'пока не' : 'если'}» нет датчика`)
      continue
    }
    if (control === 'until') {
      const inner = stepsOf(body(b, 'DO'), n, problems)
      if (inner.length === 0) {
        problems.push(`Правило ${n}: в «пока не» пусто`)
        continue
      }
      out.push({ until: cond, do: inner })
      continue
    }
    const then = stepsOf(body(b, 'THEN'), n, problems)
    if (then.length === 0) {
      problems.push(`Правило ${n}: в «если» пусто`)
      continue
    }
    if (control === 'if-else') {
      const els = stepsOf(body(b, 'ELSE'), n, problems)
      if (els.length === 0) {
        problems.push(`Правило ${n}: в «иначе» пусто`)
        continue
      }
      out.push({ if: cond, then, else: els })
    } else out.push({ if: cond, then })
  }
  return out
}

/**
 * Мозг по холсту. Чистая функция: её же зовёт разбор и проверка. Правила —
 * шапки сверху вниз; всё, что не под шапкой, в мозг не идёт.
 */
export function workspaceToBrain(workspace: Blockly.Workspace): { brain: Brain; problems: string[] } {
  const problems: string[] = []
  const hats = hatsOf(workspace)
  if (workspace.getTopBlocks(false).some((b) => !isHat(b))) problems.push('Есть блоки без шапки — они не работают')

  const rules: Rule[] = []
  hats.forEach((hat, i) => {
    const n = i + 1
    const when = hatCond(hat)
    if (!when) {
      problems.push(`Правило ${n}: в шапке «когда» нет датчика`)
      return
    }
    const actions = stepsOf(stepsUnder(hat), n, problems)
    if (actions.length === 0) {
      problems.push(`Правило ${n}: под шапкой нет ни одного действия`)
      return
    }
    rules.push({ when, do: actions })
  })
  return { brain: { v: 3, rules }, problems }
}

// ─── холст по мозгу ──────────────────────────────────────────────────────────

type State = Blockly.serialization.blocks.State

function condState(c: Cond): State {
  if (c.id === 'carrying') return { type: T.carrying }
  return { type: T.see, fields: { WHAT: c.id, SIDE: c.arg ?? 'ahead' } }
}

function plainState(a: PlainAction): State {
  const reg = BLOCKS[a.id]
  const state: State = { type: actionType(a.id) }
  if (reg.args && reg.args.length > 0) state.fields = { ARG: a.arg ?? reg.defaultArg ?? reg.args[0] }
  return state
}

/** Цепочка состояний из списка шагов: каждый следующий — в `next` предыдущего. */
function chainState(list: readonly Action[]): State | undefined {
  let head: State | undefined
  let tail: State | undefined
  for (const a of list) {
    const state = stepState(a)
    if (!head) head = state
    else if (tail) tail.next = { block: state }
    tail = state
  }
  return head
}

function stepState(a: Action): State {
  if ('id' in a) return plainState(a)
  if ('if' in a) {
    const state: State = {
      type: controlType(a.else ? 'if-else' : 'if'),
      inputs: { COND: { block: condState(a.if) } },
    }
    const then = chainState(a.then)
    if (then) state.inputs!['THEN'] = { block: then }
    if (a.else) {
      const els = chainState(a.else)
      if (els) state.inputs!['ELSE'] = { block: els }
    }
    return state
  }
  if ('repeat' in a) {
    const state: State = { type: controlType('repeat'), fields: { TIMES: a.repeat } }
    const inner = chainState(a.do)
    if (inner) state.inputs = { DO: { block: inner } }
    return state
  }
  const state: State = { type: controlType('until'), inputs: { COND: { block: condState(a.until) } } }
  const inner = chainState(a.do)
  if (inner) state.inputs!['DO'] = { block: inner }
  return state
}

function hatState(when: Cond): State {
  if (when.id === 'start') return { type: T.start }
  if (when.id === 'always') return { type: T.always }
  return { type: T.when, inputs: { COND: { block: condState(when) } } }
}

function ruleState(rule: Rule, x: number, y: number): State {
  const hat = hatState(rule.when)
  hat.x = x
  hat.y = y
  const first = chainState(rule.do)
  if (first) hat.next = { block: first }
  return hat
}

/** Сколько строк займёт список шагов на холсте: управление — шапка плюс тело. */
function rows(list: readonly Action[]): number {
  let n = 0
  for (const a of list) {
    if ('id' in a) n += 1
    else if ('if' in a) n += 1 + rows(a.then) + (a.else ? 1 + rows(a.else) : 0)
    else n += 1 + rows(a.do)
  }
  return n
}

/** Мозг → холст: шапки столбиком, каждая со своими шагами. */
function brainState(brain: Brain): { blocks: { languageVersion: number; blocks: State[] } } {
  const blocks: State[] = []
  let y = LAYOUT.y
  for (const rule of brain.rules) {
    blocks.push(ruleState(rule, LAYOUT.x, y))
    y += LAYOUT.hat + LAYOUT.action * rows(rule.do) + LAYOUT.gap
  }
  return { blocks: { languageVersion: 0, blocks } }
}

// ─── палитра ─────────────────────────────────────────────────────────────────

function allowed(ids: readonly BlockId[]): Block[] {
  const set = new Set<BlockId>(ids)
  return BLOCK_LIST.filter((b) => set.has(b.id))
}

export function createBlocklyBrainEditor(host: HTMLElement, opts: BrainEditorOptions): BrainEditor {
  defineBlocks()

  let blocks = allowed(opts.blocks)
  things = thingsOf(opts.blocks)
  let maxRules = opts.maxRules
  let lit: number | null = null
  let used: number[] | null = null
  let loading = false
  let overWarned = false

  host.classList.add('brain-blockly')
  const canvas = document.createElement('div')
  canvas.className = 'brain-blockly-canvas'
  host.replaceChildren(canvas)

  Blockly.setLocale(Ru as unknown as Record<string, string>)

  const has = (id: BlockId): boolean => blocks.some((b) => b.id === id)
  const actions = (): Block[] => blocks.filter((b) => b.kind === 'action')
  const controls = (): Block[] => blocks.filter(isControl)

  /** Первый датчик недели — тот, что лежит в гнёздах палитры: «впереди стена», а без стены — что есть. */
  function sampleCond(): Cond | null {
    const thing = things[0]
    if (thing) return { id: thing, arg: 'ahead' }
    return has('carrying') ? { id: 'carrying' } : null
  }

  function strip(state: State): Blockly.utils.toolbox.BlockInfo {
    const item = state as Blockly.utils.toolbox.BlockInfo & { x?: number; y?: number }
    delete item.x
    delete item.y
    return { ...item, kind: 'block' }
  }

  /** Первым в палитре лежит готовый скрипт «всегда — ехать вперёд». */
  function starterItem(): Blockly.utils.toolbox.BlockInfo | null {
    if (!has('always') || !has('forward')) return null
    return strip(ruleState({ when: { id: 'always' }, do: [{ id: 'forward' }] }, 0, 0))
  }

  /** Шапка «когда» в палитре — сразу с датчиком в гнезде: пустое гнездо ребёнку ни о чём не говорит. */
  function whenItem(): Blockly.utils.toolbox.BlockInfo | null {
    const cond = sampleCond()
    if (!cond) return null
    return strip(hatState(cond))
  }

  /** Управление в палитре — тоже с датчиком в гнезде. */
  function controlItem(b: Block): Blockly.utils.toolbox.BlockInfo {
    const sample = sampleCond()
    const item: Blockly.utils.toolbox.BlockInfo = { kind: 'block', type: controlType(b.id as ControlId) }
    if (b.id !== 'repeat' && sample) item.inputs = { COND: { block: condState(sample) } }
    if (b.id === 'repeat') item.fields = { TIMES: 3 }
    return item
  }

  function toolbox(): Blockly.utils.toolbox.ToolboxInfo {
    const contents: Blockly.utils.toolbox.FlyoutItemInfo[] = []
    const starter = starterItem()
    if (starter) contents.push(starter, { kind: 'sep', gap: '20' })
    const hats: Blockly.utils.toolbox.FlyoutItemInfo[] = []
    if (has('start')) hats.push({ kind: 'block', type: T.start })
    const when = whenItem()
    if (when) hats.push(when)
    if (has('always')) hats.push({ kind: 'block', type: T.always })
    if (hats.length > 0) contents.push({ kind: 'label', text: 'Когда…' }, ...hats)
    const sensors: Blockly.utils.toolbox.FlyoutItemInfo[] = []
    if (things.length > 0) sensors.push({ kind: 'block', type: T.see, fields: { WHAT: things[0], SIDE: 'ahead' } })
    if (has('carrying')) sensors.push({ kind: 'block', type: T.carrying })
    if (sensors.length > 0) contents.push({ kind: 'sep', gap: '20' }, { kind: 'label', text: 'Датчики' }, ...sensors)
    const acts = actions()
    if (acts.length > 0) {
      contents.push({ kind: 'sep', gap: '20' }, { kind: 'label', text: 'Команды' })
      for (const b of acts) contents.push({ kind: 'block', type: actionType(b.id as ActionId) })
    }
    const ctl = controls()
    if (ctl.length > 0) {
      contents.push({ kind: 'sep', gap: '20' }, { kind: 'label', text: 'Управление' })
      for (const b of ctl) contents.push(controlItem(b))
    }
    return { kind: 'flyoutToolbox', contents }
  }

  const dark = isDark()
  const narrow = matchMedia('(max-width: 860px)').matches || host.getBoundingClientRect().width < 480
  const workspace = Blockly.inject(canvas, {
    toolbox: toolbox(),
    theme: arenaTheme(dark),
    renderer: 'zelos',
    horizontalLayout: narrow,
    toolboxPosition: 'start',
    // Сетка — цвет линий темы (--line), чтобы холст читался частью карточки.
    grid: { spacing: 26, length: 3, colour: dark ? '#2c4570' : '#d6e2ee', snap: true },
    zoom: { controls: !narrow, wheel: true, startScale: narrow ? 0.7 : 0.8, minScale: 0.4, maxScale: 2 },
    trashcan: false,
    move: { drag: true, scrollbars: true, wheel: true },
  })

  // ─── правила на холсте ─────────────────────────────────────────────────────

  const hats = (): Blockly.BlockSvg[] => hatsOf(workspace) as Blockly.BlockSvg[]

  const brain = (): Brain => {
    const { brain: parsed } = workspaceToBrain(workspace)
    // Лишние правила видны, но в мозг не идут: место кончилось.
    return { v: 3, rules: parsed.rules.slice(0, maxRules) }
  }

  /** Все блоки правила: шапка с датчиком и всё под ней, включая тела управления. */
  function partsOf(hat: Blockly.BlockSvg): Blockly.BlockSvg[] {
    const out: Blockly.BlockSvg[] = [hat]
    const cond = hat.getInputTargetBlock('COND') as Blockly.BlockSvg | null
    if (cond) out.push(cond)
    for (const b of stepsUnder(hat)) out.push(...b.getDescendants(false) as Blockly.BlockSvg[])
    return out
  }

  /** Правило «настоящее» — с датчиком и хотя бы одним шагом: только такие нумеруются и идут в мозг. */
  const isReal = (hat: Blockly.Block): boolean => hatCond(hat) !== null && stepsUnder(hat).length > 0

  function paint(): void {
    let n = 0
    hats().forEach((hat) => {
      const real = isReal(hat)
      const i = real ? n++ : -1
      const on = real && lit === i
      const never = real && used !== null && !used.includes(i)
      for (const b of partsOf(hat)) {
        const root = b.getSvgRoot()
        root.classList.toggle('arena-rule-on', on)
        root.classList.toggle('arena-rule-never', never)
      }
    })
  }

  /** Столбики шагов, где их больше `MAX_ACTIONS`, и вложенность глубже `MAX_DEPTH`. */
  function overflow(list: readonly Blockly.Block[], depth: number, mark: (b: Blockly.Block, text: string | null) => void): string | null {
    let over: string | null = null
    list.forEach((b, j) => {
      let text: string | null = null
      if (j >= MAX_ACTIONS) text = LIMIT_ACTIONS
      else if (depth > MAX_DEPTH) text = LIMIT_DEPTH
      mark(b, text)
      if (text) over ??= text
      if (CONTROL_ID.has(b.type)) {
        for (const name of ['THEN', 'ELSE', 'DO']) {
          const o = overflow(body(b, name), depth + 1, mark)
          if (o) over ??= o
        }
      }
    })
    return over
  }

  /** Номера и переполнение. Правила и шаги сверх лимита краснеют и сами говорят, чего не хватает. */
  function enforceLimit(warn: boolean): void {
    let over: string | null = null
    let n = 0
    Blockly.Events.disable()
    try {
      hats().forEach((hat) => {
        const steps = stepsUnder(hat) as Blockly.BlockSvg[]
        const real = isReal(hat)
        const i = real ? n++ : -1
        const extra = real && i >= maxRules
        hat.setColour(extra ? COLOR_OVER : COLOR_FLOW)
        hat.setWarningText(
          extra ? LIMIT_RULES : hatCond(hat) === null ? 'Положи в гнездо датчик' : !real ? 'Положи сюда действие' : null,
        )
        hat.setFieldValue(real ? String(i + 1) : '', 'NO')
        if (extra) over ??= LIMIT_RULES
        const o = overflow(steps, 1, (b, text) => {
          const own = CONTROL_ID.has(b.type) ? COLOR_CONTROL : COLOR_ACTION
          ;(b as Blockly.BlockSvg).setColour(text ? COLOR_OVER : own)
          ;(b as Blockly.BlockSvg).setWarningText(text)
        })
        if (o) over ??= o
      })
    } finally {
      Blockly.Events.enable()
    }
    if (!over) {
      overWarned = false
      return
    }
    if (warn && !overWarned) {
      overWarned = true
      toast(over)
      speak(over)
    }
  }

  /** Картинка датчика и команды меняется вместе с выбором в списке: «слева стена», «повернуть кругом», черепашка. */
  function syncArgIcons(): void {
    for (const b of workspace.getAllBlocks(false)) {
      let src: string | null = null
      if (b.type === T.see) {
        const c = condOf(b)
        if (c) src = iconSrc(c.id, c.arg)
      } else {
        const id = ACTION_ID.get(b.type)
        if (id && BLOCKS[id].args?.length) src = iconSrc(id, argOf(b, id) ?? BLOCKS[id].defaultArg)
      }
      if (!src) continue
      const field = b.getField('IMG')
      if (!field || field.getValue() === src) continue
      Blockly.Events.disable()
      try {
        field.setValue(src)
      } finally {
        Blockly.Events.enable()
      }
    }
  }

  /** Блок приехал из палитры — говорим, что это. */
  function announce(event: Blockly.Events.Abstract): void {
    const id = (event as Blockly.Events.BlockCreate).blockId
    if (!id) return
    const block = workspace.getBlockById(id)
    if (!block) return
    if (isHat(block)) {
      const when = hatCond(block)
      const acts = stepsOf(stepsUnder(block), 0, [])
      if (when && acts.length > 0) speak(`Новое правило: ${ruleText({ when, do: acts })}`)
      else if (when) speak(`${when.id === 'start' || when.id === 'always' ? blockSpeech(when.id) : `Когда ${blockSpeech(when.id, when.arg)}`}. Положи под шапку действие`)
      else speak('Когда. Положи в гнездо датчик, а под шапку — действие')
      return
    }
    const control = CONTROL_ID.get(block.type)
    if (control) {
      speak(BLOCKS[control].ui.speech + (control === 'repeat' ? '. Положи внутрь, что повторять' : '. Положи внутрь, что делать'))
      return
    }
    const cond = condOf(block)
    if (cond) {
      speak(`Датчик: ${blockSpeech(cond.id, cond.arg)}`)
      return
    }
    const aid = ACTION_ID.get(block.type)
    if (aid) speak(blockSpeech(aid, argOf(block, aid)))
  }

  function onWorkspaceChange(event: Blockly.Events.Abstract): void {
    if (loading || event.isUiEvent) return
    if (event.type === Blockly.Events.FINISHED_LOADING) return
    if (event.type === Blockly.Events.BLOCK_CREATE) announce(event)
    if (event.type === Blockly.Events.BLOCK_CHANGE) syncArgIcons()
    used = null
    enforceLimit(true)
    paint()
    opts.onChange(brain())
  }
  workspace.addChangeListener(onWorkspaceChange)

  const ro = new ResizeObserver(() => Blockly.svgResize(workspace))
  ro.observe(canvas)
  Blockly.svgResize(workspace)

  function load(b: Brain): void {
    loading = true
    Blockly.Events.disable()
    try {
      workspace.clear()
      Blockly.serialization.workspaces.load(brainState(b), workspace)
    } finally {
      Blockly.Events.enable()
      loading = false
    }
    syncArgIcons()
    enforceLimit(false)
    paint()
    workspace.scrollCenter()
    workspace.scroll(0, 0)
  }

  // ─── где что лежит ─────────────────────────────────────────────────────────

  /**
   * Блок палитры прокручиваем в видимое, если он за краем: кольцо вокруг
   * того, чего не видно, показывает в пустоту. Палитра — тоже холст Blockly,
   * и двигается она так же, как большой; если не вышло — остаётся как есть.
   */
  function reveal(fw: Blockly.WorkspaceSvg, block: Blockly.BlockSvg): void {
    try {
      const box = fw.getParentSvg().getBoundingClientRect()
      const r = block.getSvgRoot().getBoundingClientRect()
      if (r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right) return
      const at = block.getRelativeToSurfaceXY()
      if (narrow) fw.scroll(-at.x * fw.scale + 16, fw.scrollY)
      else fw.scroll(fw.scrollX, -at.y * fw.scale + 16)
    } catch {
      /* палитра без прокрутки */
    }
  }

  /** Тип блока палитры по имени: датчик — шестиугольник, шапки — свои, команда и управление — по реестру. */
  function paletteType(want: BlockId | 'when'): string {
    if (want === 'when') return T.when
    if (want === 'start') return T.start
    if (want === 'always') return T.always
    if (want === 'carrying') return T.carrying
    if (isThing(want)) return T.see
    const b = BLOCKS[want]
    if (isControl(b)) return controlType(b.id)
    return actionType(want as ActionId)
  }

  function locate(spot: EditorSpot): Element | null {
    if (spot.kind === 'canvas') return canvas
    if (spot.kind === 'hat') {
      const hat = hats().find((b) => {
        const cond = hatCond(b)
        return cond?.id === spot.when && (spot.arg === undefined || cond.arg === spot.arg)
      })
      return hat?.getSvgRoot() ?? null
    }
    if (spot.kind === 'rule') {
      // Номер правила — как у мозга: пустые шапки не считаются.
      let n = 0
      for (const hat of hats()) {
        if (stepsUnder(hat).length === 0) continue
        if (n++ === spot.index) return hat.getSvgRoot()
      }
      return null
    }
    const flyout = workspace.getFlyout()
    if (!flyout) return null
    const fw = flyout.getWorkspace()
    const tops = fw.getTopBlocks(true)
    const want = spot.block
    // Готовый скрипт — единственная шапка палитры, под которой уже что-то стоит.
    let block: Blockly.BlockSvg | undefined
    if (want === 'starter') block = tops.find((b) => isHat(b) && b.getNextBlock() !== null)
    else {
      const type = paletteType(want)
      block = tops.find((b) => b.type === type && (!isHat(b) || b.getNextBlock() === null))
    }
    if (!block) return null
    reveal(fw, block)
    return block.getSvgRoot()
  }

  function hatInfos(): HatInfo[] {
    return hats().map((hat) => ({ when: hatCond(hat), steps: stepsUnder(hat).length }))
  }

  return {
    getBrain: brain,
    problems: () => workspaceToBrain(workspace).problems,
    setBrain(b) {
      lit = null
      used = null
      overWarned = false
      load(b)
    },
    highlight(rule) {
      if (rule === lit) return
      lit = rule
      paint()
    },
    markUsed(u) {
      used = u ? [...u] : null
      paint()
    },
    hats: hatInfos,
    locate,
    setBlocks(ids, max) {
      blocks = allowed(ids)
      things = thingsOf(ids)
      maxRules = max
      workspace.updateToolbox(toolbox())
      // Правила на блоках, которых в задании больше нет, убираем: держать на
      // холсте блок, которого нет в палитре, — обещание, которого не сдержать.
      const set = new Set<BlockId>(blocks.map((b) => b.id))
      const current = workspaceToBrain(workspace).brain
      const kept = current.rules.filter((r) => usedIds(r).every((id) => set.has(id)))
      if (kept.length !== current.rules.length) {
        lit = null
        used = null
        load({ v: 3, rules: kept })
      } else {
        enforceLimit(false)
        paint()
      }
    },
    destroy() {
      ro.disconnect()
      workspace.removeChangeListener(onWorkspaceChange)
      workspace.dispose()
      host.replaceChildren()
      host.classList.remove('brain-blockly')
    },
  }
}

/** Все блоки правила, включая датчики и управление внутри. */
function usedIds(rule: Rule): BlockId[] {
  const out: BlockId[] = [rule.when.id]
  const walk = (list: readonly Action[]): void => {
    for (const a of list) {
      if ('id' in a) out.push(a.id)
      else if ('if' in a) {
        out.push(a.else ? 'if-else' : 'if', a.if.id)
        walk(a.then)
        walk(a.else ?? [])
      } else if ('repeat' in a) {
        out.push('repeat')
        walk(a.do)
      } else {
        out.push('until', a.until.id)
        walk(a.do)
      }
    }
  }
  walk(rule.do)
  return out
}

