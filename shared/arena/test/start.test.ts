import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runRace, simulate } from '../core/simulate.ts'
import { validateBrain } from '../brain.ts'
import { ruleText } from '../blocks/index.ts'
import { challengeById } from '../challenges.ts'
import { debrief } from '../hints.ts'
import { STALL_TICKS } from '../core/types.ts'
import type { Brain } from '../core/types.ts'

/**
 * «При старте»: один раз, раньше всех, целиком. Под ней — линейный
 * алгоритм, и ребёнок может писать программу без единого датчика.
 */

const b = (rules: Brain['rules']): Brain => ({ v: 3, rules })

test('при старте: линейный алгоритм без датчиков доезжает и заканчивает заезд сразу', () => {
  const map = ['S..#', '#..#', '#.F#']
  const linear = b([{ when: { id: 'start' }, do: [{ id: 'forward' }, { id: 'forward' }, { id: 'turn', arg: 'right' }, { repeat: 2, do: [{ id: 'forward' }] }] }])
  const t = runRace(map, [linear], 1)
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.measures[0]!.bumps, 0)
  // Не доехал и делать больше нечего — заезд кончается сразу, а не через STALL_TICKS.
  const short = b([{ when: { id: 'start' }, do: [{ id: 'forward' }] }])
  const s = runRace(['S....F'], [short], 1)
  assert.equal(s.outcome.measures[0]!.dist, 1, '«при старте — вперёд» — одна клетка, не намерение на тик')
  assert.ok(s.ticks < STALL_TICKS, `ticks ${s.ticks}`)
  assert.ok(s.events.some((e) => e.kind === 'stall'))
})

test('при старте: читается первой, где бы ни лежала, и только один раз', () => {
  // Старт ниже «всегда»: всё равно сначала поворот к коридору, потом «всегда — вперёд».
  // Робот стартует лицом на восток (там свободно), а финиш — на юг.
  const map = ['S.#', '.##', 'F##']
  const below = b([
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
    { when: { id: 'start' }, do: [{ id: 'turn', arg: 'right' }] },
  ])
  const t = runRace(map, [below], 1)
  assert.equal(t.frames[1]!.robots[0]!.rule, 1, 'первый тик — правило старта')
  assert.equal(t.outcome.used[0]![1], 1, 'старт сработал ровно один раз')
  assert.equal(t.outcome.measures[0]!.finished, 1)
  // Разбор не ругает старт за то, что он ниже «всегда».
  const d = debrief({ brain: below, trace: t, robot: 0, challenge: { ...challengeById('sprint')!, map } })
  assert.ok(!(d.hint?.text ?? '').includes('ниже «всегда»'), d.hint?.text ?? '')
})

test('при старте: одна шапка, не внутри «если», читается словами', () => {
  const c = challengeById('sprint')!
  const two = b([
    { when: { id: 'start' }, do: [{ id: 'forward' }] },
    { when: { id: 'start' }, do: [{ id: 'forward' }] },
  ])
  assert.ok(validateBrain(two, c).some((e) => e.includes('только одна')))
  const inside = b([{ when: { id: 'always' }, do: [{ if: { id: 'start' }, then: [{ id: 'forward' }] }] }])
  assert.ok(validateBrain(inside, c).some((e) => e.includes('шапка')))
  assert.equal(ruleText({ when: { id: 'start' }, do: [{ id: 'forward' }, { id: 'stop' }] }), 'При старте — ехать вперёд, стоп')
  assert.deepEqual(validateBrain(b([{ when: { id: 'start' }, do: [{ id: 'forward' }] }]), c), [])
  // На складе стартовый скрипт с «повторить» тоже по правилам.
  const t = simulate(challengeById('pick')!, [b([{ when: { id: 'start' }, do: [{ repeat: 3, do: [{ id: 'forward' }] }] }])])
  assert.equal(t.outcome.measures[0]!.dist, 3)
})
