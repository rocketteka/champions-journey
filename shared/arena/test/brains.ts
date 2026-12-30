import type { Action, Brain } from '../core/types.ts'

/**
 * Опорные мозги для тестов. Раньше это были боты-призраки на странице
 * ребёнка; ботов больше нет, а мозги остались здесь: это самые короткие
 * известные решения, по которым проверяются трассы, генератор и разбор.
 *
 * Все — на словаре «где × что»: готовых манёвров нет, объезд и поиск
 * звезды собраны из поворотов и шагов, как их соберёт ребёнок.
 */
const b = (rules: Brain['rules']): Brain => ({ v: 3, rules })

/** Уйти на соседнюю дорожку: налево, шаг, направо (и зеркально). Дальше везёт «всегда — вперёд». */
export const DETOUR_LEFT: readonly Action[] = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }]
export const DETOUR_RIGHT: readonly Action[] = [{ id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }]

/** Объезд столбика с возвратом на свою полосу — то, чем был блок «обойти слева». Восемь шагов, ровно `MAX_ACTIONS`. */
export const AROUND_LEFT: readonly Action[] = [
  { id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'forward' },
  { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' },
]

export const SPIKE_SLOW = { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] } as const
export const ALWAYS_FORWARD = { when: { id: 'always' }, do: [{ id: 'forward' }] } as const

export const FORWARD_ONLY = b([ALWAYS_FORWARD])

/** Стену объезжает по соседней дорожке слева, перед шипами притормаживает. */
export const BARS = b([
  { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR_LEFT] },
  SPIKE_SLOW,
  ALWAYS_FORWARD,
])

/** Звезду сбоку не пропустит: заезжает за ней и едет дальше по той дорожке. Дальше одной клетки не видит. */
export const STARGAZER = b([
  SPIKE_SLOW,
  { when: { id: 'star', arg: 'left' }, do: [...DETOUR_LEFT] },
  { when: { id: 'star', arg: 'right' }, do: [...DETOUR_RIGHT] },
  { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR_LEFT] },
  ALWAYS_FORWARD,
])

/** Правило левой руки: проходит любой лабиринт без петель. */
export const LEVSHA = b([
  { when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] },
  { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] },
  ALWAYS_FORWARD,
])

/**
 * Правило правой руки. На случайной гонке столбики и шипы стоят с отступом
 * от рамки, а финиш — у правой рамки: робот, держащийся за стену справа,
 * обходит поле по кольцу и доезжает всегда. Это и есть «шаблонный мозг»,
 * о котором предупреждает docs/ARENA-BLOCKS.md: пока у недели нет ни
 * заряда, ни ключа, ни лимита шагов, он проходит её целиком.
 */
export const PRAVSHA = b([
  SPIKE_SLOW,
  { when: { id: 'free', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }, { id: 'forward' }] },
  { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }] },
  ALWAYS_FORWARD,
])

/** У стены смотрит, где свободно, и уходит на дорожку с той стороны. */
export const HITRETS = b([
  SPIKE_SLOW,
  {
    when: { id: 'wall', arg: 'ahead' },
    do: [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR_LEFT], else: [...DETOUR_RIGHT] }],
  },
  ALWAYS_FORWARD,
])

/** Встал на звезду — взял; звезду сбоку — заехал за ней. */
export const SOBIRATEL = b([
  { when: { id: 'star', arg: 'under' }, do: [{ id: 'take' }] },
  SPIKE_SLOW,
  { when: { id: 'star', arg: 'left' }, do: [...DETOUR_LEFT] },
  { when: { id: 'star', arg: 'right' }, do: [...DETOUR_RIGHT] },
  { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] },
  ALWAYS_FORWARD,
])

/** Робот по линии из одного датчика с тремя сторонами: прямо, налево, направо; по прямой без линии — вперёд. */
export const LINER = b([
  { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
  { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] },
  { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] },
  ALWAYS_FORWARD,
])

/** Миссия по линии: станции — правилами, дорога — датчиком линии. */
export const MISSIONER = b([
  { when: { id: 'park', arg: 'under' }, do: [{ id: 'stop' }] },
  { when: { id: 'cube', arg: 'under' }, do: [{ id: 'take' }] },
  { when: { id: 'blue', arg: 'under' }, do: [{ id: 'drop' }] },
  ...LINER.rules,
])

export const REFERENCE = { BARS, STARGAZER, LEVSHA, PRAVSHA, HITRETS, SOBIRATEL } as const
