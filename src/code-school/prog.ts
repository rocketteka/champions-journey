/**
 * Программа как дерево — без Blockly и без DOM.
 *
 * Школа кода живёт в двух местах: на странице (Blockly, three.js) и в тесте
 * (`node --test`). Сценарии занятий (`lessons.ts`) и симулятор (`sim.ts`)
 * должны читаться в обоих, поэтому программу они видят не холстом, а простым
 * деревом: тип блока, его поля и то, что лежит внутри. Холст в это дерево
 * переводит `readProgram`, обратно на холст — `toWorkspace` (тот же JSON,
 * что грузит `Blockly.serialization`, см. `lesson/programs.ts`).
 *
 * Имена типов и полей — те же, что у блоков урока (`editor/blocks.ts`):
 * ребёнок в школе кода собирает ровно те кубики, которые потом увидит в уроке.
 */

export interface ProgBlock {
  readonly type: string
  readonly fields: Readonly<Record<string, string | number>>
  readonly body: readonly ProgBlock[]
  /** Id блока на холсте — для подсветки. У программ из сценария его нет. */
  readonly id?: string
}

/** Столбик под «запустить». Пустой — под «запустить» ничего не прицеплено. */
export type Prog = readonly ProgBlock[]

export const block = (type: string, fields: Record<string, string | number> = {}, body: Prog = []): ProgBlock =>
  ({ type, fields, body })

// ─── короткие имена, чтобы программы в сценариях читались как программы ─────

export const NOTE = { do: '262', re: '294', mi: '330', fa: '349', sol: '392', la: '440', si: '494' } as const

export const speed = (n: number): ProgBlock => block('robolab_motor_speed', { SPEED: n })
export const forward: ProgBlock = block('robolab_motor_direction', { DIRECTION: 'FORWARD' })
export const backward: ProgBlock = block('robolab_motor_direction', { DIRECTION: 'BACKWARD' })
export const on: ProgBlock = block('robolab_motor_on', { STATE: 'ON' })
export const off: ProgBlock = block('robolab_motor_on', { STATE: 'OFF' })
export const runFor = (dir: 'FORWARD' | 'BACKWARD', seconds: number): ProgBlock =>
  block('robolab_motor_for', { DIRECTION: dir, SECONDS: seconds })
export const wait = (seconds: number): ProgBlock => block('robolab_wait', { SECONDS: seconds })
export const repeat = (times: number, body: Prog): ProgBlock => block('robolab_repeat', { TIMES: times }, body)
export const forever = (body: Prog): ProgBlock => block('robolab_forever', {}, body)
export const ifNear = (body: Prog): ProgBlock => block('robolab_if_distance', { DISTANCE: 'NEAR' }, body)
export const ifFar = (body: Prog): ProgBlock => block('robolab_if_distance', { DISTANCE: 'FAR' }, body)
export const waitNear: ProgBlock = block('robolab_wait_distance', { DISTANCE: 'NEAR' })
export const waitFar: ProgBlock = block('robolab_wait_distance', { DISTANCE: 'FAR' })
export const ifTilt = (tilt: string, body: Prog): ProgBlock => block('robolab_if_tilt', { TILT: tilt }, body)
export const waitTilt = (tilt: string): ProgBlock => block('robolab_wait_tilt', { TILT: tilt })
export const sound = (note: string, seconds: number): ProgBlock => block('robolab_sound', { NOTE: note, SECONDS: seconds })
export const screen = (what: string): ProgBlock => block('robolab_screen', { WHAT: what })

// ─── что есть в программе ────────────────────────────────────────────────────

/** Чего ищем: тип и, если сказано, значения полей. */
export interface Want {
  readonly type: string
  readonly fields?: Readonly<Record<string, string | number>>
}

export function fits(b: ProgBlock, want: Want): boolean {
  if (b.type !== want.type) return false
  for (const [name, value] of Object.entries(want.fields ?? {})) {
    if (String(b.fields[name]) !== String(value)) return false
  }
  return true
}

/** Все блоки в глубину, сверху вниз. */
export function flat(prog: Prog): ProgBlock[] {
  const out: ProgBlock[] = []
  const walk = (nodes: Prog): void => {
    for (const b of nodes) {
      out.push(b)
      walk(b.body)
    }
  }
  walk(prog)
  return out
}

