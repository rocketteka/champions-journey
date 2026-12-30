import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runRace, simulate } from '../core/simulate.ts'
import { decodeBrain, encodeBrain, normalizeBrain, validateBrain } from '../brain.ts'
import { challengeById } from '../challenges.ts'
import { AROUND_LEFT, LEVSHA } from './brains.ts'
import { MAX_ACTIONS } from '../core/types.ts'
import type { Brain } from '../core/types.ts'

/**
 * Скрипты из нескольких действий: исполняются по очереди, каждое до конца,
 * и робот не читает правила, пока список не кончился.
 */

const b = (rules: Brain['rules']): Brain => ({ v: 3, rules })

test('скрипт: «повернуть, вперёд» делает ровно один поворот и один шаг', () => {
  // Угол: у стены надо повернуть и сразу шагнуть, иначе «всегда — вперёд» не даст повернуть второй раз.
  const map = ['S.#', '#.#', '#F#']
  const one = b([
    { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }, { id: 'forward' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const t = runRace(map, [one], 1)
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.measures[0]!.bumps, 0)
  // Поворот и шаг — под одним правилом: облачко над роботом не мигает.
  const turnTick = t.frames.findIndex((f) => f.robots[0]!.dir === 2)
  assert.equal(t.frames[turnTick]!.robots[0]!.rule, 0)
  assert.equal(t.frames[turnTick + 1]!.robots[0]!.rule, 0)
  // Одиночное «повернуть направо» под «всегда» крутится на месте и никуда не едет.
  const spin = b([{ when: { id: 'always' }, do: [{ id: 'turn', arg: 'right' }] }])
  assert.equal(runRace(map, [spin], 1).outcome.measures[0]!.dist, 0)
})

test('скрипт: «вперёд, вперёд» внутри списка — две клетки, а не два тика', () => {
  const map = ['S....F']
  const two = b([{ when: { id: 'always' }, do: [{ id: 'forward' }, { id: 'forward' }, { id: 'stop' }] }])
  const t = runRace(map, [two], 1)
  assert.equal(t.outcome.measures[0]!.finished, 1)
  // Пока скрипт идёт, над роботом висит его правило.
  const rules = t.frames.slice(1).map((f) => f.robots[0]!.rule)
  assert.ok(rules.every((r) => r === 0), rules.join(','))
  // «Стоп» в скрипте — тик паузы: событие «остановился» есть, а робот всё равно доезжает.
  assert.ok(t.events.some((e) => e.kind === 'stop'))
  const plain = runRace(map, [b([{ when: { id: 'always' }, do: [{ id: 'forward' }] }])], 1)
  assert.ok(!plain.events.some((e) => e.kind === 'stop'))
})

test('скрипт: пока список не кончился, правила не читаются, а стена его обрывает', () => {
  // Шипы сразу за поворотом: скрипт «вперёд, вперёд» не даст правилу про шипы вмешаться.
  const map = ['S.^..F']
  const blind = b([
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }, { id: 'forward' }] },
  ])
  assert.equal(runRace(map, [blind], 1).outcome.measures[0]!.crashes, 1)
  const careful = b([
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  assert.equal(runRace(map, [careful], 1).outcome.measures[0]!.crashes, 0)
  // «Медленно» в скрипте тоже спасает от шипов.
  const slowScript = b([{ when: { id: 'always' }, do: [{ id: 'forward', arg: 'slow' }, { id: 'forward', arg: 'slow' }] }])
  assert.equal(runRace(map, [slowScript], 1).outcome.measures[0]!.crashes, 0)
  // Стена обрывает скрипт: удар один, робот дальше не долбится.
  const wall = runRace(['S.#'], [b([{ when: { id: 'always' }, do: [{ id: 'forward' }, { id: 'forward' }, { id: 'forward' }] }])], 1)
  assert.equal(wall.outcome.measures[0]!.bumps, 1)
})

test('лабиринт песочницы: Левша проходит правилом левой руки, «всегда вперёд» — нет', () => {
  const c = challengeById('maze')!
  const t = simulate(c, [LEVSHA, { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }])
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.measures[0]!.bumps, 0)
  assert.equal(t.outcome.measures[1]!.finished, 0)
})

