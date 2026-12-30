import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMap } from '../core/grid.ts'
import { simulate } from '../core/simulate.ts'
import { challengeFor, generateMap, randomFinishes, RANDOM_SAMPLES, whoSeed } from '../gen.ts'
import { challengeById } from '../challenges.ts'
import { AROUND_LEFT, LEVSHA, LINER, PRAVSHA } from './brains.ts'
import { parseChallengeDoc, publishProblems, referenceOf } from '../league.ts'
import { CORE_VERSION } from '../version.ts'
import type { Brain } from '../core/types.ts'

/**
 * Генератор карт: один сид — одна карта; лабиринт всегда проходится правилом
 * левой руки; в гонке всегда есть дорога от старта к финишу.
 */

const LEFT_HAND: Brain = {
  v: 3,
  rules: [
    { when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] },
    { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ],
}

/** Правило правой руки: столбики и шипы стоят с отступом от рамки, финиш — у правой рамки. */
const SMART: Brain = PRAVSHA

test('сид: одно имя — одна карта, разные имена — разные', () => {
  assert.equal(whoSeed(7, 'u_c'), whoSeed(7, 'u_c'))
  assert.notEqual(whoSeed(7, 'u_c'), whoSeed(7, 'u_d'))
  assert.notEqual(whoSeed(7, 'u_c'), whoSeed(8, 'u_c'))
  assert.deepEqual(generateMap('maze', 15, 9, 5), generateMap('maze', 15, 9, 5))
  assert.notDeepEqual(generateMap('maze', 15, 9, 5), generateMap('maze', 15, 9, 6))
})

test('лабиринт: любой сид — карта с рамкой, стартом и финишем, и Левша её проходит', () => {
  const c = challengeById('maze-random')!
  for (let i = 0; i < 60; i++) {
    const mine = challengeFor(c, `kid-${i}`)
    const p = parseMap(mine.map)
    assert.ok(p.finish, `сид ${i}: нет финиша`)
    assert.equal(mine.map.length, c.map.length)
    assert.equal(mine.map[0]!.length, c.map[0]!.length)
    const t = simulate(mine, [LEFT_HAND])
    assert.equal(t.outcome.measures[0]!.finished, 1, `сид ${i}: левая рука не дошла\n${mine.map.join('\n')}`)
    assert.equal(t.outcome.measures[0]!.bumps, 0, `сид ${i}: удары`)
  }
  // Карта одна на всех — `challengeFor` ничего не меняет.
  const fixed = challengeById('maze')!
  assert.equal(challengeFor(fixed, 'anyone'), fixed)
})

test('гонка: любой сид — дорога есть, столбики одиночные, правило правой руки доезжает', () => {
  const c = challengeById('race-random')!
  let stars = 0
  for (let i = 0; i < 60; i++) {
    const mine = challengeFor(c, `kid-${i}`)
    const p = parseMap(mine.map)
    assert.ok(p.finish, `сид ${i}`)
    // Столбики не соседствуют даже по диагонали.
    for (let y = 1; y < p.h - 1; y++) for (let x = 1; x < p.w - 1; x++) {
      if (p.cells[y * p.w + x] !== '#') continue
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue
        const nx = x + dx
        const ny = y + dy
        if (nx <= 0 || ny <= 0 || nx >= p.w - 1 || ny >= p.h - 1) continue
        assert.notEqual(p.cells[ny * p.w + nx], '#', `сид ${i}: столбики рядом в ${x},${y}`)
      }
    }
    const t = simulate(mine, [SMART])
    assert.equal(t.outcome.measures[0]!.finished, 1, `сид ${i}: не доехал\n${mine.map.join('\n')}`)
    assert.equal(t.outcome.measures[0]!.crashes, 0, `сид ${i}`)
    for (const row of mine.map) for (const ch of row) if (ch === '*') stars++
  }
  assert.ok(stars > 60, 'звёзды генерируются')
})

test('опорные мозги на случайной карте: Левша проходит лабиринт, Правша — гонку', () => {
  assert.equal(randomFinishes(challengeById('maze-random')!, LEVSHA).finished, RANDOM_SAMPLES)
  assert.equal(randomFinishes(challengeById('race-random')!, PRAVSHA).finished, RANDOM_SAMPLES)
})

