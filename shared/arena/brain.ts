import type { Action, ActionId, Arg, BlockId, Brain, Challenge, Cond, CondId, MapData, PlainAction, Rule } from './core/types.ts'
import { MAX_ACTIONS, MAX_DEPTH, MAX_REPEAT, isIf, isPlain, isRepeat } from './core/types.ts'
import { BLOCKS, ruleText } from './blocks/index.ts'

/**
 * Мозг снаружи: проверка, упаковка в ссылку, чтение вслух.
 *
 * Мозг — данные, и это единственное, что ребёнок отправляет куда-либо.
 * Поэтому проверка здесь строже, чем в правилах базы (те смотрят только на
 * форму верхнего уровня): только известные блоки, только из набора задания,
 * не длиннее лимита, не больше `MAX_ACTIONS` шагов в списке, не глубже
 * `MAX_DEPTH`. Судья зовёт её первой и не судит то, что не прошло.
 *
 * Версия мозга — 3: словарь «где × что». Первая (одно действие в правиле)
 * и вторая (двадцать условий с именами, «обойти», «ехать к звезде»)
 * читаются `normalizeBrain` и переводятся на третий словарь: «стена
 * впереди» становится «впереди стена», «снизить скорость» — «ехать вперёд
 * медленно», «обойти» — восемью шагами. Чему перевода нет (поиск пути,
 * «ехать по линии», «вижу звезду», «тупик»), тот мозг не читается вовсе:
 * притворяться, что решатель стал шагом, было бы враньём.
 */

export const EMPTY_BRAIN: Brain = { v: 3, rules: [] }

const ARGS: readonly Arg[] = ['ahead', 'left', 'right', 'under', 'around', 'fast', 'slow']

function isArg(a: unknown): a is Arg {
  return typeof a === 'string' && (ARGS as readonly string[]).includes(a)
}

const NUMBERS = ['один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять', 'десять']

function ordinal(n: number): string {
  return NUMBERS[n - 1] ?? String(n)
}

/** Ошибки одной части правила: условие, проверка внутри скрипта или одно действие. */
function checkPart(
  part: unknown,
  kind: 'cond' | 'action',
  n: number,
  challenge: Challenge,
): string[] {
  const label = kind === 'cond' ? 'условие' : 'действие'
  if (typeof part !== 'object' || part === null) return [`Правило ${n}: нет части «${label}»`]
  const { id, arg } = part as { id?: unknown; arg?: unknown }
  if (typeof id !== 'string' || !(id in BLOCKS)) return [`Правило ${n}: неизвестный блок в части «${label}»`]
  const block = BLOCKS[id as BlockId]
  if (block.kind !== kind) return [`Правило ${n}: блок «${block.ui.text}» не ${label}`]
  if (!challenge.blocks.includes(block.id)) return [`Правило ${n}: блока «${block.ui.text}» в этом задании нет`]
  if (arg !== undefined) {
    if (!isArg(arg)) return [`Правило ${n}: у блока «${block.ui.text}» странный вариант`]
    if (!block.args || !block.args.includes(arg)) return [`Правило ${n}: у блока «${block.ui.text}» нет варианта «${arg}»`]
  } else if (block.args && block.args.length > 0 && !block.defaultArg) {
    return [`Правило ${n}: у блока «${block.ui.text}» надо выбрать вариант`]
  }
  return []
}

/** Пусто — мозг годится. Иначе список того, что не так, по-русски. */
export function validateBrain(brain: unknown, challenge: Challenge): string[] {
  if (typeof brain !== 'object' || brain === null) return ['Мозг не похож на мозг']
  const b = brain as { v?: unknown; rules?: unknown }
  if (b.v !== 3) return ['Мозг записан незнакомой версией']
  if (!Array.isArray(b.rules)) return ['В мозге нет списка правил']
  const errors: string[] = []
  if (b.rules.length > challenge.limits.maxRules) {
    errors.push(`Правил больше, чем можно: ${b.rules.length} из ${challenge.limits.maxRules}`)
  }
  let starts = 0
  b.rules.forEach((rule: unknown, i: number) => {
    const n = i + 1
    if (typeof rule !== 'object' || rule === null) {
      errors.push(`Правило ${n} пустое`)
      return
    }
    const r = rule as { when?: unknown; do?: unknown }
    errors.push(...checkPart(r.when, 'cond', n, challenge))
    if ((r.when as { id?: unknown } | null)?.id === 'start' && ++starts === 2) {
      errors.push('Шапка «при старте» может быть только одна: робот стартует один раз')
    }
    errors.push(...checkList(r.do, n, challenge, 1, 'правиле'))
  })
  return errors
}