export const find = (prog: Prog, want: Want): ProgBlock | undefined => flat(prog).find((b) => fits(b, want))
export const has = (prog: Prog, want: Want): boolean => find(prog, want) !== undefined
export const count = (prog: Prog, want: Want): number => flat(prog).filter((b) => fits(b, want)).length

/** Числовое поле первого подходящего блока; нет блока — `null`. */
export function numberOf(prog: Prog, want: Want, field: string): number | null {
  const b = find(prog, want)
  if (!b) return null
  const n = Number(b.fields[field])
  return Number.isFinite(n) ? n : null
}

/** Внутри какого-то блока `container` лежит (на любой глубине) блок `want`. */
export function within(prog: Prog, container: Want, want: Want): boolean {
  return flat(prog).some((c) => fits(c, container) && has(c.body, want))
}

/** В одном столбике: сначала `first`, ниже него (не обязательно сразу) — `second`. */
export function after(prog: Prog, first: Want, second: Want): boolean {
  const rows = (nodes: Prog): boolean => {
    const i = nodes.findIndex((b) => fits(b, first))
    if (i >= 0 && nodes.slice(i + 1).some((b) => fits(b, second))) return true
    return nodes.some((b) => rows(b.body))
  }
  return rows(prog)
}

// ─── холст ↔ дерево ──────────────────────────────────────────────────────────

/** Какие поля читать у блока: порт мотора не читаем — в школе кода мотор один. */
const FIELDS: Readonly<Record<string, readonly string[]>> = {
  robolab_motor_on: ['STATE'],
  robolab_motor_speed: ['SPEED'],
  robolab_motor_direction: ['DIRECTION'],
  robolab_motor_for: ['DIRECTION', 'SECONDS'],
  robolab_wait: ['SECONDS'],
  robolab_repeat: ['TIMES'],
  robolab_forever: [],
  robolab_if_tilt: ['TILT'],
  robolab_wait_tilt: ['TILT'],
  robolab_if_distance: ['DISTANCE'],
  robolab_wait_distance: ['DISTANCE'],
  robolab_if_force: ['FORCE'],
  robolab_wait_force: ['FORCE'],
  robolab_if_color: ['COLOR'],
  robolab_sound: ['NOTE', 'SECONDS'],
  robolab_screen: ['WHAT'],
  robolab_led: ['COLOR'],
}

const NUMERIC = new Set(['SPEED', 'SECONDS', 'TIMES'])

/** Ровно то, что нужно от блока Blockly, — чтобы тип не тянул Blockly в node. */
export interface ReadableBlock {
  readonly id: string
  readonly type: string
  getFieldValue(name: string): string | number | null | undefined
  getNextBlock(): ReadableBlock | null
  getInputTargetBlock(name: string): ReadableBlock | null
}

export interface ReadableWorkspace {
  getBlocksByType(type: string, ordered: boolean): ReadableBlock[]
}

function readChain(start: ReadableBlock | null): ProgBlock[] {
  const out: ProgBlock[] = []
  for (let b = start; b; b = b.getNextBlock()) {
    const fields: Record<string, string | number> = {}
    for (const name of FIELDS[b.type] ?? []) {
      const raw = b.getFieldValue(name)
      if (raw === null || raw === undefined) continue
      fields[name] = NUMERIC.has(name) ? Number(raw) : String(raw)
    }
    out.push({ id: b.id, type: b.type, fields, body: readChain(b.getInputTargetBlock('BODY')) })
  }
  return out
}

/** Программа с холста: столбик под первым «запустить». Отдельно лежащие кубики не считаются. */
export function readProgram(ws: ReadableWorkspace): Prog {
  const start = ws.getBlocksByType('robolab_start', false)[0]
  return start ? readChain(start.getNextBlock()) : []
}

type Json = Record<string, unknown>

function toJson(nodes: Prog): Json | undefined {
  const [head, ...rest] = nodes
  if (!head) return undefined
  const b: Json = { type: head.type }
  if (Object.keys(head.fields).length > 0) b.fields = { ...head.fields }
  const body = toJson(head.body)
  if (body) b.inputs = { BODY: { block: body } }
  const next = toJson(rest)
  if (next) b.next = { block: next }
  return b
}

/** Мастерская Blockly: «запустить» и столбик под ним. */
export function toWorkspace(prog: Prog): Json {
  const next = toJson(prog)
  return {
    blocks: {
      languageVersion: 0,
      blocks: [{ type: 'robolab_start', x: 40, y: 40, ...(next ? { next: { block: next } } : {}) }],
    },
  }
}
