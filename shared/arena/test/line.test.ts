import { test } from 'node:test'
import assert from 'node:assert/strict'
import { simulate } from '../core/simulate.ts'
import { challengeById } from '../challenges.ts'
import { debrief } from '../hints.ts'
import { line } from '../disciplines/index.ts'
import { challengeFor } from '../gen.ts'
import { AROUND_LEFT, LINER } from './brains.ts'
import type { Brain } from '../core/types.ts'

/**
 * Линия: робот по линии собирается из трёх датчиков, а не вызывается блоком.
 * «Всегда вперёд» на ломаной съезжает, датчики сбоку возвращают на линию,
 * разрыв проезжается прямо и съездом не считается.
 */

const b = (rules: Brain['rules']): Brain => ({ v: 3, rules })
const FORWARD = b([{ when: { id: 'always' }, do: [{ id: 'forward' }] }])

test('линия песочницы: три датчика проходят без съездов, «всегда вперёд» — нет', () => {
  const c = challengeById('line')!
  const t = simulate(c, [LINER, FORWARD])
  const good = t.outcome.measures[0]!
  assert.equal(good.finished, 1)
  assert.equal(good.off, 0)
  assert.equal(good.bumps, 0)
  const bad = t.outcome.measures[1]!
  assert.equal(bad.finished, 0)
  // Прямая от старта пересекает второй отрезок линии: два съезда, а не шаги вне линии.
  assert.equal(bad.off, 2, 'съезд считается один раз на съезд, а не на каждый шаг')
  assert.ok(t.events.some((e) => e.kind === 'off' && e.robot === 1))
  assert.ok(!t.events.some((e) => e.kind === 'off' && e.robot === 0))
  // В наборе линии есть датчик линии и стены, а «взять» и звезды нет.
  assert.ok(!line.blocks.includes('take') && !line.blocks.includes('star'))
  for (const id of ['line', 'wall', 'free', 'turn', 'forward'] as const) assert.ok(line.blocks.includes(id), id)
})

test('линия: разрыв проезжается прямо и съездом не считается, столбик объезжается', () => {
  const c = challengeById('line')!
  // Ряд: старт, три клетки линии, разрыв, две клетки линии, финиш.
  const gap = { ...c, map: ['#########', '#S---.--F', '#########'] }
  const t = simulate(gap, [LINER])
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.equal(t.outcome.measures[0]!.off, 0)

  const pillar = { ...c, map: ['#########', '#.......#', '#S---#--F', '#.......#', '#########'] }
  const blind = simulate(pillar, [LINER]).outcome.measures[0]!
  assert.equal(blind.finished, 0)
  assert.ok(blind.bumps >= 1)
  const smart: Brain = b([{ when: { id: 'wall', arg: 'ahead' }, do: [...AROUND_LEFT] }, ...LINER.rules])
  const m = simulate(pillar, [smart]).outcome.measures[0]!
  assert.equal(m.finished, 1)
  assert.equal(m.bumps, 0)
  assert.equal(m.off, 1, 'объезд — один съезд с линии')
})

/**
 * Порядок трёх правил ребёнку неочевиден, и раньше он решал всё: пока
 * датчик сбоку видел клетку, с которой робот только что съехал, «слева
 * линия — налево» выше «впереди линия — вперёд» вертело робота на первом
 * же углу до конца времени. Теперь любой из шести порядков доезжает.
 */
test('линия: робот по линии доезжает при любом порядке трёх правил', () => {
  const c = challengeById('line')!
  const rules: Record<string, Brain['rules'][number]> = {
    a: { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
    l: { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] },
    r: { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] },
  }
  const always = { when: { id: 'always' }, do: [{ id: 'forward' }] } as const
  for (const order of ['alr', 'arl', 'lar', 'ral', 'lra', 'rla']) {
    for (const tail of [[always], []]) {
      const brain = b([...[...order].map((k) => rules[k]!), ...tail])
      const m = simulate(c, [brain]).outcome.measures[0]!
      assert.equal(m.finished, 1, `порядок ${order}${tail.length ? ' + всегда' : ''}`)
      assert.equal(m.off, 0, `порядок ${order}: съезды`)
    }
  }
})