/** Управление, которого требует шаг: «если» без «иначе» — один блок, с ним — другой. */
function controlOf(a: unknown): BlockId | null {
  if (typeof a !== 'object' || a === null) return null
  if ('if' in a) return 'else' in a && (a as { else?: unknown }).else !== undefined ? 'if-else' : 'if'
  if ('repeat' in a) return 'repeat'
  if ('until' in a) return 'until'
  return null
}

/** Ошибки списка шагов на глубине `depth`: длина, вложенность, каждый шаг. Первая ошибка списка — и хватит. */
function checkList(list: unknown, n: number, challenge: Challenge, depth: number, where: string): string[] {
  if (!Array.isArray(list) || list.length === 0) return [`Правило ${n}: в ${where} нет ни одного действия`]
  if (list.length > MAX_ACTIONS) return [`Правило ${n}: шагов больше, чем можно: ${list.length} из ${MAX_ACTIONS}`]
  if (depth > MAX_DEPTH) return [`Правило ${n}: слишком глубоко вложено — не больше ${MAX_DEPTH} уровней`]
  for (const a of list as unknown[]) {
    const control = controlOf(a)
    if (!control) {
      const e = checkPart(a, 'action', n, challenge)
      if (e.length > 0) return e
      continue
    }
    const block = BLOCKS[control]
    if (!challenge.blocks.includes(control)) return [`Правило ${n}: блока «${block.ui.text}» в этом задании нет`]
    const c = a as { if?: unknown; then?: unknown; else?: unknown; repeat?: unknown; until?: unknown; do?: unknown }
    if (control === 'if' || control === 'if-else') {
      const cond = c.if as { id?: unknown } | undefined
      if (cond?.id === 'always' || cond?.id === 'start') return [`Правило ${n}: «${cond.id === 'start' ? 'при старте' : 'всегда'}» — это шапка, внутри «если» она не нужна`]
      const e = checkPart(c.if, 'cond', n, challenge)
      if (e.length > 0) return e
      const t = checkList(c.then, n, challenge, depth + 1, '«то»')
      if (t.length > 0) return t
      if (control === 'if-else') {
        const el = checkList(c.else, n, challenge, depth + 1, '«иначе»')
        if (el.length > 0) return el
      }
      continue
    }
    if (control === 'repeat') {
      const times = c.repeat
      if (typeof times !== 'number' || !Number.isInteger(times) || times < 1 || times > MAX_REPEAT) {
        return [`Правило ${n}: «повторить» — от 1 до ${MAX_REPEAT} раз`]
      }
      const e = checkList(c.do, n, challenge, depth + 1, '«повторить»')
      if (e.length > 0) return e
      continue
    }
    const cond = c.until as { id?: unknown } | undefined
    if (cond?.id === 'always') return [`Правило ${n}: «пока не всегда» никогда не начнётся`]
    if (cond?.id === 'start') return [`Правило ${n}: «при старте» — это шапка, внутри «пока не» она не нужна`]
    const e = checkPart(c.until, 'cond', n, challenge)
    if (e.length > 0) return e
    const body = checkList(c.do, n, challenge, depth + 1, '«пока не»')
    if (body.length > 0) return body
  }
  return []
}

// ───────────────────────────────────────────────────────────── форма

function partOf(v: unknown, kind: 'cond' | 'action'): { id: string; arg?: Arg } | null {
  if (typeof v !== 'object' || v === null) return null
  const { id, arg } = v as { id?: unknown; arg?: unknown }
  if (typeof id !== 'string' || !(id in BLOCKS)) return null
  const block = BLOCKS[id as BlockId]
  if (block.kind !== kind) return null
  // Без варианта у блока с вариантами — по форме годится, а «надо выбрать» скажет `validateBrain`.
  if (arg === undefined) return { id }
  if (!isArg(arg) || !block.args || !block.args.includes(arg)) return null
  return { id, arg }
}

function condOf(p: { id: string; arg?: Arg }): Cond {
  return p.arg ? { id: p.id as CondId, arg: p.arg } : { id: p.id as CondId }
}

