import type { Action, ActionId, Arg, Brain, Cond, CondId, Rule } from '../core/types.ts'
import { MAX_ACTIONS, MAX_REPEAT } from '../core/types.ts'
import { BLOCKS, ruleText } from '../blocks/index.ts'

/**
 * Вызовы Бипа → мозг. Одна реализация на обе стороны: браузер применяет
 * вызов на глазах у ребёнка (`src/assist/modules/arena.ts`), воркер — чтобы
 * прогнать правку до того, как её предложить (`verify.ts`). Разойдись они,
 * Бип проверял бы одно, а делал другое.
 *
 * Аргументы вызова — недоверенный ввод, но форму (enum, обязательные поля,
 * потолки) уже сверил словарь (`shared/assist/validate.js`). Здесь —
 * смысл: индекс в пределах мозга, шагов не больше `MAX_ACTIONS`, и лишний
 * вариант у блока без вариантов просто отбрасывается («впереди шипы» слева
 * — это не ошибка, это лишнее слово).
 */

export interface ToolCallLike {
  readonly tool: string
  readonly args: Record<string, unknown>
}

interface Part {
  readonly id?: unknown
  readonly arg?: unknown
}

function withArg<T extends { id: CondId | ActionId }>(base: T, id: CondId | ActionId, arg: unknown): T & { arg?: Arg } {
  const block = BLOCKS[id]
  return typeof arg === 'string' && block?.args?.length ? { ...base, arg: arg as Arg } : base
}

/** Условие из аргументов вызова: только `id` и вариант, если он у блока есть. */
export function condOf(v: unknown): Cond {
  const p = (v ?? {}) as Part
  const id = String(p.id) as CondId
  return withArg({ id }, id, p.arg)
}

/** Шаги из аргументов вызова: обычные действия и управление одного уровня. */
export function stepsOf(v: unknown): Action[] {
  if (!Array.isArray(v)) return []
  return v.map((s): Action => {
    const x = (s ?? {}) as Record<string, unknown>
    if ('if' in x) {
      const step: { if: Cond; then: Action[]; else?: Action[] } = { if: condOf(x.if), then: stepsOf(x.then) }
      if (Array.isArray(x.else)) step.else = stepsOf(x.else)
      return step
    }
    if ('repeat' in x) {
      const n = Math.max(1, Math.min(MAX_REPEAT, Math.round(Number(x.repeat)) || 1))
      return { repeat: n, do: stepsOf(x.do) }
    }
    if ('until' in x) return { until: condOf(x.until), do: stepsOf(x.do) }
    const id = String(x.id) as ActionId
    return withArg({ id }, id, x.arg)
  })
}

function steps(v: unknown): Action[] {
  const list = stepsOf(v)
  if (list.length === 0 || list.length > MAX_ACTIONS) throw new Error(`шагов должно быть от 1 до ${MAX_ACTIONS}`)
  return list
}

function inRange(rules: readonly Rule[], v: unknown): number {
  const i = Number(v)
  if (!Number.isInteger(i) || i < 0 || i >= rules.length) throw new Error(`правила ${String(v)} нет`)
  return i
}

/**
 * Один вызов → новый мозг и правило, на которое показать пальцем (`null`,
 * если показывать не на что — правило убрано). Бросает, если вызов не
 * про этот мозг. Состав блоков здесь не проверяется: это делает ядро
 * (`validateBrain`) на результате — теми же словами, что и редактор.
 */
export function applyCall(brain: Brain, call: ToolCallLike): { brain: Brain; at: number | null } {
  const a = call.args ?? {}
  const rules = [...brain.rules]
  switch (call.tool) {
    case 'add_rule': {
      const rule: Rule = { when: condOf(a.when), do: steps(a.do) }
      if (a.position === 'bottom') {
        rules.push(rule)
        return { brain: { v: 3, rules }, at: rules.length - 1 }
      }
      rules.unshift(rule)
      return { brain: { v: 3, rules }, at: 0 }
    }
    case 'move_rule': {
      const from = inRange(rules, a.rule)
      const to = inRange(rules, a.to)
      const [rule] = rules.splice(from, 1)
      rules.splice(to, 0, rule as Rule)
      return { brain: { v: 3, rules }, at: to }
    }
    case 'remove_rule': {
      rules.splice(inRange(rules, a.rule), 1)
      return { brain: { v: 3, rules }, at: null }
    }
    case 'set_action': {
      const i = inRange(rules, a.rule)
      rules[i] = { when: (rules[i] as Rule).when, do: steps(a.do) }
      return { brain: { v: 3, rules }, at: i }
    }
    case 'set_when': {
      const i = inRange(rules, a.rule)
      rules[i] = { when: condOf(a.when), do: (rules[i] as Rule).do }
      return { brain: { v: 3, rules }, at: i }
    }
    default:
      throw new Error(`неизвестное действие ${call.tool}`)
  }
}

/** Все вызовы по порядку. Бросает на первом негодном. */
export function applyCalls(brain: Brain, calls: readonly ToolCallLike[]): Brain {
  let b = brain
  for (const c of calls) b = applyCall(b, c).brain
  return b
}

/** Одна фраза для ребёнка о том, что сейчас произойдёт. Читается вслух. */
export function explainCall(brain: Brain, call: ToolCallLike): string {
  const a = call.args ?? {}
  const n = (i: unknown): number => Number(i) + 1
  switch (call.tool) {
    case 'add_rule': {
      const rule: Rule = { when: condOf(a.when), do: stepsOf(a.do) }
      return `Добавляю правило «${ruleText(rule)}»${a.position === 'bottom' ? ' в конец' : ' наверх'}`
    }
    case 'move_rule': {
      const from = Number(a.rule)
      const to = Number(a.to)
      if (to === 0) return `Поднимаю правило ${from + 1} наверх`
      if (to < from) return `Поднимаю правило ${from + 1} на место ${to + 1}`
      if (to >= brain.rules.length - 1) return `Опускаю правило ${from + 1} в конец`
      return `Опускаю правило ${from + 1} на место ${to + 1}`
    }
    case 'remove_rule':
      return `Убираю правило ${n(a.rule)}`
    case 'set_action': {
      const cur = brain.rules[Number(a.rule)]
      const when: Cond = cur?.when ?? { id: 'always' }
      return `Меняю правило ${n(a.rule)}: теперь «${ruleText({ when, do: stepsOf(a.do) })}»`
    }
    case 'set_when': {
      const cur = brain.rules[Number(a.rule)]
      const rule: Rule = { when: condOf(a.when), do: cur?.do ?? [{ id: 'forward' }] }
      return `Меняю правило ${n(a.rule)}: теперь «${ruleText(rule)}»`
    }
    default:
      return 'Меняю правило'
  }
}

/** Правило из таблицы подсказок → аргументы `add_rule`: локальный Бип предлагает его так же, как модель. */
export function addRuleCall(rule: Rule, position: 'top' | 'bottom' = 'top'): ToolCallLike {
  return { tool: 'add_rule', args: { when: { ...rule.when }, do: rule.do.map(plainArgs), position } }
}

function plainArgs(a: Action): unknown {
  if ('id' in a) return a.arg ? { id: a.id, arg: a.arg } : { id: a.id }
  if ('if' in a) {
    const out: Record<string, unknown> = { if: { ...a.if }, then: a.then.map(plainArgs) }
    if (a.else) out.else = a.else.map(plainArgs)
    return out
  }
  if ('repeat' in a) return { repeat: a.repeat, do: a.do.map(plainArgs) }
  return { until: { ...a.until }, do: a.do.map(plainArgs) }
}
