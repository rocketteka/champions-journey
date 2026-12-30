import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runRace, simulate } from '../core/simulate.ts'
import { parseMap } from '../core/grid.ts'
import { frameAt } from '../core/trace.ts'
import { TRACKS } from '../maps.ts'
import { BARS, DETOUR_LEFT, REFERENCE, STARGAZER } from './brains.ts'
import { SANDBOX_CHALLENGES, challengeById } from '../challenges.ts'
import { EMPTY_BRAIN, decodeBrain, encodeBrain, speakBrain, starsOn, validateBrain } from '../brain.ts'
import { debrief, pickHint } from '../hints.ts'
import { score, scoreBreakdown } from '../scoring.ts'
import { MAX_TICKS, isPlain } from '../core/types.ts'
import type { Brain, Challenge } from '../core/types.ts'

/** Мозг из docs/ARENA-BLOCKS.md: объезд по соседней дорожке, шипы медленно, всегда вперёд. */
const DOC_BRAIN: Brain = {
  v: 3,
  rules: [
    { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR_LEFT] },
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ],
}

const FORWARD: Brain = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }

function forest(): Challenge {
  return challengeById('forest')!
}

test('карты: прямоугольные, с рамкой, один старт, один финиш', () => {
  for (const [name, map] of Object.entries(TRACKS)) {
    const p = parseMap(map)
    // У миссии дом — старт, финиша на карте нет.
    if (name !== 'mission') assert.ok(p.finish, name)
    assert.equal(p.start.dir, 1, `${name}: старт смотрит на восток`)
    for (let x = 0; x < p.w; x++) {
      assert.equal(p.cells[x], '#', name)
      assert.equal(p.cells[(p.h - 1) * p.w + x], '#', name)
    }
    for (let y = 0; y < p.h; y++) {
      assert.equal(p.cells[y * p.w], '#', name)
      assert.equal(p.cells[y * p.w + p.w - 1], '#', name)
    }
  }
  assert.throws(() => parseMap(['S..', '..']))
  assert.throws(() => parseMap(['...']))
})

test('лес: мозг из документа доезжает, собирает звёзды, не бьётся и использует все правила', () => {
  const trace = simulate(forest(), [DOC_BRAIN])
  const m = trace.outcome.measures[0]!
  assert.equal(m.finished, 1)
  assert.ok(m.ticks <= MAX_TICKS)
  assert.equal(m.stars, starsOn(TRACKS.forest))
  assert.equal(m.crashes, 0)
  assert.equal(m.bumps, 0)
  for (const n of trace.outcome.used[0]!) assert.ok(n > 0)
  assert.equal(pickHint({ brain: DOC_BRAIN, trace, robot: 0, challenge: forest() }), null)
})

test('прямая: все опорные мозги финишируют', () => {
  for (const [name, brain] of Object.entries(REFERENCE)) {
    const trace = runRace(TRACKS.sprint, [brain], 1)
    assert.equal(trace.outcome.measures[0]!.finished, 1, name)
  }
})

test('опорные мозги: Барс проходит лес, Звездочёт берёт звёзды у дороги, но не за ней', () => {
  const bars = runRace(TRACKS.forest, [BARS], 1).outcome.measures[0]!
  assert.equal(bars.finished, 1)
  assert.equal(bars.crashes, 0)
  // В лесу обе звезды лежат на верхней дорожке, куда уводит объезд: Звездочёт берёт все.
  const forest = runRace(TRACKS.forest, [STARGAZER], 1).outcome.measures[0]!
  assert.equal(forest.finished, 1)
  assert.equal(forest.stars, starsOn(TRACKS.forest))
  assert.equal(forest.crashes, 0)
  // На тропе датчик на одну клетку видит две звезды из четырёх: за остальными надо ехать нарочно.
  const trail = runRace(TRACKS.stars, [STARGAZER], 1).outcome.measures[0]!
  assert.equal(trail.finished, 1)
  assert.equal(trail.stars, 2)
  assert.equal(trail.crashes, 0)
  // Тропа без датчика звезды проходится, но звёзд не даёт.
  const plain = runRace(TRACKS.stars, [BARS], 1).outcome.measures[0]!
  assert.equal(plain.finished, 1)
  assert.equal(plain.stars, 0)
})