test('публикация случайной недели: эталон должен проходить все образцы', () => {
  const base = challengeById('maze-random')!
  const doc = {
    title: base.title, discipline: base.discipline, map: [...base.map], blocks: [...base.blocks], limits: { maxRules: 6 },
    scoring: { ...base.scoring }, seed: base.seed, core: CORE_VERSION, status: 'draft', week: 1, mapMode: 'random',
    closesAt: 10_000,
  }
  const { challenge, errors } = parseChallengeDoc('r1', doc)
  assert.deepEqual(errors, [])
  assert.equal(challenge!.mapMode, 'random')
  // «Стена впереди — направо» проходит образец, но не всякий случайный лабиринт.
  const rightHand: Brain = { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] }, { when: { id: 'always' }, do: [{ id: 'forward' }] }] }
  const weak = { ...challenge!, reference: referenceOf(challenge!, rightHand) }
  const strong = { ...challenge!, reference: referenceOf(challenge!, LEFT_HAND) }
  assert.ok(publishProblems(weak, 5000).some((p) => p.includes('случайных карт')))
  assert.deepEqual(publishProblems(strong, 5000), [])
  assert.ok(parseChallengeDoc('r2', { ...doc, mapMode: 'lottery' }).errors.some((e) => e.includes('Режим карты')))
  assert.ok(parseChallengeDoc('r3', { ...doc, map: ['#####', '#S.F#', '#####'] }).errors.some((e) => e.includes('образец')))
  // Судья на случайной карте считает по имени попытки, и разные имена дают разный заезд.
  assert.equal(parseChallengeDoc('r4', { ...doc, mapMode: undefined }).challenge!.mapMode, 'fixed')
})

test('линия: любой сид — ломаная от старта до финиша, нигде не касается себя, робот по линии проходит без съездов', () => {
  const c = challengeById('line-random')!
  let turns = 0
  for (let i = 0; i < 60; i++) {
    const mine = challengeFor(c, `kid-${i}`)
    const p = parseMap(mine.map)
    assert.ok(p.finish, `сид ${i}: нет финиша`)
    assert.equal(mine.map.length, c.map.length)
    // Ни у одной клетки линии нет больше двух соседей-линий: ломаная не касается себя.
    const lineLike = (x: number, y: number): boolean => '-SF'.includes(mine.map[y]?.charAt(x) ?? '#')
    for (let y = 1; y < p.h - 1; y++) for (let x = 1; x < p.w - 1; x++) {
      if (!lineLike(x, y)) continue
      const n = [lineLike(x + 1, y), lineLike(x - 1, y), lineLike(x, y + 1), lineLike(x, y - 1)].filter(Boolean).length
      assert.ok(n <= 2, `сид ${i}: линия касается себя в ${x},${y}\n${mine.map.join('\n')}`)
      if (n === 2 && lineLike(x + 1, y) !== lineLike(x - 1, y)) turns++
    }
    const t = simulate(mine, [LINER])
    assert.equal(t.outcome.measures[0]!.finished, 1, `сид ${i}: не доехал\n${mine.map.join('\n')}`)
    assert.equal(t.outcome.measures[0]!.off, 0, `сид ${i}: съезды`)
  }
  assert.ok(turns > 60, 'линии ломаные, а не прямые')
})

test('линия с преградами: столбики объезжаются, разрывы проезжаются, всё по настройкам', () => {
  const c = challengeById('line-hard')!
  assert.deepEqual(c.params, { obstacles: 2, gaps: 1 })
  const smart: Brain = { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [...AROUND_LEFT] }, ...LINER.rules] }
  let pillars = 0
  let gaps = 0
  for (let i = 0; i < 60; i++) {
    const mine = challengeFor(c, `kid-${i}`)
    for (let y = 1; y < mine.map.length - 1; y++) {
      const row = mine.map[y]!
      for (let x = 1; x < row.length - 1; x++) {
        if (row[x] === '#') pillars++
        // Разрыв — пустая клетка между двумя клетками линии в ряду. Ложных нет:
        // на линии с преградами вертикальные отрезки стоят не ближе шести колонок.
        if (row[x] === '.' && row[x - 1] === '-' && row[x + 1] === '-') gaps++
      }
    }
    const t = simulate(mine, [smart])
    assert.equal(t.outcome.measures[0]!.finished, 1, `сид ${i}: не доехал\n${mine.map.join('\n')}`)
    assert.equal(t.outcome.measures[0]!.bumps, 0, `сид ${i}: удары\n${mine.map.join('\n')}`)
  }
  // Ломаная 16×7 тесная: два столбика встают почти всегда, разрыву место находится реже.
  assert.ok(pillars > 60 && gaps > 30, `столбиков ${pillars}, разрывов ${gaps}`)
  // Эталон без объезда случайную неделю с преградами не проходит — кабинет это увидит.
  assert.ok(randomFinishes(c, LINER).finished < RANDOM_SAMPLES)
  assert.equal(randomFinishes(c, smart).finished, RANDOM_SAMPLES)
  assert.equal(randomFinishes(challengeById('line-random')!, LINER).finished, RANDOM_SAMPLES)
  // У миссии случайных карт нет: задание возвращается как есть.
  const m = challengeById('mission')!
  assert.equal(challengeFor({ ...m, mapMode: 'random' }, 'anyone').map, m.map)
})
