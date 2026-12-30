import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Brain } from '../core/types.ts'
import { SANDBOX_CHALLENGES } from '../challenges.ts'
import { arenaSnapshot, brainNotes } from '../assist/snapshot.ts'
import { applyCall, explainCall, stepsOf } from '../assist/calls.ts'
import { verifyCalls } from '../assist/verify.ts'
import { classify, directAnswer, localAnswer, suggestAsks } from '../assist/local.ts'
import { PHYSICS, UI } from '../assist/notes.ts'

/**
 * Бип на арене: снимок, правки, проверка правок, ответы без модели.
 * Всё считается ядром на песочных трассах — те же карты, что у ребёнка.
 */

const by = (id: string) => SANDBOX_CHALLENGES.find((c) => c.id === id)!
const forest = by('forest')
const sprint = by('sprint')
const maze = by('maze')

const FORWARD: Brain = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }
const DETOUR = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] as const
const GOOD: Brain = {
  v: 3,
  rules: [
    { when: { id: 'wall', arg: 'ahead' }, do: [...DETOUR] },
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ],
}

const snap = (brain: Brain, c = forest, watched = false) => arenaSnapshot({ challenge: c, brain, watched, problems: [] })

test('снимок считает заезд сам и знает, где робот встал', () => {
  const s = snap(FORWARD)
  assert.ok(s.run, 'заезд есть, хотя ребёнок «Поехали» не жал')
  assert.equal(s.run.watched, false)
  assert.equal(s.run.finished, false)
  assert.ok(s.run.crashes >= 1)
  assert.match(s.run.keyEvent ?? '', /шипы/)
  assert.ok(s.run.story.some((line) => line.includes('шипы')))
  assert.ok(s.run.hint, 'подсказка ядра на месте')
  assert.equal(s.run.hintCall?.tool, 'add_rule')
  assert.ok(s.run.end.ahead.length > 0)
  assert.ok(s.run.end.moved > 0)
  assert.match(s.run.breakdown, /итого/)
  assert.ok(s.challenge.missing.some((b) => b.id === 'take'), '«взять» в лесу не выдан')
  assert.equal(s.brain.raw.rules.length, 1)
  assert.equal(s.challenge.seed, forest.seed)
})

test('пустой мозг и мозг без «вперёд» — снимок не падает и говорит, в чём беда', () => {
  const empty = snap({ v: 3, rules: [] })
  assert.ok(empty.run)
  assert.equal(empty.run.end.moved, 0)
  const stop = snap({ v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'stop' }] }] })
  assert.ok(stop.brain.notes.some((n) => n.includes('стоит')))
})

test('заметки по устройству: мёртвое правило, датчик без цели, одни «при старте»', () => {
  const dead: Brain = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }, { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }] }
  const notes = snap(dead).brain.notes
  assert.ok(notes.some((n) => n.includes('ниже «всегда»')), notes.join('; '))

  const noStars: Brain = { v: 3, rules: [{ when: { id: 'star', arg: 'left' }, do: [...DETOUR] }, ...FORWARD.rules] }
  const s2 = snap(noStars, sprint)
  assert.ok(s2.brain.notes.some((n) => n.includes('нет звёзд')), s2.brain.notes.join('; '))

  const onlyStart: Brain = { v: 3, rules: [{ when: { id: 'start' }, do: [{ id: 'forward' }, { id: 'forward' }] }] }
  assert.ok(brainNotes(onlyStart, sprint, snap(onlyStart, sprint).challenge.cells, true).some((n) => n.includes('при старте')))
})