test('опорные мозги по правилам склада (там есть все блоки гонки)', () => {
  for (const [name, brain] of Object.entries(REFERENCE)) {
    assert.deepEqual(validateBrain(brain, challengeById('pick')!), [], name)
  }
})

test('гонка вдвоём: роботы — призраки, звёзды у каждого свои', () => {
  const trace = runRace(TRACKS.forest, [DOC_BRAIN, STARGAZER], 1)
  assert.equal(trace.outcome.measures[0]!.stars, 2)
  assert.equal(trace.outcome.measures[1]!.stars, 2)
  const last = frameAt(trace, 10_000)
  assert.equal(last.tick, trace.ticks)
  assert.equal(frameAt(trace, -5).tick, 0)
})

test('задания: одиннадцать штук, у каждого своя карта и полный набор блоков дисциплины', () => {
  assert.deepEqual(SANDBOX_CHALLENGES.map((c) => c.id), [
    'sprint', 'forest', 'stars', 'pick', 'maze', 'maze-random', 'race-random', 'line', 'line-random', 'line-hard', 'mission',
  ])
  assert.equal(challengeById('nope'), null)
  for (const c of SANDBOX_CHALLENGES) {
    for (const id of ['wall', 'free', 'turn', 'forward', 'if', 'repeat'] as const) assert.ok(c.blocks.includes(id), `${c.id}: ${id}`)
    // «Взять» — только там, где звёзды берутся рукой, и в миссии (кубики).
    assert.equal(c.blocks.includes('take'), c.id === 'pick' || c.discipline === 'mission', c.id)
    assert.ok(c.title.length > 0)
  }
})

test('проверка мозга: лимит правил, чужие блоки, аргументы', () => {
  const c = forest()
  assert.deepEqual(validateBrain(EMPTY_BRAIN, c), [])
  assert.deepEqual(validateBrain(DOC_BRAIN, c), [])
  assert.ok(validateBrain(null, c).length > 0)
  assert.ok(validateBrain({ v: 4, rules: [] }, c).length > 0)
  assert.ok(validateBrain({ v: 2, rules: [] }, c).length > 0, 'прежние версии — только через normalizeBrain')
  const noArg = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'turn' }] }] }
  assert.ok(validateBrain(noArg, c).length > 0)
  const noSide = { v: 3, rules: [{ when: { id: 'wall' }, do: [{ id: 'stop' }] }] }
  assert.ok(validateBrain(noSide, c).some((e) => e.includes('вариант')), 'у датчика сторона обязательна')
  // «Ехать вперёд» без темпа — это быстро: вариант подразумевается.
  assert.deepEqual(validateBrain({ v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }, c), [])
  const swapped = { v: 3, rules: [{ when: { id: 'forward' }, do: [{ id: 'always' }] }] }
  assert.ok(validateBrain(swapped, c).length > 0)
  const tooMany = { v: 3, rules: new Array(7).fill(FORWARD.rules[0]) }
  assert.ok(validateBrain(tooMany, c).some((e) => e.includes('больше')))
  const narrow: Challenge = { ...c, blocks: ['always', 'forward'] }
  assert.ok(validateBrain(DOC_BRAIN, narrow).length > 0)
})

test('ссылка: мозг упаковывается и распаковывается без потерь', () => {
  const s = encodeBrain(DOC_BRAIN)
  assert.match(s, /^[A-Za-z0-9_-]+$/)
  assert.deepEqual(decodeBrain(s), DOC_BRAIN)
  assert.deepEqual(decodeBrain(encodeBrain(EMPTY_BRAIN)), EMPTY_BRAIN)
  assert.equal(decodeBrain('***'), null)
  assert.equal(decodeBrain(encodeBrain(EMPTY_BRAIN).slice(0, 3)), null)
})