test('старые мозги (v1, v2) читаются и переводятся на словарь v3; ссылки всех версий открываются', () => {
  // Первая версия: одно действие в правиле. «Обойти» разворачивается в восемь шагов — то, чем оно и было.
  const old = { v: 1, rules: [{ when: { id: 'wall-ahead' }, do: { id: 'around', arg: 'left' } }, { when: { id: 'always' }, do: { id: 'forward' } }] }
  const up = normalizeBrain(old)
  assert.deepEqual(up, b([
    { when: { id: 'wall', arg: 'ahead' }, do: [...AROUND_LEFT] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ]))
  assert.deepEqual(validateBrain(up, challengeById('forest')!), [])
  // Вторая версия: имена условий и действий переводятся один к одному, управление — насквозь.
  const v2 = {
    v: 2,
    rules: [
      { when: { id: 'spike-ahead' }, do: [{ id: 'slow' }] },
      { when: { id: 'free-side', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] },
      { when: { id: 'on-star' }, do: [{ id: 'pick' }] },
      { when: { id: 'dead-end' }, do: [{ id: 'back' }] },
    ],
  }
  assert.equal(normalizeBrain(v2), null, '«тупик» перевода не имеет — мозг не читается')
  assert.deepEqual(normalizeBrain({ ...v2, rules: v2.rules.slice(0, 3) }), b([
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] },
    { when: { id: 'star', arg: 'under' }, do: [{ id: 'take' }] },
  ]))
  assert.deepEqual(
    normalizeBrain({ v: 2, rules: [{ when: { id: 'always' }, do: [{ if: { id: 'on-line' }, then: [{ id: 'back' }] }] }] }),
    b([{ when: { id: 'always' }, do: [{ if: { id: 'line', arg: 'under' }, then: [{ id: 'turn', arg: 'around' }] }] }]),
  )
  for (const solver of [{ id: 'goto', arg: 'star' }, { id: 'follow-line' }]) {
    assert.equal(normalizeBrain({ v: 2, rules: [{ when: { id: 'always' }, do: [solver] }] }), null, solver.id)
  }
  assert.equal(normalizeBrain({ v: 2, rules: [{ when: { id: 'star-near' }, do: [{ id: 'forward' }] }] }), null)
  // Ссылка первой версии: `{v:1, r:[[when, do]]}` в base64url.
  const v1link = Buffer.from(JSON.stringify({ v: 1, r: [['always', 'forward']] })).toString('base64url')
  assert.deepEqual(decodeBrain(v1link), b([{ when: { id: 'always' }, do: [{ id: 'forward' }] }]))
  const v2link = Buffer.from(JSON.stringify({ v: 2, r: [['wall-side:right', ['turn:right', 'forward']]] })).toString('base64url')
  assert.deepEqual(decodeBrain(v2link), b([{ when: { id: 'wall', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }, { id: 'forward' }] }]))
  const seq = b([{ when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] }])
  assert.deepEqual(decodeBrain(encodeBrain(seq)), seq)
  assert.equal(normalizeBrain({ v: 3, rules: [{ when: { id: 'always' }, do: [] }] }), null)
  assert.equal(normalizeBrain({ v: 3, rules: [{ when: { id: 'always' }, do: new Array(MAX_ACTIONS + 1).fill({ id: 'forward' }) }] }), null)
  assert.equal(normalizeBrain({ v: 4, rules: [] }), null)
})

test('проверка: действий в правиле не больше MAX_ACTIONS, набор задания действует на каждое', () => {
  const c = challengeById('forest')!
  const long = b([{ when: { id: 'always' }, do: new Array(MAX_ACTIONS + 1).fill({ id: 'forward' }) }])
  assert.ok(validateBrain(long, c).some((e) => e.includes('шагов больше')))
  const narrow = { ...c, blocks: ['always', 'forward', 'turn'] as const }
  const bad = b([{ when: { id: 'always' }, do: [{ id: 'forward' }, { id: 'take' }] }])
  assert.ok(validateBrain(bad, { ...narrow, blocks: [...narrow.blocks] }).some((e) => e.includes('нет')))
})