function actionOf(p: { id: string; arg?: Arg }): PlainAction {
  return p.arg ? { id: p.id as ActionId, arg: p.arg } : { id: p.id as ActionId }
}

/** Список шагов по форме, с вложенностью. `null` — не список шагов. */
function listOf(v: unknown, depth: number): Action[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_ACTIONS || depth > MAX_DEPTH) return null
  const out: Action[] = []
  for (const raw of v as unknown[]) {
    const control = controlOf(raw)
    if (!control) {
      const p = partOf(raw, 'action')
      if (!p) return null
      out.push(actionOf(p))
      continue
    }
    const c = raw as { if?: unknown; then?: unknown; else?: unknown; repeat?: unknown; until?: unknown; do?: unknown }
    if (control === 'if' || control === 'if-else') {
      const cond = partOf(c.if, 'cond')
      const then = listOf(c.then, depth + 1)
      if (!cond || !then) return null
      if (control === 'if-else') {
        const els = listOf(c.else, depth + 1)
        if (!els) return null
        out.push({ if: condOf(cond), then, else: els })
      } else {
        out.push({ if: condOf(cond), then })
      }
      continue
    }
    if (control === 'repeat') {
      const times = c.repeat
      const body = listOf(c.do, depth + 1)
      if (typeof times !== 'number' || !Number.isInteger(times) || times < 1 || times > MAX_REPEAT || !body) return null
      out.push({ repeat: times, do: body })
      continue
    }
    const cond = partOf(c.until, 'cond')
    const body = listOf(c.do, depth + 1)
    if (!cond || !body) return null
    out.push({ until: condOf(cond), do: body })
  }
  return out
}

// ───────────────────────────────────────────────────────────── старый словарь

type Raw = { id: string; arg?: string }

/** Условие второй версии → третьей. `null` — перевода нет (решатель или «тупик»). */
const OLD_COND: Readonly<Record<string, (arg?: string) => Raw | null>> = {
  'start': () => ({ id: 'start' }),
  'always': () => ({ id: 'always' }),
  'carrying': () => ({ id: 'carrying' }),
  'wall-ahead': () => ({ id: 'wall', arg: 'ahead' }),
  'free-ahead': () => ({ id: 'free', arg: 'ahead' }),
  'wall-side': (a) => ({ id: 'wall', arg: a === 'right' ? 'right' : 'left' }),
  'free-side': (a) => ({ id: 'free', arg: a === 'right' ? 'right' : 'left' }),
  'spike-ahead': () => ({ id: 'spike', arg: 'ahead' }),
  'star-ahead': () => ({ id: 'star', arg: 'ahead' }),
  'on-star': () => ({ id: 'star', arg: 'under' }),
  'on-line': () => ({ id: 'line', arg: 'under' }),
  'line-ahead': () => ({ id: 'line', arg: 'ahead' }),
  'line-side': (a) => ({ id: 'line', arg: a === 'right' ? 'right' : 'left' }),
  'on-park': () => ({ id: 'park', arg: 'under' }),
  'cube-ahead': () => ({ id: 'cube', arg: 'ahead' }),
  'on-cube': () => ({ id: 'cube', arg: 'under' }),
  'on-blue': () => ({ id: 'blue', arg: 'under' }),
}

