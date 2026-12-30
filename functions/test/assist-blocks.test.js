import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blocks } from '../assist/modules/blocks.js'
import { answerAsk } from '../assist-worker.js'

/**
 * Бип в редакторе кубиков со стороны воркера: каталог Prime, смысловая
 * проверка вызовов (порт, палитра задания, обёртки), палец, письмо для
 * урока и для школы кода.
 */

const SNAP = {
  place: 'lesson',
  hardware: 'spike',
  nodes: [
    { id: 'm1', type: 'robolab_motor_speed', fields: { PORT: 'ANY', SPEED: 10 }, attached: true, inLoop: false, last: false, depth: 0 },
    { id: 'm2', type: 'robolab_motor_for', fields: { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, attached: true, inLoop: false, last: true, depth: 0 },
  ],
  program: '[s1] запустить программу\n  [m1] скорость мотора PORT=ANY (любой) SPEED=10\n  [m2] крутить PORT=ANY (любой) DIRECTION=FORWARD (вперёд) SECONDS=2',
  ids: ['s1', 'm1', 'm2'],
  types: { s1: 'robolab_start', m1: 'robolab_motor_speed', m2: 'robolab_motor_for' },
  palette: null,
  lesson: { goal: 'Вагонетка едет вверх', steps: [] },
  hub: { connected: true, battery: 80, ports: [{ port: 'A', name: 'мотор' }] },
  sim: null,
  runs: 1,
  secondsHere: 60,
  log: ['программа закончилась'],
}

test('каталог знает оба хаба: Prime с портом, кнопкой, цветом, экраном; WeDo с лампочкой', () => {
  const sys = blocks.system()
  assert.match(sys, /КАТАЛОГ КУБИКОВ — SPIKE PRIME/)
  assert.match(sys, /PORT: один из ANY/)
  assert.match(sys, /robolab_if_force/)
  assert.match(sys, /robolab_if_color/)
  assert.match(sys, /robolab_screen/)
  assert.match(sys, /шесть портов/)
  assert.match(sys, /КАТАЛОГ КУБИКОВ — WEDO 2.0/)
  assert.match(sys, /robolab_led/)
  assert.match(sys, /ДВА порта, 1 и 2/)
})

test('WeDo: у мотора нет порта, лампочка есть, экрана нет; письмо называет хаб', () => {
  const wedo = { ...SNAP, hardware: 'wedo' }
  assert.ok(blocks.checkCalls([{ tool: 'set_field', args: { block: 'm2', field: 'PORT', value: '1' } }], wedo).some((e) => e.includes('нет поля PORT')))
  assert.deepEqual(blocks.checkCalls([{ tool: 'insert_after', args: { block: 'm2', type: 'robolab_led', fields: { COLOR: '9' } } }], wedo), [])
  assert.ok(blocks.checkCalls([{ tool: 'insert_after', args: { block: 'm2', type: 'robolab_screen' } }], wedo).some((e) => e.includes('каталоге')))
  assert.equal(blocks.focusOk('palette-robolab_led', wedo), 'palette-robolab_led')
  assert.equal(blocks.focusOk('palette-robolab_led', SNAP), null)
  const m = blocks.message({ mode: 'hint', prompt: 'Почему не едет?', snapshot: wedo, history: [] })
  assert.match(m, /ХАБ: WeDo 2.0/)
  assert.match(blocks.message({ mode: 'hint', prompt: 'x', snapshot: SNAP, history: [] }), /ХАБ: SPIKE Prime/)
})

test('смысл вызовов: порт, границы, палитра задания, обёртка', () => {
  assert.deepEqual(blocks.checkCalls([{ tool: 'set_field', args: { block: 'm1', field: 'SPEED', value: 60 } }], SNAP), [])
  assert.deepEqual(blocks.checkCalls([{ tool: 'set_field', args: { block: 'm2', field: 'PORT', value: 'B' } }], SNAP), [])
  assert.ok(blocks.checkCalls([{ tool: 'set_field', args: { block: 'm2', field: 'PORT', value: 'G' } }], SNAP).some((e) => e.includes('вариантов')))
  assert.ok(blocks.checkCalls([{ tool: 'set_field', args: { block: 'm1', field: 'SPEED', value: 500 } }], SNAP).some((e) => e.includes('больше')))
  assert.deepEqual(blocks.checkCalls([{ tool: 'wrap_in', args: { block: 'm2', type: 'robolab_if_color', fields: { COLOR: 'красный' } } }], SNAP), [])
  assert.ok(blocks.checkCalls([{ tool: 'wrap_in', args: { block: 'm2', type: 'robolab_wait' } }], SNAP).some((e) => e.includes('обёртка')))
  assert.ok(blocks.checkCalls([{ tool: 'insert_after', args: { block: 'm9', type: 'robolab_wait' } }], SNAP).some((e) => e.includes('нет в снимке')))

  const narrow = { ...SNAP, palette: ['robolab_motor_for', 'robolab_wait'] }
  assert.ok(blocks.checkCalls([{ tool: 'insert_after', args: { block: 'm2', type: 'robolab_screen' } }], narrow).some((e) => e.includes('палитре')))
  assert.deepEqual(blocks.checkCalls([{ tool: 'insert_after', args: { block: 'm2', type: 'robolab_wait', fields: { SECONDS: 2 } } }], narrow), [])
})

test('палец: кубик из снимка, палитра, кнопки по месту', () => {
  assert.equal(blocks.focusOk('m1', SNAP), 'm1')
  assert.equal(blocks.focusOk('zz', SNAP), null)
  assert.equal(blocks.focusOk('palette-robolab_forever', SNAP), 'palette-robolab_forever')
  assert.equal(blocks.focusOk('palette-robolab_nope', SNAP), null)
  assert.equal(blocks.focusOk('connect', SNAP), 'connect')
  assert.equal(blocks.focusOk('hand', SNAP), null, 'ладони в уроке нет')
  const school = { ...SNAP, place: 'school', hub: null }
  assert.equal(blocks.focusOk('connect', school), null, 'кружка хаба в школе нет')
  assert.equal(blocks.focusOk('hand', school), 'hand')
})

test('письмо: урок с хабом и школа кода с отчётом динозавра', () => {
  const lesson = blocks.message({ mode: 'fix', prompt: 'Почему не едет?', snapshot: SNAP, history: [] })
  assert.match(lesson, /МЕСТО: урок/)
  assert.match(lesson, /ХАБ: подключён/)
  assert.match(lesson, /порт A: мотор/)
  assert.match(lesson, /СТУПЕНЬ 3/)

  const school = blocks.message({
    mode: 'hint',
    prompt: 'Почему не идёт?',
    snapshot: { ...SNAP, place: 'school', hub: null, sim: { outcome: 'stopped', seconds: 4, distance: 2.5, reached: null, bumps: 1, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 } },
    history: [],
  })
  assert.match(school, /МЕСТО: школа кода/)
  assert.match(school, /ОТЧЁТ ПРОГОНА НА ДИНОЗАВРЕ/)
  assert.match(school, /упирался в ладонь 1 раз/)
  assert.doesNotMatch(school, /ХАБ: /)
})

test('мусор лёгкой модели вычищается: пустые правки, повторы, обёртка поверх петли, потолок', () => {
  const inLoop = { ...SNAP, nodes: [...SNAP.nodes, { id: 'i1', type: 'robolab_if_tilt', fields: { TILT: 'FORWARD' }, attached: true, inLoop: true, last: true, depth: 1 }] }
  const out = blocks.normalizeCalls([
    { tool: 'set_field', args: { block: 'm1', field: 'SPEED', value: 60 } },
    { tool: 'set_field', args: { block: 'm2', field: 'PORT', value: 'ANY' } },
    { tool: 'set_field', args: { block: 'm2', field: 'DIRECTION', value: 'FORWARD' } },
    { tool: 'wrap_in', args: { block: 'i1', type: 'robolab_forever' } },
    { tool: 'insert_after', args: { block: 'm2', type: 'robolab_wait' } },
    { tool: 'insert_after', args: { block: 'm2', type: 'robolab_wait' } },
    { tool: 'insert_after', args: { block: 'm2', type: 'robolab_sound' } },
    { tool: 'insert_after', args: { block: 'm2', type: 'robolab_screen' } },
  ], inLoop)
  assert.deepEqual(out.map((c) => `${c.tool}:${c.args.field ?? c.args.type}`), ['set_field:SPEED', 'insert_after:robolab_wait', 'insert_after:robolab_sound'])
  const twice = blocks.normalizeCalls([
    { tool: 'insert_into', args: { block: 'i1', type: 'robolab_motor_on', fields: { STATE: 'OFF' } } },
    { tool: 'insert_after', args: { block: 'i1', type: 'robolab_motor_on', fields: { STATE: 'OFF' } } },
  ], inLoop)
  assert.equal(twice.length, 1, 'один новый кубик каждого типа за ответ')
})

test('письмо: род вопроса первым, разбор программы точными фактами, ответ разбора вместо модели', () => {
  const howto = blocks.message({ mode: 'hint', prompt: 'как сделать чтобы пищал когда близко', snapshot: SNAP, history: [] })
  assert.match(howto, /^УЧЕБНЫЙ ВОПРОС/)
  const why = blocks.message({ mode: 'explain', prompt: 'Почему не едет?', snapshot: SNAP, history: [] })
  assert.match(why, /^СТУПЕНЬ 2/)
  assert.match(why, /ЧТО ВИДНО ПО ПРОГРАММЕ/)
  assert.match(why, /меньше 15/)
  assert.match(why, /"tool":"set_field"/)
  const fb = blocks.fallback({ snapshot: SNAP, prompt: 'Почему не едет?', mode: 'fix' })
  assert.equal(fb?.calls?.[0]?.tool, 'set_field')
  assert.equal(fb?.calls?.[0]?.args?.value, 60)
  assert.equal(blocks.fallback({ snapshot: { ...SNAP, nodes: undefined }, prompt: 'x', mode: 'fix' }), null, 'старый клиент без nodes — разбора нет')
})

test('новый кубик мотора без полей чинится по словам: «выключить» — STATE=OFF', () => {
  const out = blocks.normalizeCalls([{ tool: 'insert_into', args: { block: 'i1', type: 'robolab_motor_on' } }], SNAP, 'Положим внутрь выключение мотора?')
  assert.deepEqual(out[0].args.fields, { STATE: 'OFF' })
  const keep = blocks.normalizeCalls([{ tool: 'insert_into', args: { block: 'i1', type: 'robolab_motor_on', fields: { STATE: 'ON' } } }], SNAP, 'выключить')
  assert.deepEqual(keep[0].args.fields, { STATE: 'ON' }, 'явное поле не трогаем')
})

/** Школа кода: один «крутить 2 секунды», динозавр не дошёл до пальмы. */
const SHORT = {
  place: 'school',
  hardware: 'spike',
  program: '[s1] запустить программу\n[m1] крутить секунд PORT=ANY DIRECTION=FORWARD SECONDS=2',
  ids: ['s1', 'm1'],
  types: { s1: 'robolab_start', m1: 'robolab_motor_for' },
  nodes: [{ id: 'm1', type: 'robolab_motor_for', fields: { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, attached: true, inLoop: false, last: true, depth: 0 }],
  palette: ['robolab_motor_for'],
  lesson: { goal: 'Доведи зауропода до пальмы', steps: [] },
  hub: null,
  sim: { outcome: 'ended', seconds: 2, distance: 1, reached: false, bumps: 0, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 },
  runs: 1,
  secondsHere: 60,
  log: [],
}

async function withModel(reply, fn) {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: { name: 'reply', arguments: JSON.stringify(reply) } }] } }],
      usage: { prompt_tokens: 100, completion_tokens: 10 },
    }),
  })
  try {
    return await fn()
  } finally {
    globalThis.fetch = realFetch
  }
}

