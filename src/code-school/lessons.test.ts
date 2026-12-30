import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LESSONS, isAsk, isDone, isRun, isSay, type Lesson, type RunStep } from './lessons.ts'
import { flat, toWorkspace, type Prog } from './prog.ts'
import { World, runProgram, virtualClock, type Report } from './sim.ts'

/**
 * Занятия школы кода проверяются симулятором, а не глазами: первый прогон
 * должен кончаться ровно той бедой, которую обещает сценарий, а «Покажи» на
 * каждом шаге — приводить к победе. Иначе Бип обещает одно, а динозавр
 * делает другое.
 */

/** Прогон программы на виртуальных часах с подсказками сценария. */
async function run(lesson: Lesson, step: RunStep, prog: Prog): Promise<Report> {
  const world = new World({ goal: lesson.goalAt?.at, cues: step.cues, limit: step.limit ?? 30 })
  const controller = new AbortController()
  return runProgram(prog, { world, clock: virtualClock(world), signal: controller.signal })
}

test('занятия не повторяются, кубики — из палитры, «пройдено» ровно одно', () => {
  const ids = new Set(LESSONS.map((l) => l.id))
  assert.equal(ids.size, LESSONS.length)
  for (const l of LESSONS) {
    assert.ok(l.title && l.goal && l.model, l.id)
    assert.ok(!l.palette.includes('robolab_start'), `${l.id}: «запустить» уже на холсте, в палитре ему не место`)
    const wins = l.steps.filter(isDone)
    assert.equal(wins.length, 1, `${l.id}: ровно одно «пройдено»`)
    assert.equal(wins[0]?.id, 'win', l.id)
    const allowed = new Set(l.palette)
    const check = (prog: Prog, where: string): void => {
      for (const b of flat(prog)) assert.ok(allowed.has(b.type), `${l.id}: ${where} — кубика «${b.type}» нет в палитре`)
    }
    check(l.start, 'старт')
    for (const s of l.steps) {
      if (isAsk(s) && s.show) check(s.show, `«Покажи» на «${s.ask}»`)
      if (isRun(s)) assert.ok(s.stay, `${l.id}: у прогона нет «stay»`)
    }
    // Мастерская из программы собирается, и «запустить» в ней один.
    const ws = toWorkspace(l.start) as { blocks: { blocks: { type: string }[] } }
    assert.equal(ws.blocks.blocks.length, 1)
    assert.equal(ws.blocks.blocks[0]?.type, 'robolab_start')
  }
})

/**
 * Ребёнок, который на каждом шаге жмёт «Покажи», обязан дойти до победы.
 * Прогоны считаются симулятором по-настоящему, с ладонью и наклоном по
 * сценарию.
 */
for (const l of LESSONS) {
  test(`занятие «${l.title}»: «Покажи» на каждом шаге ведёт к победе`, async () => {
    let prog = l.start
    let i = 0
    const visited: string[] = []
    for (let guard = 0; guard < 40; guard++) {
      const step = l.steps[i]
      assert.ok(step, `${l.id}: шаг ${i} за концом сценария`)
      visited.push(step.id ?? String(i))
      if (isDone(step)) return
      if (isSay(step)) {
        i++
        continue
      }
      if (isAsk(step)) {
        if (!step.check(prog)) {
          assert.ok(step.show, `${l.id}: шаг «${step.ask}» нечем сделать за ребёнка`)
          prog = step.show
          assert.ok(step.check(prog), `${l.id}: после «Покажи» шаг «${step.ask}» не засчитан`)
        }
        i++
        continue
      }
      const r = await run(l, step, prog)
      assert.notEqual(r.outcome, 'error', `${l.id}: прогон упал: ${r.error}`)
      const to = step.route(r)
      assert.ok(to, `${l.id}: прогон «${step.run}» с программой ${JSON.stringify(prog)} никуда не ведёт (${JSON.stringify(r)})`)
      const j = l.steps.findIndex((s) => s.id === to)
      assert.ok(j >= 0, `${l.id}: шага «${to}» нет`)
      i = j
    }
    assert.fail(`${l.id}: сценарий зациклился: ${visited.join(' → ')}`)
  })
}

test('первый прогон каждого занятия кончается обещанной бедой', async () => {
  const expect: Record<string, string> = { far: 'short', speed: 'slow', forever: 'short', eyes: 'bump' }
  for (const l of LESSONS) {
    const want = expect[l.id]
    if (!want) continue
    const first = l.steps.find(isRun)
    assert.ok(first, l.id)
    const r = await run(l, first, l.start)
    assert.equal(first.route(r), want, `${l.id}: первый прогон ведёт не туда (${JSON.stringify(r)})`)
  }
})

test('«Покажи» до беды — не победа: с готовым ответом беда не наступает', async () => {
  // Стегозавр с двумя «если» не бьётся в ладонь и встаёт за секунду.
  const eyes = LESSONS.find((l) => l.id === 'eyes')
  assert.ok(eyes)
  const first = eyes.steps.find(isRun)
  const fix = eyes.steps.filter(isAsk).at(-1)?.show
  assert.ok(first && fix)
  const r = await run(eyes, first, fix)
  assert.equal(r.bumps, 0)
  assert.equal(first.route(r), 'win')
})

test('мир: бум и остановка по ладони считаются как обещано', () => {
  const w = new World()
  w.setPower(60)
  w.advance(1)
  w.setHand(true)
  w.advance(0.3)
  assert.equal(w.report.bumps, 0, 'треть секунды — ещё не бум')
  w.advance(0.4)
  assert.equal(w.report.bumps, 1)
  w.advance(2)
  assert.equal(w.report.bumps, 1, 'одна ладонь — один бум')
  w.setHand(false)
  w.advance(0.1)
  w.setHand(true)
  w.setPower(0)
  assert.equal(w.report.stopsAtHand, 1)
  w.setHand(false)
  w.advance(0.2)
  w.setPower(60)
  assert.equal(w.report.resumes, 1)
  assert.ok(w.report.forwardSec > 3.5)
})
