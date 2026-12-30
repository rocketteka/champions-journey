import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from '../assist/modules/build.js'
import { answerAsk } from '../assist-worker.js'

/** Бип на сборке со стороны воркера: письмо, без действий, палец по виду сборки. */

const SNAP = {
  place: 'build',
  mode: 'pictures',
  lesson: { id: 'mine-railway', title: 'Шахтная железная дорога' },
  step: { n: 7, total: 43, hint: 'Проверь, что балки одной длины', parts: [{ name: '2x16', qty: 2 }], partsKnown: true, canShowPlaced: true, hasAlt: false, showingPlaced: false },
  secondsOnStep: 90,
  stepsSeen: 6,
}

test('письмо: урок, шаг, детали, подсказка; действий нет', () => {
  const m = build.message({ mode: 'fix', prompt: 'Какие детали?', snapshot: SNAP, history: [] })
  assert.match(m, /ШАГ 7 ИЗ 43/)
  assert.match(m, /2 детали «2x16»/)
  assert.match(m, /Проверь, что балки/)
  assert.match(m, /КАРТИНКАМИ/)
  assert.match(build.system(), /ПРИЁМЫ СБОРКИ/)
  assert.deepEqual(build.tools, [])
  assert.deepEqual(build.checkCalls([]), [])
  assert.ok(build.checkCalls([{ tool: 'x', args: {} }]).length > 0)
})

test('палец: по виду сборки', () => {
  assert.equal(build.focusOk('parts', SNAP), 'parts')
  assert.equal(build.focusOk('rotate', SNAP), null, 'второго ракурса на шаге нет')
  assert.equal(build.focusOk('model', SNAP), null)
  const model = { ...SNAP, mode: 'model' }
  assert.equal(build.focusOk('model', model), 'model')
  assert.equal(build.focusOk('grid', model), null)
  assert.equal(build.focusOk('nope', SNAP), null)
})

test('воркер: ответ модели без вызовов проходит, палец на выноску', async () => {
  const realFetch = globalThis.fetch
  let body = null
  globalThis.fetch = async (_url, init) => {
    body = JSON.parse(init.body)
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: { name: 'reply', arguments: JSON.stringify({ say: 'Возьми две длинные балки.', focus: 'callout' }) } }] } }],
        usage: { prompt_tokens: 100, completion_tokens: 10 },
      }),
    }
  }
  try {
    const out = await answerAsk(
      { moduleId: 'build', moduleVersion: build.version, mode: 'fix', prompt: 'Какие детали?', snapshot: SNAP, history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    assert.equal(out.say, 'Возьми две длинные балки.')
    assert.equal(out.focus, 'callout')
    assert.deepEqual(out.calls, [])
    // Схема ответа без поля calls: действий у модуля нет.
    const schema = body.tools[0].function.parameters
    assert.equal(schema.properties.calls, undefined)
  } finally {
    globalThis.fetch = realFetch
  }
})