const ask = (mode, prompt) => answerAsk(
  { moduleId: 'blocks', moduleVersion: blocks.version, mode, prompt, snapshot: SHORT, history: [] },
  { keys: { openrouter: 'x' }, provider: 'openrouter' },
)

test('воркер: модель пообещала правку без правки — отвечает разбор, а не неправда', async () => {
  const out = await withModel({ say: 'Хорошо, поставлю сто секунд.agro_robot', focus: 'm1' }, () => ask('hint', 'поставь 100 секунд'))
  assert.deepEqual(out.calls, [])
  assert.doesNotMatch(out.say, /поставлю|agro_robot/)
  assert.match(out.say, /секунд/)
  assert.equal(out.claimed, undefined, 'служебное поле ребёнку не уходит')

  const past = await withModel({ say: 'Смотри, я прикрепила кубик. Динозавр поехал.' }, () => ask('explain', 'сделай чтобы он полетел'))
  assert.doesNotMatch(past.say, /прикрепил|поехал/)
})

test('воркер: на «починить» обещание без вызова заменяется правкой разбора', async () => {
  const out = await withModel({ say: 'Поставлю шестьдесят!' }, () => ask('fix', 'почини'))
  assert.deepEqual(out.calls, [{ tool: 'set_field', args: { block: 'm1', field: 'SECONDS', value: 4 } }])
  assert.match(out.say, /Поставить 4\?/)
})

test('письмо: расстроенному — без правки, набор букв — переспросить', () => {
  assert.match(blocks.message({ mode: 'fix', prompt: 'я тупой ничего не получается', snapshot: SHORT, history: [] }), /РАССТРОЕН/)
  assert.match(blocks.message({ mode: 'hint', prompt: 'asdfghjkl', snapshot: SHORT, history: [] }), /НЕПОНЯТНЫЙ НАБОР/)
})
