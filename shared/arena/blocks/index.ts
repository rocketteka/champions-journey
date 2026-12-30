import type {
  Action, ActionBlock, Arg, Block, BlockId, Cond, CondBlock, CondId, ControlBlock, PlainAction, Rule, Side, Thing,
} from '../core/types.ts'
import { isIf, isPlain, isRepeat, isUntil } from '../core/types.ts'
import { start } from './start.ts'
import { wall } from './wall.ts'
import { free } from './free.ts'
import { spike } from './spike.ts'
import { star } from './star.ts'
import { line } from './line.ts'
import { cube } from './cube.ts'
import { park } from './park.ts'
import { blue } from './blue.ts'
import { finish } from './finish.ts'
import { carrying } from './carrying.ts'
import { always } from './always.ts'
import { forward } from './forward.ts'
import { turn } from './turn.ts'
import { stop } from './stop.ts'
import { wait } from './wait.ts'
import { take } from './take.ts'
import { drop } from './drop.ts'
import { ifBlock, ifElse, repeat, until } from './control.ts'

export { sideOf } from './sensor.ts'

/**
 * Реестр блоков. Новый блок дописывается сюда руками — чтобы забыть было
 * нельзя. Палитра, озвучка, разбор, кабинет и проверка мозга читают этот
 * список, своих списков ни у кого нет.
 *
 * Словарь маленький нарочно, как в настоящем языке: три шапки (при старте,
 * когда, всегда), один датчик «[где] [что]» — по блоку на вещь, сторона
 * вариантом, — память робота («везу кубик»), шесть команд и четыре блока
 * управления. Решателей («обойти», «ехать к звезде», «ехать по линии») нет:
 * объезд, поиск звезды и робот по линии ребёнок собирает сам из этих команд,
 * и это содержание урока, а не блок.
 *
 * Порядок стабильный: условия, действия, управление; в таком порядке блоки
 * лежат и в палитре, и в кабинете организатора.
 */
export const BLOCK_LIST: readonly Block[] = [
  start, wall, free, spike, star, line, cube, park, blue, finish, carrying, always,
  forward, turn, stop, wait, take, drop,
  ifBlock, ifElse, repeat, until,
]

function byId(list: readonly Block[]): Readonly<Record<BlockId, Block>> {
  const out: Partial<Record<BlockId, Block>> = {}
  for (const b of list) out[b.id] = b
  return out as Readonly<Record<BlockId, Block>>
}

export const BLOCKS: Readonly<Record<BlockId, Block>> = byId(BLOCK_LIST)

export function isCond(b: Block): b is CondBlock {
  return b.kind === 'cond'
}

export function isAction(b: Block): b is ActionBlock {
  return b.kind === 'action'
}

export function isControl(b: Block): b is ControlBlock {
  return b.kind === 'control'
}

/** Шапки, которые читаются без «когда» и в гнездо «если» не кладутся: «всегда», «при старте». */
export const BARE_HATS: readonly CondId[] = ['always', 'start']

/** Датчики «[где] [что]»: условия со стороной. Всё остальное среди условий — шапки и память робота. */
export const SENSORS: readonly Thing[] = BLOCK_LIST.filter(isSensor).map((b) => b.id as Thing)

/** Датчик — условие, у которого вариант — сторона. */
export function isSensor(b: Block): b is CondBlock {
  return b.kind === 'cond' && !!b.args && b.args.length > 0
}

/** Все обычные действия скрипта, сколь угодно глубоко: для разбора и проверки «есть ли в мозге «стоп»». */
export function flatActions(list: readonly Action[]): PlainAction[] {
  const out: PlainAction[] = []
  for (const a of list) {
    if (isPlain(a)) out.push(a)
    else if (isIf(a)) out.push(...flatActions(a.then), ...flatActions(a.else ?? []))
    else out.push(...flatActions(a.do))
  }
  return out
}

/** Все условия внутри скрипта («если», «пока не»), сколь угодно глубоко. */
export function innerConds(list: readonly Action[]): Cond[] {
  const out: Cond[] = []
  for (const a of list) {
    if (isIf(a)) out.push(a.if, ...innerConds(a.then), ...innerConds(a.else ?? []))
    else if (isUntil(a)) out.push(a.until, ...innerConds(a.do))
    else if (isRepeat(a)) out.push(...innerConds(a.do))
  }
  return out
}