test('вслух: правила читаются по номерам', () => {
  assert.equal(speakBrain(EMPTY_BRAIN), 'Мозг пустой.')
  const text = speakBrain(DOC_BRAIN)
  assert.ok(text.startsWith('Правило один: когда впереди стена — повернуть налево, ехать вперёд, повернуть направо. Правило два: когда впереди шипы — ехать вперёд медленно.'), text)
  assert.ok(text.includes('Правило три: всегда — ехать вперёд.'))
})

test('очки: сумма мер на веса, только ненулевые в разборе', () => {
  const m = { finished: 1, ticks: 40, stars: 2, crashes: 1, bumps: 3, rules: 4, dist: 20, off: 0, parked: 0, delivered: 0 }
  const scoring = forest().scoring
  assert.equal(score(m, scoring), 100 + 20 - 20 - 40 - 12)
  const rows = scoreBreakdown(m, scoring)
  assert.deepEqual(rows.map((r) => r.id), ['finished', 'stars', 'crashes', 'ticks', 'rules'])
  assert.equal(rows.reduce((s, r) => s + r.points, 0), score(m, scoring))
})

test('разбор: подсказка выбирается по числам и приносит правило', () => {
  const c = forest()
  const empty = debrief({ brain: EMPTY_BRAIN, trace: simulate(c, [EMPTY_BRAIN]), robot: 0, challenge: c })
  assert.equal(empty.finished, false)
  const first = empty.hint?.addRule?.do[0]
  assert.ok(first && isPlain(first) && first.id === 'forward')

  const plain = debrief({ brain: FORWARD, trace: simulate(c, [FORWARD]), robot: 0, challenge: c })
  assert.equal(plain.crashes, 1)
  assert.equal(plain.hint?.addRule?.when.id, 'spike')
  assert.equal(plain.keyEvent?.kind, 'crash')
  assert.equal(plain.starsTotal, 2)
  assert.equal(plain.seconds, Math.floor(plain.ticks / 10))

  const slowOnly: Brain = { v: 3, rules: [{ when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }, FORWARD.rules[0]!] }
  const stuck = debrief({ brain: slowOnly, trace: simulate(c, [slowOnly]), robot: 0, challenge: c })
  assert.ok(stuck.bumps >= 1)
  assert.equal(stuck.hint?.addRule?.when.id, 'wall')
  // Подсказка про стену приносит объезд с выбором стороны — блоки «если — иначе» и «свободно» в лесу есть.
  assert.ok(stuck.hint?.text.includes('свободно'), stuck.hint?.text)

  // Правило ниже «всегда» — мёртвое, и разбор говорит об этом первым делом.
  const dead: Brain = { v: 3, rules: [FORWARD.rules[0]!, { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'stop' }] }] }
  const d = debrief({ brain: dead, trace: simulate(c, [dead]), robot: 0, challenge: c })
  assert.deepEqual(d.never, [1])
  assert.match(d.hint!.text, /ниже «всегда»/)

  // Чистый заезд с лишним правилом: подсказка про очки.
  const extra: Brain = { v: 3, rules: [...DOC_BRAIN.rules.slice(0, 2), { when: { id: 'line', arg: 'under' }, do: [{ id: 'stop' }] }, DOC_BRAIN.rules[2]!] }
  const e = debrief({ brain: extra, trace: simulate(c, [extra]), robot: 0, challenge: c })
  assert.equal(e.finished, true)
  assert.deepEqual(e.never, [2])
  assert.match(e.hint!.text, /ни разу не пригодилось/)
  assert.equal(e.score, score(simulate(c, [extra]).outcome.measures[0]!, c.scoring))
})
