import { test } from 'node:test'
import assert from 'node:assert/strict'
import { debrief, disciplineById, mapProblemsFor, simulate, validateBrain, type Brain, type Rule } from '../../../shared/arena/index.ts'
import { LESSONS, challengeOf, isAsk, isCard, isDone, isRun, isSay, type Canvas } from './lessons.ts'

/**
 * Занятия автошколы проверяются ядром, а не глазами: каждая карта должна
 * ломать первый заезд ровно так, как обещает сценарий, а «Покажи» на каждом
 * шаге — приводить к финишу. Иначе Бип обещает одно, а робот делает другое.
 */

/** Холст, каким его увидят предикаты: целые правила и по шапке на каждое. */
function canvasOf(brain: Brain): Canvas {
  return { brain, hats: brain.rules.map((r) => ({ when: r.when, steps: r.do.length })) }
}

test('занятия не повторяются и все на блоках своей игры', () => {
  const ids = new Set(LESSONS.map((l) => l.id))
  assert.equal(ids.size, LESSONS.length)
  for (const l of LESSONS) {
    assert.ok(l.title && l.goal, l.id)
    const game = disciplineById(l.discipline ?? 'race')
    assert.ok(game, `${l.id}: игры «${l.discipline}» нет`)
    assert.deepEqual(mapProblemsFor(game.id, l.map), [], l.id)
    for (const b of l.blocks) assert.ok(game.blocks.includes(b), `${l.id}: блока «${b}» в игре «${game.title}» нет`)
    assert.deepEqual(validateBrain(l.start, challengeOf(l)), [], `${l.id}: стартовый мозг`)
    const wins = l.steps.filter(isDone)
    assert.equal(wins.length, 1, `${l.id}: ровно одно «пройдено»`)
    assert.equal(wins[0]?.id, 'win', l.id)
    for (const s of l.steps) {
      if (isAsk(s) && s.show) assert.deepEqual(validateBrain(s.show, challengeOf(l)), [], `${l.id}: «Покажи»`)
      if (isRun(s)) assert.ok(s.stay, `${l.id}: у заезда нет «stay»`)
    }
  }
})

/**
 * Ребёнок, который на каждом шаге жмёт «Покажи», а на разборе — «Добавить
 * правило», обязан дойти до победы. Заезды считаются ядром по-настоящему.
 */
for (const l of LESSONS) {
  test(`занятие «${l.title}»: «Покажи» на каждом шаге ведёт к финишу`, () => {
    const c = challengeOf(l)
    let brain = l.start
    let hintRule: Rule | null = null
    let i = 0
    const visited: string[] = []
    for (let guard = 0; guard < 40; guard++) {
      const step = l.steps[i]
      assert.ok(step, `${l.id}: шаг ${i} за концом сценария`)
      visited.push(step.id ?? String(i))
      if (isDone(step)) return
      if (isSay(step) || isCard(step)) {
        i++
        continue
      }
      if (isAsk(step)) {
        if (!step.check(canvasOf(brain))) {
          // «Добавить правило» кладёт то, что принёс разбор; иначе — «Покажи».
          const next: Brain | undefined = step.at === 'add' && hintRule ? { v: 3, rules: [hintRule, ...brain.rules] } : step.show
          assert.ok(next, `${l.id}: шаг «${step.ask}» нечем сделать за ребёнка`)
          brain = next
          assert.ok(step.check(canvasOf(brain)), `${l.id}: после «Покажи» шаг «${step.ask}» не засчитан`)
          assert.deepEqual(validateBrain(brain, c), [], `${l.id}: мозг после «${step.ask}»`)
        }
        i++
        continue
      }
      const d = debrief({ brain, trace: simulate(c, [brain]), robot: 0, challenge: c })
      hintRule = d.hint?.addRule ?? null
      const to = step.route(d)
      assert.ok(to, `${l.id}: заезд «${step.run}» с мозгом ${JSON.stringify(brain)} никуда не ведёт (${JSON.stringify(d)})`)
      const j = l.steps.findIndex((s) => s.id === to)
      assert.ok(j >= 0, `${l.id}: шага «${to}» нет`)
      i = j
    }
    assert.fail(`${l.id}: сценарий зациклился: ${visited.join(' → ')}`)
  })
}

test('первый заезд каждого занятия кончается обещанной бедой', () => {
  const expect: Record<string, string> = { wall: 'bump', turn: 'bump', spikes: 'ouch', star: 'miss', line: 'off' }
  for (const l of LESSONS) {
    const want = expect[l.id]
    if (!want) continue
    const c = challengeOf(l)
    const first = l.steps.find(isRun)
    assert.ok(first, l.id)
    const d = debrief({ brain: l.start, trace: simulate(c, [l.start]), robot: 0, challenge: c })
    assert.equal(first.route(d), want, `${l.id}: первый заезд ведёт не туда`)
    // Там, где чинит разбор, разбор обязан принести правило.
    if (l.steps.some((s) => isAsk(s) && s.at === 'add')) assert.ok(d.hint?.addRule, `${l.id}: разбор без правила`)
  }
})

test('другая сторона тоже доезжает: объехать справа, повернуть налево', () => {
  const wall = LESSONS.find((l) => l.id === 'wall')
  const turn = LESSONS.find((l) => l.id === 'turn')
  const star = LESSONS.find((l) => l.id === 'star')
  assert.ok(wall && turn && star)
  const forward: Rule = { when: { id: 'always' }, do: [{ id: 'forward' }] }
  const right: Brain = {
    v: 3,
    rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }] }, forward],
  }
  const left: Brain = { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }] }, forward] }
  const starLeft: Brain = {
    v: 3,
    rules: [{ when: { id: 'star', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] }, ...left.rules],
  }
  for (const [l, b] of [[wall, right], [turn, left], [star, starLeft]] as const) {
    const c = challengeOf(l)
    const d = debrief({ brain: b, trace: simulate(c, [b]), robot: 0, challenge: c })
    assert.ok(d.finished, `${l.id}: другая сторона не доезжает`)
    if (l.id === 'star') assert.equal(d.stars, 1)
  }
})
