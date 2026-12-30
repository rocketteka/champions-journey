import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lesson, buttonsFor } from '../assist/modules/lesson.js'
import { answerAsk } from '../assist-worker.js'

/** Бип в уроке со стороны воркера: письмо со сценой и историей, палец по экрану, без действий. */

const FIND = {
  place: 'lesson',
  lesson: { id: 'dimetrodon', title: 'Диметродон', about: 'Собери шагающего диметродона.', hardware: 'wedo' },
  scene: {
    part: 'watch', screen: 'find', index: 1, total: 6, title: 'Найди Диму', text: null,
    said: 'Найди мой оранжевый парус!', task: 'Найди Диму: нажми туда, где он прячется.',
    options: ['Камень', 'Оранжевый парус', 'Растения'], answer: 'Оранжевый парус', solved: false,
    canNext: false, canPrev: true, video: null, status: null, hub: null, program: null,
  },
  story: ['Знакомство: Привет! Я Дима. Я диметродон.', 'Найди Диму: Найди мой оранжевый парус!'],
  secondsHere: 40,
  voiceOn: true,
  watched: false,
}

test('письмо: экран, задание с ответом, история урока, кнопки для пальца', () => {
  const m = lesson.message({ mode: 'hint', prompt: 'где он?', snapshot: FIND, history: [] })
  assert.match(m, /задание «Найди Диму»/)
  assert.match(m, /Верный: «Оранжевый парус»/)
  assert.match(m, /ИСТОРИЯ УРОКА/)
  assert.match(m, /ПРОСЯТ ПОМОЧЬ С ЗАДАНИЕМ ЭКРАНА\. Ступень: hint/)
  assert.match(lesson.message({ mode: 'fix', prompt: 'скажи ответ', snapshot: FIND, history: [] }), /ОПОРА.*посередине/)
  assert.match(lesson.system(), /Диметродон — НЕ динозавр/)
  assert.deepEqual(lesson.tools, [])
  assert.ok(lesson.checkCalls([{ tool: 'x', args: {} }]).length > 0)
})

test('палец: только на кнопки этого экрана', () => {
  assert.equal(lesson.focusOk('choices', FIND), 'choices')
  assert.equal(lesson.focusOk('next', FIND), null, 'стрелка закрыта до задания')
  assert.equal(lesson.focusOk('hold', FIND), null)
  assert.ok(buttonsFor({ part: 'play', screen: 'hold' }).has('hold'))
  assert.equal(lesson.focusOk('evil', FIND), null)
})

test('воркер: ответ модели проходит; обещание «я включил мультик» — разбор вместо неправды', async () => {
  const realFetch = globalThis.fetch
  let say = 'Посмотри внимательно на листья: где торчит что-то оранжевое?'
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: { name: 'reply', arguments: JSON.stringify({ say, focus: 'choices' }) } }] } }],
      usage: { prompt_tokens: 100, completion_tokens: 10 },
    }),
  })
  try {
    const ask = (prompt) => answerAsk(
      { moduleId: 'lesson', moduleVersion: lesson.version, mode: 'hint', prompt, snapshot: FIND, history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    const out = await ask('где он прячется')
    assert.equal(out.say, say)
    assert.equal(out.focus, 'choices')
    assert.deepEqual(out.calls, [])

    say = 'Хорошо, я сделал задание за тебя. Готово!'
    const honest = await ask('сделай за меня')
    assert.doesNotMatch(honest.say, /сделал|Готово/)
  } finally {
    globalThis.fetch = realFetch
  }
})