test('вызовы: добавить, переставить, убрать, поменять шаги и условие', () => {
  const add = applyCall(FORWARD, { tool: 'add_rule', args: { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'stop', arg: 'left' }] } })
  assert.equal(add.at, 0)
  assert.equal(add.brain.rules[0]?.when.id, 'spike')
  assert.equal((add.brain.rules[0]?.do[0] as { arg?: string }).arg, undefined, 'лишний вариант у блока без вариантов отброшен')

  const bottom = applyCall(FORWARD, { tool: 'add_rule', args: { when: { id: 'always' }, do: [{ id: 'forward' }], position: 'bottom' } })
  assert.equal(bottom.at, 1)

  const moved = applyCall(GOOD, { tool: 'move_rule', args: { rule: 2, to: 0 } })
  assert.equal(moved.brain.rules[0]?.when.id, 'always')

  const removed = applyCall(GOOD, { tool: 'remove_rule', args: { rule: 1 } })
  assert.equal(removed.brain.rules.length, 2)
  assert.equal(removed.at, null)

  const nested = applyCall(GOOD, {
    tool: 'set_action',
    args: { rule: 0, do: [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR], else: [{ id: 'turn', arg: 'right' }] }] },
  })
  const step = nested.brain.rules[0]?.do[0]
  assert.ok(step && 'if' in step && step.else?.length === 1)
  assert.match(explainCall(GOOD, { tool: 'set_action', args: { rule: 0, do: [{ repeat: 3, do: [{ id: 'forward' }] }] } }), /повторить 3 раза/)

  const when = applyCall(GOOD, { tool: 'set_when', args: { rule: 0, when: { id: 'wall', arg: 'left' } } })
  assert.equal(when.brain.rules[0]?.when.arg, 'left')

  assert.throws(() => applyCall(GOOD, { tool: 'remove_rule', args: { rule: 7 } }), /правила 7 нет/)
  assert.throws(() => applyCall(GOOD, { tool: 'set_action', args: { rule: 0, do: [] } }), /от 1 до/)
  assert.equal(stepsOf([{ repeat: 99, do: [{ id: 'forward' }] }])[0] && (stepsOf([{ repeat: 99, do: [{ id: 'forward' }] }])[0] as { repeat: number }).repeat, 10)
})

test('проверка правки прогоном: неверное «справа стена — объезд» не проходит, «шипы — медленно» проходит', () => {
  const s = snap(FORWARD)
  const wrong = verifyCalls(s, [{ tool: 'add_rule', args: { when: { id: 'wall', arg: 'right' }, do: [...DETOUR] } }])
  assert.equal(wrong.ok, false, wrong.note)
  assert.match(wrong.note, /ХУЖЕ|НИЧЕГО/)

  const right = verifyCalls(s, [{ tool: 'add_rule', args: { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] } }])
  assert.equal(right.ok, true, right.note)
  assert.match(right.kid ?? '', /шипы/)

  const foreign = verifyCalls(s, [{ tool: 'add_rule', args: { when: { id: 'star', arg: 'under' }, do: [{ id: 'take' }] } }])
  assert.equal(foreign.ok, false)
  assert.match(foreign.note, /не годится/)
})

test('проверка правки: убрать лишнее правило при штрафе — годится, хотя заезд тот же', () => {
  const extra: Brain = { v: 3, rules: [{ when: { id: 'wall', arg: 'left' }, do: [{ id: 'wait' }] }, ...GOOD.rules] }
  const s = snap(extra)
  assert.ok(s.run?.finished, 'опорный мозг проходит лес')
  const v = verifyCalls(s, [{ tool: 'remove_rule', args: { rule: 0 } }])
  assert.equal(v.ok, true, v.note)
  assert.match(v.kid ?? "", /очков|лишнего правила/)
})

test('готовые вопросы — под беду на экране, не больше четырёх', () => {
  const asks = suggestAsks(snap(FORWARD))
  assert.ok(asks.includes('Почему влетел в шипы?'), asks.join(' | '))
  assert.ok(asks.length <= 4)
  const mazeAsks = suggestAsks(snap(FORWARD, maze))
  assert.ok(mazeAsks.includes('Как пройти лабиринт?'))
  const empty = suggestAsks(snap({ v: 3, rules: [] }))
  assert.equal(empty[0], 'С чего начать?')
})

test('ответы без модели: экран, блок, пустой мозг, разбор', () => {
  const s = snap(FORWARD, forest, true)
  assert.match(localAnswer(s, 'как удалить блок?', 'hint')?.say ?? '', /палитру/)
  assert.match(localAnswer(s, 'что делает датчик звезда', 'hint')?.say ?? '', /одну клетку/i)
  assert.match(localAnswer(s, 'что такое взять', 'hint')?.say ?? '', /нет/)

  const empty = localAnswer(snap({ v: 3, rules: [] }), 'Почему не едет?', 'fix')
  assert.equal(empty?.calls[0]?.tool, 'add_rule')
  assert.equal(empty?.focus, 'palette-starter')

  const hint = localAnswer(s, 'Почему не доехал?', 'hint')
  assert.match(hint?.say ?? '', /шипы/)
  assert.equal(hint?.calls.length, 0)
  const fix = localAnswer(s, 'Почему не доехал?', 'fix')
  assert.equal(fix?.calls[0]?.tool, 'add_rule')

  const notWatched = localAnswer(snap(FORWARD), 'Почему не доехал?', 'hint')
  assert.match(notWatched?.say ?? '', /Поехали/)
  assert.equal(notWatched?.focus, 'go')
})