/** Какие блоки использует скрипт: действия, управление и проверки внутри. */
export function blocksUsed(rule: Rule): BlockId[] {
  const out: BlockId[] = [rule.when.id]
  const walk = (list: readonly Action[]): void => {
    for (const a of list) {
      if (isPlain(a)) out.push(a.id)
      else if (isIf(a)) {
        out.push(a.else ? 'if-else' : 'if', a.if.id)
        walk(a.then)
        walk(a.else ?? [])
      } else if (isRepeat(a)) {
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

/** Сторона датчика словами: «впереди стена», «подо мной звезда». Одна на все датчики. */
export const SIDE_TEXT: Readonly<Record<Side, string>> = {
  ahead: 'впереди',
  left: 'слева',
  right: 'справа',
  under: 'подо мной',
}

/**
 * Подписи вариантов по блокам. У датчиков — сторона (у всех одна и та же
 * таблица), у «повернуть» — куда, у «ехать вперёд» — темп.
 */
export const ARG_TEXT: Readonly<Partial<Record<BlockId, Partial<Record<Arg, string>>>>> = {
  ...Object.fromEntries(SENSORS.map((id) => [id, SIDE_TEXT])),
  turn: { left: 'налево', right: 'направо', around: 'кругом' },
  forward: { fast: 'быстро', slow: 'медленно' },
}

/** Слово варианта; пусто — вариант подразумевается («ехать вперёд» и есть быстро) или его нет. */
function argWord(id: BlockId, arg?: Arg): string {
  const b = BLOCKS[id]
  const chosen = arg ?? b.defaultArg
  if (!chosen || !b.args || !b.args.includes(chosen) || chosen === b.defaultArg) return ''
  return ARG_TEXT[id]?.[chosen] ?? ''
}

/** Текст блока с вариантом: у датчика сторона впереди — «слева стена», у команды сзади — «повернуть налево». */
export function blockText(id: BlockId, arg?: Arg): string {
  const b = BLOCKS[id]
  const word = argWord(id, arg)
  if (!word) return b.ui.text
  return b.kind === 'cond' ? `${word} ${b.ui.text}` : `${b.ui.text} ${word}`
}

export function blockSpeech(id: BlockId, arg?: Arg): string {
  const b = BLOCKS[id]
  const word = argWord(id, arg)
  if (!word) return b.ui.speech
  return b.kind === 'cond' ? `${word} ${b.ui.speech}` : `${b.ui.speech} ${word}`
}

/**
 * «повернуть налево, ехать вперёд» — шаги скрипта через запятую; управление
 * раскрывается словами: «если слева свободно: повернуть налево, иначе: повернуть направо».
 */
export function actionsText(actions: readonly Action[]): string {
  return actions.map(actionText).join(', ')
}

export function actionText(a: Action): string {
  if (isPlain(a)) return blockText(a.id, a.arg)
  if (isIf(a)) {
    const head = `если ${blockText(a.if.id, a.if.arg)}: ${actionsText(a.then)}`
    return a.else ? `${head}, иначе: ${actionsText(a.else)}` : head
  }
  if (isRepeat(a)) return `повторить ${a.repeat} ${timesWord(a.repeat)}: ${actionsText(a.do)}`
  return `пока не ${blockText(a.until.id, a.until.arg)}: ${actionsText(a.do)}`
}

function timesWord(n: number): string {
  return n === 1 ? 'раз' : n >= 2 && n <= 4 ? 'раза' : 'раз'
}

/** «Когда впереди стена — повернуть налево»; для «всегда» — «Всегда — ехать вперёд», для старта — «При старте — …». */
export function ruleText(rule: Rule): string {
  const when = rule.when.id === 'always'
    ? 'Всегда'
    : rule.when.id === 'start'
      ? 'При старте'
      : `Когда ${blockText(rule.when.id, rule.when.arg)}`
  return `${when} — ${actionsText(rule.do)}`
}