/** Объезд столбика с возвратом на свою полосу — то, чем был блок «обойти». */
const AROUND: Readonly<Record<'left' | 'right', readonly Raw[]>> = {
  left: [
    { id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'forward' },
    { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' },
  ],
  right: [
    { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'forward' },
    { id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' },
  ],
}

/** Действие второй версии → шаги третьей (обычно один). `null` — перевода нет. */
const OLD_ACTION: Readonly<Record<string, (arg?: string) => readonly Raw[] | null>> = {
  'forward': () => [{ id: 'forward' }],
  'slow': () => [{ id: 'forward', arg: 'slow' }],
  'stop': () => [{ id: 'stop' }],
  'wait': () => [{ id: 'wait' }],
  'turn': (a) => [{ id: 'turn', arg: a === 'right' ? 'right' : 'left' }],
  'back': () => [{ id: 'turn', arg: 'around' }],
  'around': (a) => AROUND[a === 'right' ? 'right' : 'left'],
  'pick': () => [{ id: 'take' }],
  'grab': () => [{ id: 'take' }],
  'drop': () => [{ id: 'drop' }],
}

function rawOf(v: unknown): Raw | null {
  if (typeof v !== 'object' || v === null) return null
  const { id, arg } = v as { id?: unknown; arg?: unknown }
  if (typeof id !== 'string') return null
  return typeof arg === 'string' ? { id, arg } : { id }
}

function upgradeCond(v: unknown): Raw | null {
  const p = rawOf(v)
  if (!p) return null
  const up = OLD_COND[p.id]
  return up ? up(p.arg) : null
}

/** Список шагов второй версии → третьей, с вложенным управлением. `null` — что-то не переводится. */
function upgradeList(v: unknown): unknown[] | null {
  if (!Array.isArray(v)) return null
  const out: unknown[] = []
  for (const raw of v as unknown[]) {
    const control = controlOf(raw)
    if (!control) {
      const p = rawOf(raw)
      const up = p ? OLD_ACTION[p.id] : undefined
      const steps = p && up ? up(p.arg) : null
      if (!steps) return null
      out.push(...steps)
      continue
    }
    const c = raw as { if?: unknown; then?: unknown; else?: unknown; repeat?: unknown; until?: unknown; do?: unknown }
    if (control === 'if' || control === 'if-else') {
      const cond = upgradeCond(c.if)
      const then = upgradeList(c.then)
      if (!cond || !then) return null
      if (control === 'if-else') {
        const els = upgradeList(c.else)
        if (!els) return null
        out.push({ if: cond, then, else: els })
      } else out.push({ if: cond, then })
      continue
    }
    if (control === 'repeat') {
      const body = upgradeList(c.do)
      if (!body) return null
      out.push({ repeat: c.repeat, do: body })
      continue
    }
    const cond = upgradeCond(c.until)
    const body = upgradeList(c.do)
    if (!cond || !body) return null
    out.push({ until: cond, do: body })
  }
  return out
}

/** Правила первой и второй версии на словаре третьей. `null` — не переводится. */
function upgradeRules(rules: unknown[], v: 1 | 2): unknown[] | null {
  const out: unknown[] = []
  for (const raw of rules) {
    if (typeof raw !== 'object' || raw === null) return null
    const r = raw as { when?: unknown; do?: unknown }
    const when = upgradeCond(r.when)
    const list = upgradeList(v === 1 ? [r.do] : r.do)
    if (!when || !list) return null
    out.push({ when, do: list })
  }
  return out
}

/**
 * Мозг по форме, любой версии: блоки известны, варианты допустимы, действий
 * от одного до `MAX_ACTIONS`. Набор блоков задания здесь не проверяется —
 * это `validateBrain`. Первая и вторая версии переводятся на третий словарь;
 * мозг с блоком, которому перевода нет, не читается. `null` — не мозг.
 */
export function normalizeBrain(v: unknown): Brain | null {
  if (typeof v !== 'object' || v === null) return null
  const b = v as { v?: unknown; rules?: unknown }
  if ((b.v !== 1 && b.v !== 2 && b.v !== 3) || !Array.isArray(b.rules)) return null
  const raw = b.v === 3 ? (b.rules as unknown[]) : upgradeRules(b.rules as unknown[], b.v)
  if (!raw) return null
  const rules: Rule[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null
    const r = item as { when?: unknown; do?: unknown }
    const when = partOf(r.when, 'cond')
    if (!when) return null
    const actions = listOf(r.do, 1)
    if (!actions) return null
    rules.push({ when: condOf(when), do: actions })
  }
  return { v: 3, rules }
}

// ───────────────────────────────────────────────────────────── ссылка

/**
 * Компактная запись: правило — условие и список действий, каждое «блок»
 * или «блок:вариант». Своя base64url без `btoa`: текст здесь только
 * латиница, а ядро не должно зависеть от того, что есть в глобальном
 * объекте среды.
 */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function toBase64url(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i += 3) {
    const a = s.charCodeAt(i) & 0xff
    const b = i + 1 < s.length ? s.charCodeAt(i + 1) & 0xff : -1
    const c = i + 2 < s.length ? s.charCodeAt(i + 2) & 0xff : -1
    out += B64[a >> 2]
    out += B64[((a & 3) << 4) | ((b < 0 ? 0 : b) >> 4)]
    if (b >= 0) out += B64[((b & 15) << 2) | ((c < 0 ? 0 : c) >> 6)]
    if (c >= 0) out += B64[c & 63]
  }
  return out
}

function fromBase64url(s: string): string | null {
  let out = ''
  let bits = 0
  let acc = 0
  for (const ch of s) {
    const v = B64.indexOf(ch)
    if (v < 0) return null
    acc = (acc << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out += String.fromCharCode((acc >> bits) & 0xff)
    }
  }
  return out
}

function pack(h: { id: string; arg?: Arg }): string {
  return h.arg ? `${h.id}:${h.arg}` : h.id
}

function unpack(s: unknown): { id: string; arg?: string } | null {
  if (typeof s !== 'string') return null
  const [id, arg] = s.split(':')
  if (!id) return null
  return arg === undefined ? { id } : { id, arg }
}

function packList(list: readonly Action[]): unknown[] {
  return list.map((a) => {
    if (isPlain(a)) return pack(a)
    if (isIf(a)) return a.else ? { i: pack(a.if), t: packList(a.then), e: packList(a.else) } : { i: pack(a.if), t: packList(a.then) }
    if (isRepeat(a)) return { r: a.repeat, d: packList(a.do) }
    return { u: pack(a.until), d: packList(a.do) }
  })
}

/** Обратно из компактной записи в форму `normalizeBrain`; `null` — запись битая. */
function unpackList(v: unknown): unknown[] | null {
  const list = Array.isArray(v) ? v : [v]
  const out: unknown[] = []
  for (const item of list as unknown[]) {
    if (typeof item === 'string') {
      const p = unpack(item)
      if (!p) return null
      out.push(p)
      continue
    }
    if (typeof item !== 'object' || item === null) return null
    const c = item as { i?: unknown; t?: unknown; e?: unknown; r?: unknown; u?: unknown; d?: unknown }
    if ('i' in c) {
      const cond = unpack(c.i)
      const then = unpackList(c.t)
      if (!cond || !then) return null
      if ('e' in c) {
        const els = unpackList(c.e)
        if (!els) return null
        out.push({ if: cond, then, else: els })
      } else out.push({ if: cond, then })
      continue
    }
    if ('r' in c) {
      const body = unpackList(c.d)
      if (!body) return null
      out.push({ repeat: c.r, do: body })
      continue
    }
    if ('u' in c) {
      const cond = unpack(c.u)
      const body = unpackList(c.d)
      if (!cond || !body) return null
      out.push({ until: cond, do: body })
      continue
    }
    return null
  }
  return out
}

/** Управление в компактной записи — объект с полями `i`/`t`/`e`, `r`/`d`, `u`/`d`. */
export function encodeBrain(brain: Brain): string {
  const rules = brain.rules.map((r) => [pack(r.when), packList(r.do)])
  return toBase64url(JSON.stringify({ v: 3, r: rules }))
}

/** `null` — ссылка битая или мозг в ней не по форме. Ссылки прежних версий читаются и переводятся. */
export function decodeBrain(s: string): Brain | null {
  const text = fromBase64url(s)
  if (text === null) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const { v, r } = parsed as { v?: unknown; r?: unknown }
  if ((v !== 1 && v !== 2 && v !== 3) || !Array.isArray(r)) return null
  const rules: unknown[] = []
  for (const pair of r as unknown[]) {
    if (!Array.isArray(pair) || pair.length !== 2) return null
    const when = unpack(pair[0])
    const actions = unpackList(pair[1])
    if (!when || !actions) return null
    rules.push({ when, do: actions })
  }
  // Ссылка первой версии уже развёрнута в список: дальше она читается как вторая.
  return normalizeBrain({ v: v === 1 ? 2 : v, rules })
}

// ───────────────────────────────────────────────────────────── вслух

/** «Правило один: когда впереди стена — повернуть налево. Правило два: …» */
export function speakBrain(brain: Brain): string {
  if (brain.rules.length === 0) return 'Мозг пустой.'
  return brain.rules
    .map((rule, i) => `Правило ${ordinal(i + 1)}: ${lower(ruleText(rule))}.`)
    .join(' ')
}

function lower(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1)
}

/** Сколько звёзд на карте всего — для «собрано 2 из 5». */
export function starsOn(map: MapData): number {
  let n = 0
  for (const row of map) for (const ch of row) if (ch === '*') n++
  return n
}