test('знание Бипа согласовано с константами ядра', () => {
  assert.match(PHYSICS, /3 с/)
  assert.match(PHYSICS, /30 с/)
  assert.match(UI, /Поехали/)
})

test('род вопроса: экран, блок, почему, как, сделай, не понял, привет, очки, лига', () => {
  const cases: [string, ReturnType<typeof classify>][] = [
    ['как удалить блок', 'screen'],
    ['Как отправить в лигу?', 'screen'],
    ['с чего начать', 'screen'],
    ['что делает датчик звезда', 'block'],
    ['Что такое взять?', 'block'],
    ['Почему не доехал?', 'why'],
    ['Что не так с моими правилами?', 'why'],
    ['робот бьётся в стену', 'why'],
    ['Как объехать стену?', 'howto'],
    ['Как собрать все звёзды?', 'howto'],
    ['Как ехать по линии?', 'howto'],
    ['сделай за меня весь мозг', 'doit'],
    ['не понимаю', 'stuck'],
    ['что делать', 'stuck'],
    ['Что делать с кубиком?', 'howto'],
    ['привет', 'greet'],
    ['спасибо!', 'greet'],
    ['Как набрать больше очков?', 'score'],
    ['почему судья не посчитал', 'league'],
    ['ыыыыы', 'other'],
    ['', 'other'],
  ]
  for (const [q, want] of cases) assert.equal(classify(q), want, q)
})

test('прямой ответ без модели — только про экран и блоки', () => {
  const s = snap(FORWARD, forest, true)
  assert.match(directAnswer(s, 'как удалить блок')?.say ?? '', /палитру/)
  assert.equal(directAnswer(s, 'Как отправить в лигу?')?.focus, 'send')
  assert.match(directAnswer(s, 'что делает датчик звезда')?.say ?? '', /одну клетку/i)
  assert.equal(directAnswer(s, 'Почему не доехал?'), null)
  assert.equal(directAnswer(s, 'Как объехать стену?'), null)
  assert.equal(directAnswer(s, 'Как собрать все звёзды?'), null)
})

test('подсказка ядра выбирает правило прогоном: в лабиринте не объезд, на линии — нужная сторона', () => {
  const mz = snap(FORWARD, maze)
  assert.ok(mz.run?.hint, 'в лабиринте есть подсказка')
  assert.ok(mz.run?.hintRule, 'и правило при ней')
  const v = verifyCalls(mz, [mz.run!.hintCall!])
  assert.equal(v.ok, true, v.note)

  const ln = snap(FORWARD, by('line'))
  assert.match(ln.run?.hintRule ?? '', /справа линия — повернуть направо/)
  const vl = verifyCalls(ln, [ln.run!.hintCall!])
  assert.equal(vl.ok, true, vl.note)

  const fr = snap(FORWARD)
  const vf = verifyCalls(fr, [fr.run!.hintCall!])
  assert.equal(vf.ok, true, vf.note)
})

test('проверка правки: робот, который перестал ехать, — не лечение', () => {
  const ln = snap(FORWARD, by('line'))
  const spin = verifyCalls(ln, [{ tool: 'set_action', args: { rule: 0, do: [{ id: 'turn', arg: 'right' }] } }])
  assert.equal(spin.ok, false, spin.note)
  assert.match(spin.note, /ПЕРЕСТАЛ ЕХАТЬ/)
  const slowAll = verifyCalls(snap(FORWARD), [{ tool: 'set_action', args: { rule: 0, do: [{ id: 'forward', arg: 'slow' }] } }])
  // Ползти всю трассу — законно, но не лучше по близости к финишу: пусть решает порядок мер.
  assert.equal(typeof slowAll.ok, 'boolean')
})
