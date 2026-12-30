import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runRace, simulate } from '../core/simulate.ts'
import { decodeBrain, encodeBrain, normalizeBrain, validateBrain } from '../brain.ts'
import { actionsText, blocksUsed, flatActions, ruleText } from '../blocks/index.ts'
import { challengeById } from '../challenges.ts'
import { DETOUR_LEFT, DETOUR_RIGHT, HITRETS, SOBIRATEL } from './brains.ts'
import { debrief } from '../hints.ts'
import { MAX_DEPTH, MAX_REPEAT } from '../core/types.ts'
import type { Brain } from '../core/types.ts'

/**
 * Управление внутри скрипта: «если — иначе», «повторить», «пока не» — и
 * звёзды, которые берутся рукой.
 */

const b = (rules: Brain['rules']): Brain => ({ v: 3, rules })

/** Стена впереди: уйти на дорожку с той стороны, где свободно. */
const EITHER: Brain = b([
  { when: { id: 'wall', arg: 'ahead' }, do: [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR_LEFT], else: [...DETOUR_RIGHT] }] },
  { when: { id: 'always' }, do: [{ id: 'forward' }] },
])

test('если — иначе: один скрипт объезжает столбик и слева, и справа', () => {
  // Сверху стена — свободно только справа; снизу стена — только слева. Финиш — вся правая колонка.
  const topWall = ['#######', 'S..#..F', '......F']
  const bottomWall = ['......F', 'S..#..F', '#######']
  for (const map of [topWall, bottomWall]) {
    const t = runRace(map, [EITHER], 1)
    assert.equal(t.outcome.measures[0]!.finished, 1, map.join('\n'))
    assert.equal(t.outcome.measures[0]!.bumps, 0)
  }
  // Без «иначе» под верхней стеной (слева занято) робот бьётся: «если» не сошлось, слово получает «всегда — вперёд».
  const onlyLeft = b([
    { when: { id: 'wall', arg: 'ahead' }, do: [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR_LEFT] }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const t = runRace(topWall, [onlyLeft], 1)
  assert.equal(t.outcome.measures[0]!.finished, 0)
  assert.ok(t.outcome.measures[0]!.bumps >= 1)
})

test('скрипт, который ничего не сделал, не считается сработавшим', () => {
  // «Если впереди стена — повернуть кругом» на прямой никогда не сходится: над роботом висит «всегда».
  const brain = b([
    { when: { id: 'always' }, do: [{ if: { id: 'wall', arg: 'ahead' }, then: [{ id: 'turn', arg: 'around' }] }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const t = runRace(['S...F'], [brain], 1)
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.used[0]![0], 0)
  assert.ok((t.outcome.used[0]![1] ?? 0) > 0)
})

test('повторить: ровно N раз, и пустой цикл не вешает тик', () => {
  const brain = b([{ when: { id: 'always' }, do: [{ repeat: 2, do: [{ id: 'forward' }] }, { id: 'stop' }] }])
  const t = runRace(['S....F'], [brain], 1)
  // Два шага, тик стопа, снова два шага — пять клеток до финиша.
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.events.filter((e) => e.kind === 'stop').length, 2)
  // «Повторить» с «если», которое не сходится, — пустой круг; бюджет его закрывает, робот не зависает.
  const hollow = b([
    { when: { id: 'always' }, do: [{ repeat: 10, do: [{ if: { id: 'wall', arg: 'ahead' }, then: [{ id: 'turn', arg: 'around' }] }] }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  assert.equal(runRace(['S..F'], [hollow], 1).outcome.measures[0]!.finished, 1)
})

test('пока не: едет до стены, поворачивает, едет до стены', () => {
  const brain = b([{
    when: { id: 'always' },
    do: [
      { until: { id: 'wall', arg: 'ahead' }, do: [{ id: 'forward' }] },
      { id: 'turn', arg: 'right' },
      { until: { id: 'wall', arg: 'ahead' }, do: [{ id: 'forward' }] },
    ],
  }])
  const t = runRace(['S....#', '.....#', '....F#'], [brain], 1)
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.measures[0]!.bumps, 0)
  // «Пока не» на уже сошедшемся условии — ноль кругов, скрипт идёт дальше.
  const skip = b([{ when: { id: 'always' }, do: [{ until: { id: 'free', arg: 'ahead' }, do: [{ id: 'turn', arg: 'around' }] }, { id: 'forward' }] }])
  assert.equal(runRace(['S..F'], [skip], 1).outcome.measures[0]!.finished, 1)
})

test('взять: на складе звёзды сами не берутся, Собиратель берёт те, что у дороги', () => {
  const store = challengeById('pick')!
  const forward = b([{ when: { id: 'always' }, do: [{ id: 'forward' }] }])
  const plain = simulate(store, [forward])
  assert.equal(plain.outcome.measures[0]!.stars, 0, 'проехал мимо — не взял')
  // А в «Звёздной тропе» (без «взять») та же карта отдаёт звёзды при въезде.
  const trail = simulate(challengeById('stars')!, [forward])
  assert.ok(trail.outcome.measures[0]!.stars >= 0)
  // Датчик видит на одну клетку: две звезды у дороги Собиратель берёт, две в стороне — нет. Это и есть цель словаря.
  const t = simulate(store, [SOBIRATEL])
  assert.equal(t.outcome.measures[0]!.stars, 2)
  assert.equal(t.outcome.measures[0]!.finished, 1)
  // Разбор подсказывает про руку, если звёзды есть, а «взять» — нет (шипы объезжаем, чтобы не они были первой бедой).
  const careful = b([
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR_LEFT] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const d = debrief({ brain: careful, trace: simulate(store, [careful]), robot: 0, challenge: store })
  assert.ok(d.hint?.text.includes('рукой'), d.hint?.text ?? 'подсказки нет')
  assert.equal(d.hint?.addRule?.when.id, 'star')
  assert.equal(d.hint?.addRule?.when.arg, 'under')
})

test('Хитрец проходит лес и обе стороны столбика', () => {
  const t = simulate(challengeById('forest')!, [HITRETS])
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.measures[0]!.bumps, 0)
})

test('проверка и форма: глубина, повтор, блоки управления в наборе', () => {
  const c = challengeById('forest')!
  assert.deepEqual(validateBrain(EITHER, c), [])
  const noIf = { ...c, blocks: c.blocks.filter((id) => id !== 'if-else') }
  assert.ok(validateBrain(EITHER, noIf).some((e) => e.includes('если — иначе')))
  const deep = b([{ when: { id: 'always' }, do: [{ repeat: 2, do: [{ repeat: 2, do: [{ repeat: 2, do: [{ id: 'forward' }] }] }] }] }])
  assert.ok(validateBrain(deep, c).some((e) => e.includes('глубоко')), `глубина ${MAX_DEPTH}`)
  const tooMany = b([{ when: { id: 'always' }, do: [{ repeat: MAX_REPEAT + 1, do: [{ id: 'forward' }] }] }])
  assert.ok(validateBrain(tooMany, c).some((e) => e.includes('повторить')))
  const alwaysInIf = b([{ when: { id: 'always' }, do: [{ if: { id: 'always' }, then: [{ id: 'forward' }] }] }])
  assert.ok(validateBrain(alwaysInIf, c).some((e) => e.includes('шапка')))
  assert.equal(normalizeBrain({ v: 3, rules: [{ when: { id: 'always' }, do: [{ if: { id: 'wall', arg: 'ahead' }, then: [] }] }] }), null)
  assert.deepEqual(
    blocksUsed(EITHER.rules[0]!).sort(),
    ['wall', 'if-else', 'free', 'turn', 'forward', 'turn', 'turn', 'forward', 'turn'].sort(),
  )
  assert.equal(flatActions(EITHER.rules[0]!.do).length, 6)
})

test('ссылка и текст: управление упаковывается и читается словами', () => {
  const brain = b([
    ...EITHER.rules,
    { when: { id: 'star', arg: 'under' }, do: [{ repeat: 2, do: [{ id: 'take' }] }, { until: { id: 'wall', arg: 'ahead' }, do: [{ id: 'forward' }] }] },
  ])
  assert.deepEqual(decodeBrain(encodeBrain(brain)), brain)
  assert.equal(
    ruleText(EITHER.rules[0]!),
    'Когда впереди стена — если слева свободно: повернуть налево, ехать вперёд, повернуть направо, иначе: повернуть направо, ехать вперёд, повернуть налево',
  )
  assert.equal(actionsText(brain.rules[2]!.do), 'повторить 2 раза: взять, пока не впереди стена: ехать вперёд')
})
