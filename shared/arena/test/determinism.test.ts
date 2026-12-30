import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeRng } from '../core/rng.ts'
import { runRace } from '../core/simulate.ts'
import { traceHash } from '../core/trace.ts'
import { BLOCKS } from '../blocks/index.ts'
import { race } from '../disciplines/index.ts'
import { TRACKS } from '../maps.ts'
import { MAX_TICKS } from '../core/types.ts'
import type { ActionId, Arg, Brain, CondId, Rng, Rule } from '../core/types.ts'

/**
 * Случайные мозги из своего же генератора: тест сам детерминирован, и
 * упавший случай воспроизводится по номеру.
 */
const CONDS = race.blocks.filter((id) => BLOCKS[id].kind === 'cond') as CondId[]
const ACTIONS = race.blocks.filter((id) => BLOCKS[id].kind === 'action') as ActionId[]

function randomRule(rng: Rng): Rule {
  const when = CONDS[rng.next(CONDS.length)]!
  const sides = BLOCKS[when].args
  const side: Arg | undefined = sides && sides.length > 0 ? sides[rng.next(sides.length)] : undefined
  const act = ACTIONS[rng.next(ACTIONS.length)]!
  const args = BLOCKS[act].args
  const arg: Arg | undefined = args && args.length > 0 ? args[rng.next(args.length)] : undefined
  return { when: side ? { id: when, arg: side } : { id: when }, do: [arg ? { id: act, arg } : { id: act }] }
}

function randomBrain(rng: Rng): Brain {
  const n = rng.next(6)
  const rules: Rule[] = []
  for (let i = 0; i < n; i++) rules.push(randomRule(rng))
  return { v: 3, rules }
}

test('генератор: один сид — одна последовательность, значения в границах', () => {
  const a = makeRng(42)
  const b = makeRng(42)
  for (let i = 0; i < 1000; i++) {
    const x = a.next(10)
    assert.equal(x, b.next(10))
    assert.ok(x >= 0 && x < 10 && Number.isInteger(x))
  }
  assert.notEqual(makeRng(1).next(1000), makeRng(2).next(1000))
})

test('заезд: тот же мозг и сид дают ту же трассу на всех трассах', () => {
  const rng = makeRng(2024)
  let runs = 0
  for (let i = 0; i < 150; i++) {
    const brains = [randomBrain(rng), randomBrain(rng)]
    const seed = rng.next(1_000_000)
    for (const [name, map] of Object.entries(TRACKS)) {
      const first = runRace(map, brains, seed)
      const second = runRace(map, brains, seed)
      assert.equal(traceHash(first), traceHash(second), `${name} #${i}`)
      assert.ok(first.ticks <= MAX_TICKS)
      assert.equal(first.frames.length, first.ticks + 1)
      assert.equal(first.frames[first.ticks]!.tick, first.ticks)
      runs++
    }
  }
  assert.equal(runs, 150 * Object.keys(TRACKS).length)
})

test('хэш чувствителен к мозгу', () => {
  const a = runRace(TRACKS.sprint, [{ v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }], 1)
  const b = runRace(TRACKS.sprint, [{ v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward', arg: 'slow' }] }] }], 1)
  assert.notEqual(traceHash(a), traceHash(b))
  assert.match(traceHash(a), /^[0-9a-f]{8}$/)
})
