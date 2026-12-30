import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runWith, simulate } from '../core/simulate.ts'
import { STALL_TICKS, TICKS_PER_SECOND } from '../core/types.ts'
import { challengeById } from '../challenges.ts'
import { debrief } from '../hints.ts'
import { validateBrain } from '../brain.ts'
import { mission } from '../disciplines/index.ts'
import { traceHash } from '../core/trace.ts'
import { MISSIONER } from './brains.ts'
import type { Brain } from '../core/types.ts'

/**
 * Миссия: парковка, кубик, синяя площадка, домой. Задания считаются по
 * одному, миссия закончена только целиком, стоянка ради парковки — не
 * застревание.
 */

const b = (rules: Brain['rules']): Brain => ({ v: 3, rules })
const FORWARD = b([{ when: { id: 'always' }, do: [{ id: 'forward' }] }])

test('миссия песочницы: робот по линии делает всё и возвращается на старт', () => {
  const c = challengeById('mission')!
  assert.deepEqual(validateBrain(MISSIONER, c), [])
  const t = simulate(c, [MISSIONER])
  const m = t.outcome.measures[0]!
  assert.equal(m.parked, 1)
  assert.equal(m.delivered, 1)
  assert.equal(m.finished, 1)
  assert.equal(m.bumps, 0)
  const kinds = t.events.map((e) => e.kind)
  assert.deepEqual(kinds.filter((k) => k !== 'stop'), ['park', 'grab', 'deliver', 'finish'])
  // Домой — на старт: финиша на карте нет.
  const last = t.frames[t.frames.length - 1]!.robots[0]!
  assert.equal(c.map[last.y]!.charAt(last.x), 'S')
  // Кубик в кадрах: лежал, ехал в руке, лёг на синюю.
  const w = c.map[0]!.length
  const first = t.frames[0]!
  assert.equal(c.map[Math.floor((first.objects[0]![0] as number) / w)]!.charAt((first.objects[0]![0] as number) % w), 'R')
  assert.ok(t.frames.some((f) => f.robots[0]!.carrying && f.objects[0]![0] === -1))
  const end = t.frames[t.frames.length - 1]!.objects[0]![0] as number
  assert.equal(c.map[Math.floor(end / w)]!.charAt(end % w), 'B')
  assert.match(traceHash(t), /^[0-9a-f]{8}$/)
  assert.equal(mission.stat(m, c.map).value, 2)
  assert.equal(mission.stat(m, c.map).total, 2)
})

test('миссия: «всегда вперёд» бьётся в стену, задания по нулям', () => {
  const c = challengeById('mission')!
  const m = simulate(c, [FORWARD]).outcome.measures[0]!
  assert.equal(m.finished, 0)
  assert.equal(m.parked, 0)
  assert.equal(m.delivered, 0)
})

test('парковка: стоять надо params.park секунд подряд, стоянка не считается застреванием', () => {
  const map = ['S.P.....F']
  const park = b([{ when: { id: 'park', arg: 'under' }, do: [{ id: 'stop' }] }, { when: { id: 'always' }, do: [{ id: 'forward' }] }])
  // Пять секунд — дольше STALL_TICKS: без `hold` заезд оборвался бы на парковке.
  const t = runWith('mission', map, [park], 1, { params: { park: 5 } })
  const m = t.outcome.measures[0]!
  assert.equal(m.parked, 1)
  assert.equal(m.finished, 1)
  assert.ok(!t.events.some((e) => e.kind === 'stall'))
  const parkedAt = t.events.find((e) => e.kind === 'park')!.tick
  assert.ok(parkedAt >= 5 * TICKS_PER_SECOND && parkedAt > STALL_TICKS, `park at ${parkedAt}`)
  // Проехал мимо — не припарковался; домой доехал, но миссия не закончена.
  const through = runWith('mission', map, [FORWARD], 1, { params: { park: 1 } }).outcome.measures[0]!
  assert.equal(through.parked, 0)
  assert.equal(through.finished, 0)
  // По умолчанию — две секунды.
  const dflt = runWith('mission', map, [park], 1)
  // На парковку робот встаёт третьим тиком, дальше двадцать тиков стоянки.
  assert.equal(dflt.events.find((e) => e.kind === 'park')!.tick, 3 + 2 * TICKS_PER_SECOND)
})

test('кубик: взять можно только лёжа под роботом, положить мимо — не доставка', () => {
  const map = ['S.R..B.F']
  const grabDrop = b([
    { when: { id: 'cube', arg: 'under' }, do: [{ id: 'take' }] },
    { when: { id: 'blue', arg: 'under' }, do: [{ id: 'drop' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const ok = runWith('mission', map, [grabDrop], 1).outcome.measures[0]!
  assert.equal(ok.delivered, 1)
  assert.equal(ok.finished, 1)
  // Хватает где попало и кладёт сразу: кубик остаётся лежать не на синей.
  const early = b([
    { when: { id: 'start' }, do: [{ id: 'take' }, { id: 'forward' }, { id: 'forward' }, { id: 'take' }, { id: 'forward' }, { id: 'drop' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const t = runWith('mission', map, [early], 1)
  const m = t.outcome.measures[0]!
  assert.equal(m.delivered, 0)
  assert.equal(m.finished, 0)
  assert.deepEqual(t.events.filter((e) => e.kind === 'grab' || e.kind === 'drop').map((e) => e.kind), ['grab', 'drop'])
  // Рука одна: с кубиком в руке «кубик» молчит с любой стороны, «синяя площадка» горит только с кубиком.
  const two = ['S.RR.B.F']
  const greedy = runWith('mission', two, [grabDrop], 1).outcome.measures[0]!
  assert.equal(greedy.delivered, 1)
  assert.equal(greedy.finished, 0, 'второй кубик остался — миссия не окончена')
})

test('миссия: разбор ведёт по заданиям, подсказка приносит правило', () => {
  const c = challengeById('mission')!
  const noPark: Brain = b(MISSIONER.rules.filter((r) => r.when.id !== 'park'))
  const d = debrief({ brain: noPark, trace: simulate(c, [noPark]), robot: 0, challenge: c })
  assert.equal(d.parked, false)
  assert.equal(d.parkNeeded, true)
  assert.equal(d.hint?.addRule?.when.id, 'park')
  assert.equal(d.stat.kind, 'tasks')
  const noGrab: Brain = b(MISSIONER.rules.filter((r) => r.when.id !== 'cube'))
  const g = debrief({ brain: noGrab, trace: simulate(c, [noGrab]), robot: 0, challenge: c })
  assert.equal(g.hint?.addRule?.when.id, 'cube')
  const noDrop: Brain = b(MISSIONER.rules.filter((r) => r.when.id !== 'blue'))
  const dr = debrief({ brain: noDrop, trace: simulate(c, [noDrop]), robot: 0, challenge: c })
  assert.equal(dr.hint?.addRule?.when.id, 'blue')
  const full = debrief({ brain: MISSIONER, trace: simulate(c, [MISSIONER]), robot: 0, challenge: c })
  assert.equal(full.finished, true)
  assert.equal(full.stat.value, 2)
})
