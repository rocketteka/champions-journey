import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directAnswer, localAnswer, partsText, suggestAsks, type BuildSnapshot } from './build-local.ts'

/** Бип на сборке без модели: детали шага словами, вопросы про экран и беды, готовые вопросы. */

function snap(extra: Partial<BuildSnapshot['step']> = {}, mode: BuildSnapshot['mode'] = 'pictures'): BuildSnapshot {
  return {
    place: 'build',
    mode,
    lesson: { id: 'mine-railway', title: 'Шахтная железная дорога' },
    step: {
      n: 7, total: 43, hint: null,
      parts: [{ name: '2x16', qty: 2 }, { qty: 1 }],
      partsKnown: true, canShowPlaced: true, hasAlt: false, showingPlaced: false,
      ...extra,
    },
    secondsOnStep: 40,
    stepsSeen: 6,
  }
}

test('детали шага словами: с числами, без чисел, без деталей', () => {
  assert.equal(partsText(snap()), 'Возьми 2 детали 2x16 и 1 деталь.')
  assert.match(partsText(snap({ partsKnown: false })), /по стрелкам/)
  assert.match(partsText(snap({ parts: [] })), /новых деталей нет/)
})

test('прямой ответ: детали, куда ставить, не подходит, дальше — с пальцем', () => {
  const s = snap()
  assert.match(directAnswer(s, 'какие детали взять?')?.say ?? '', /2x16/)
  assert.equal(directAnswer(s, 'какие детали взять?')?.focus, 'callout')
  assert.equal(directAnswer(s, 'куда ставить деталь')?.focus, 'parts')
  assert.match(directAnswer(s, 'деталь не подходит')?.say ?? '', /Переверни/)
  assert.equal(directAnswer(s, 'что дальше')?.focus, 'next')
  assert.match(directAnswer(s, 'сколько шагов осталось')?.say ?? '', /7 из 43/)
  assert.equal(directAnswer(s, 'а почему небо синее'), null)

  // Живая модель: место показывает мигание, а не чемоданчик.
  const m = snap({}, 'model')
  assert.match(directAnswer(m, 'куда ставить')?.say ?? '', /жёлтым/)
  assert.equal(directAnswer(m, 'куда ставить')?.focus, 'model')
  // Ракурса у картинки нет — Бип честно говорит, что делать вместо него.
  assert.match(directAnswer(s, 'посмотреть с другой стороны')?.say ?? '', /только один ракурс/)
  assert.equal(directAnswer(s, 'посмотреть с другой стороны')?.focus, null)
})

test('ответ без модели: шаг словами, «не понимаю» — детали и место', () => {
  const s = snap()
  assert.match(localAnswer(s, 'что-то непонятное', 'hint')?.say ?? '', /Шаг 7 из 43/)
  assert.match(localAnswer(s, 'не понимаю', 'hint')?.say ?? '', /2x16.*чемоданчик/s)
  assert.match(localAnswer(s, 'привет', 'hint')?.say ?? '', /Бип/)
})

test('готовые вопросы — по шагу, не больше четырёх', () => {
  assert.deepEqual(suggestAsks(snap({ n: 1 })), ['Что мы собираем?', 'Какие детали взять?', 'Куда ставить деталь?', 'Деталь не подходит'])
  assert.ok(suggestAsks(snap({ n: 43 })).includes('Что дальше?'))
  assert.ok(suggestAsks(snap({ parts: [] })).includes('Что проверить?'))
})