test('линия: свой след датчик сбоку не видит, а датчик впереди видит', () => {
  const c = challengeById('line')!
  // Угол: линия идёт на восток и уходит вниз. Робот встал на угол, приехав с запада.
  const corner = { ...c, map: ['####', '#S-#', '#.-#', '#.F#'] }
  const onlyRight = b([
    { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] },
    { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
  ])
  const m = simulate(corner, [onlyRight]).outcome.measures[0]!
  // На углу «справа линия» ведёт вниз, а клетка слева-сзади — след, и второй раз не повернёт.
  assert.equal(m.finished, 1, 'на углу робот повернул один раз, а не завертелся')

  // Развернуться и поехать назад по линии можно: впереди след виден как линия.
  const back = b([
    { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'around' }] },
    { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
  ])
  const t = simulate({ ...c, map: ['#####', '#S--#', '#####'] }, [back])
  const last = t.frames[t.frames.length - 1]?.robots[0]
  assert.equal(last?.x, 1, 'развернулся у стены и вернулся на старт по линии')
})

test('линия: разбор называет вертушку и не молчит про неё', () => {
  const c = challengeById('line')!
  // «Подо мной линия — повернуть»: робот встал на линию и вертится на ней, никуда не едет.
  const spin = b([
    { when: { id: 'line', arg: 'under' }, do: [{ id: 'turn', arg: 'left' }] },
    { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
  ])
  const d = debrief({ brain: spin, trace: simulate(c, [spin]), robot: 0, challenge: c })
  assert.equal(d.finished, false)
  assert.ok(d.hint?.text.includes('крутится на месте'), d.hint?.text ?? '(нет подсказки)')
})

test('линия: подсказки доводят с пустого мозга до финиша на всех трёх заданиях', () => {
  for (const id of ['line', 'line-random', 'line-hard'] as const) {
    for (const who of ['аня', 'борис', 'вера']) {
      const c = challengeFor(challengeById(id)!, who)
      let brain: Brain = { v: 3, rules: [] }
      let done = false
      for (let step = 0; step < 8 && !done; step++) {
        const d = debrief({ brain, trace: simulate(c, [brain]), robot: 0, challenge: c })
        if (d.finished) {
          done = true
          break
        }
        const rule = d.hint?.addRule
        assert.ok(rule, `${id}/${who}: разбор без правила — «${d.hint?.text ?? ''}»`)
        brain = { v: 3, rules: [rule, ...brain.rules] }
      }
      assert.ok(done, `${id}/${who}: по подсказкам до финиша не дошли`)
    }
  }
})

test('линия: разбор подсказывает датчик, которого не хватает', () => {
  const c = challengeById('line')!
  const d = debrief({ brain: FORWARD, trace: simulate(c, [FORWARD]), robot: 0, challenge: c })
  assert.equal(d.discipline, 'line')
  assert.equal(d.off, 2)
  assert.equal(d.stat.kind, 'off')
  assert.equal(d.keyEvent?.kind, 'off')
  assert.equal(d.hint?.addRule?.when.id, 'line')
  // Первый поворот этой линии — направо; сторону подсказка выбирает прогоном.
  assert.equal(d.hint?.addRule?.when.arg, 'right')
  // Есть «слева» — просят «справа».
  const half = b([
    { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
    { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ])
  const h = debrief({ brain: half, trace: simulate(c, [half]), robot: 0, challenge: c })
  assert.equal(h.hint?.addRule?.when.arg, 'right')
  const ok = debrief({ brain: LINER, trace: simulate(c, [LINER]), robot: 0, challenge: c })
  assert.equal(ok.finished, true)
  assert.ok(ok.hint === null || !ok.hint.text.includes('съехал'), ok.hint?.text ?? '')
})
