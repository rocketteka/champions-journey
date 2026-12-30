import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  DEAD_ZONE, GOOD_SPEED, classify, directAnswer, isGibberish, localAnswer, suggestAsks, troubles,
  type BlocksSnapshot, type CatalogBlock, type Node,
} from '../local.ts'

/**
 * Бип в редакторе кубиков без модели: род вопроса, ответы про экран и
 * кубики, разбор программы по устройству, готовые вопросы. Каталог — тот
 * же JSON, что читает воркер; ни Blockly, ни DOM.
 */

const require = createRequire(import.meta.url)
const CATALOG = (require('../../assist/blocks.catalog.json') as { blocks: CatalogBlock[] }).blocks

const node = (id: string, type: string, fields: Record<string, string | number> = {}, extra: Partial<Node> = {}): Node => ({
  id, type, fields, attached: true, inLoop: false, last: false, depth: 0, ...extra,
})

function snap(nodes: readonly Node[], extra: Partial<BlocksSnapshot> = {}): BlocksSnapshot {
  const ids = ['s1', ...nodes.map((n) => n.id)]
  const types: Record<string, string> = { s1: 'robolab_start' }
  for (const n of nodes) types[n.id] = n.type
  return {
    place: 'lesson',
    hardware: 'spike',
    program: '[s1] запустить программу',
    ids,
    types,
    nodes,
    palette: null,
    lesson: { goal: 'Вагонетка едет вверх', steps: [] },
    hub: { connected: true, battery: 80, ports: [{ port: 'A', name: 'мотор' }, { port: 'B', name: 'датчик расстояния' }] },
    sim: null,
    runs: 2,
    secondsHere: 300,
    log: ['программа закончилась'],
    ...extra,
  }
}

test('каталог — Prime: порт у моторов, кнопка, цвет, экран', () => {
  const motor = CATALOG.find((b) => b.type === 'robolab_motor_on')
  assert.ok(motor?.fields.some((f) => f.name === 'PORT'), 'у мотора есть поле PORT')
  for (const t of ['robolab_if_force', 'robolab_wait_force', 'robolab_if_color', 'robolab_screen']) {
    assert.ok(CATALOG.some((b) => b.type === t), `в каталоге есть ${t}`)
  }
})

test('WeDo: наклон — отдельный датчик, порты 1 и 2, лампочка вместо экрана', () => {
  const WEDO = (require('../../assist/blocks.wedo.catalog.json') as { blocks: CatalogBlock[] }).blocks
  assert.ok(!WEDO.find((b) => b.type === 'robolab_motor_on')?.fields.some((f) => f.name === 'PORT'), 'у WeDo порта на кубике нет')
  assert.ok(WEDO.some((b) => b.type === 'robolab_led'))
  const s = snap(
    [node('i1', 'robolab_if_tilt', { TILT: 'FORWARD' }, { last: true })],
    { hardware: 'wedo', hub: { connected: true, battery: 70, ports: [{ port: 1, name: 'мотор' }] } },
  )
  const t = troubles(s)
  assert.equal(t[0]?.id, 'no-sensor')
  assert.match(t[0]?.explain ?? '', /датчик наклона/)
  assert.match(directAnswer(s, 'какой порт у мотора', WEDO)?.say ?? '', /1 и 2/)
  assert.match(directAnswer(s, 'как включить лампочку', WEDO)?.say ?? '', /цвет лампочки/)
  assert.equal(directAnswer(s, 'что делает показать', WEDO), null, 'экрана на WeDo нет')
  const motor = troubles(snap([node('m1', 'robolab_motor_for', { DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true })], { hardware: 'wedo', log: ['Мотор не воткнут. Вставь его в порт 1 или 2 и запусти снова.'] }))
  assert.match(motor[0]?.explain ?? '', /порт 1 или 2/)
})

test('род вопроса: экран, кубик, почему, как, сделай, не понял, привет', () => {
  assert.equal(classify('как удалить кубик', CATALOG, 'lesson'), 'screen')
  assert.equal(classify('Как подключить хаб?', CATALOG, 'lesson'), 'screen')
  assert.equal(classify('что делает всегда', CATALOG, 'lesson'), 'block')
  assert.equal(classify('что делает скорость мотора?', CATALOG, 'lesson'), 'block')
  assert.equal(classify('Почему не едет?', CATALOG, 'lesson'), 'why')
  assert.equal(classify('почему динозавр не идет', CATALOG, 'school'), 'why')
  assert.equal(classify('как сделать чтобы остановился перед рукой', CATALOG, 'lesson'), 'howto')
  assert.equal(classify('сделай за меня программу', CATALOG, 'lesson'), 'doit')
  assert.equal(classify('не понимаю', CATALOG, 'lesson'), 'stuck')
  assert.equal(classify('привет', CATALOG, 'lesson'), 'greet')
})

test('прямой ответ без модели — только про экран и кубики, с пальцем', () => {
  const s = snap([node('m1', 'robolab_motor_speed', { PORT: 'ANY', SPEED: 60 })])
  const del = directAnswer(s, 'как удалить кубик', CATALOG)
  assert.match(del?.say ?? '', /палитру/)
  const hub = directAnswer(s, 'как подключить хаб', CATALOG)
  assert.equal(hub?.focus, 'connect')
  const speed = directAnswer(s, 'что делает скорость мотора', CATALOG)
  assert.match(speed?.say ?? '', /15/)
  assert.equal(speed?.focus, 'palette-robolab_motor_speed')
  const iff = directAnswer(s, 'что делает если', CATALOG)
  assert.match(iff?.say ?? '', /один раз/)
  assert.equal(directAnswer(s, 'Почему не едет?', CATALOG), null, 'разбор — модели')

  // В школе кода хаба нет — и ответ про него другой.
  const school = snap([], { place: 'school', hub: null })
  assert.match(directAnswer(school, 'где хаб', CATALOG)?.say ?? '', /динозавр/)
  assert.equal(directAnswer(school, 'как запустить', CATALOG)?.focus, 'run')
  // Кубика нет в палитре задания — Бип так и говорит и пальцем не показывает.
  const narrow = snap([], { palette: ['robolab_motor_for'] })
  const off = directAnswer(narrow, 'что делает всегда', CATALOG)
  assert.match(off?.say ?? '', /нет/)
  assert.equal(off?.focus, null)
})

test('разбор программы: хаб, пусто, отдельно, скорость, «если» без «всегда», мотор без паузы', () => {
  assert.equal(troubles(snap([], { hub: { connected: false, battery: null, ports: [] } }))[0]?.id, 'hub')
  assert.equal(troubles(snap([]))[0]?.id, 'empty')
  assert.equal(troubles(snap([node('m1', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { attached: false })]))[0]?.id, 'loose')

  const slow = troubles(snap([
    node('m1', 'robolab_motor_speed', { PORT: 'ANY', SPEED: 10 }),
    node('m2', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true }),
  ]))
  assert.equal(slow[0]?.id, 'slow')
  assert.equal(slow[0]?.calls[0]?.tool, 'set_field')
  assert.equal(slow[0]?.calls[0]?.args.value, GOOD_SPEED)
  assert.ok(Number(10) < DEAD_ZONE)

  const once = troubles(snap([
    node('m1', 'robolab_motor_speed', { PORT: 'ANY', SPEED: 60 }),
    node('i1', 'robolab_if_distance', { DISTANCE: 'NEAR' }, { last: true }),
  ]))
  assert.equal(once[0]?.id, 'if-once')
  assert.deepEqual(once[0]?.calls[0], { tool: 'wrap_in', args: { block: 'i1', type: 'robolab_forever' } })

  const ends = troubles(snap([node('d1', 'robolab_motor_direction', { PORT: 'ANY', DIRECTION: 'FORWARD' }, { last: true })]))
  assert.equal(ends[0]?.id, 'motor-ends')
  assert.equal(ends[0]?.calls[0]?.tool, 'insert_after')

  // «Если» внутри «всегда» — не беда; программа целая — бед нет.
  const fine = troubles(snap([
    node('f1', 'robolab_forever', {}, { last: true }),
    node('i1', 'robolab_if_distance', { DISTANCE: 'NEAR' }, { inLoop: true, depth: 1, last: true }),
  ]))
  assert.deepEqual(fine.map((t) => t.id), [])
})

test('разбор: датчика нет в порту, лог хаба, ни разу не запускал', () => {
  const noSensor = troubles(snap(
    [node('i1', 'robolab_if_force', { FORCE: 'PRESSED' }, { last: true })],
    { hub: { connected: true, battery: 80, ports: [{ port: 'A', name: 'мотор' }] } },
  ))
  assert.equal(noSensor[0]?.id, 'no-sensor')
  assert.match(noSensor[0]?.explain ?? '', /датчик силы/)

  const port = troubles(snap([node('m1', 'robolab_motor_for', { PORT: 'C', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true })], { log: ['В порту C мотора нет. Посмотри, туда ли воткнут провод.'] }))
  assert.equal(port[0]?.id, 'log')
  assert.match(port[0]?.explain ?? '', /порту/)

  const fresh = troubles(snap([node('m1', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true })], { runs: 0 }))
  assert.equal(fresh[0]?.id, 'never-ran')
  assert.equal(fresh[0]?.focus, 'run')
})

test('школа кода: отчёт динозавра — упёрся в ладонь, не дошёл', () => {
  const base = { place: 'school' as const, hub: null, runs: 1 }
  const bump = troubles(snap(
    [node('f1', 'robolab_forever', {}, { last: true }), node('d1', 'robolab_motor_direction', { PORT: 'ANY', DIRECTION: 'FORWARD' }, { inLoop: true, depth: 1, last: true })],
    { ...base, sim: { outcome: 'stopped', seconds: 4, distance: 3, reached: null, bumps: 1, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 } },
  ))
  assert.equal(bump[0]?.id, 'sim-bump')
  assert.equal(bump[0]?.focus, 'palette-robolab_if_distance')

  const short = troubles(snap(
    [node('m1', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 1 }, { last: true })],
    { ...base, sim: { outcome: 'ended', seconds: 1, distance: 0.6, reached: false, bumps: 0, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 } },
  ))
  assert.equal(short[0]?.id, 'sim-short')
  assert.equal(short[0]?.focus, 'm1')
})

test('ответ без модели по ступеням: вопрос → причина → правка', () => {
  const s = snap([
    node('m1', 'robolab_motor_speed', { PORT: 'ANY', SPEED: 10 }),
    node('m2', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true }),
  ])
  const hint = localAnswer(s, 'Почему не едет?', 'hint', CATALOG)
  assert.match(hint?.say ?? '', /\?$/)
  assert.deepEqual(hint?.calls, [])
  assert.equal(hint?.focus, 'm1')
  const explain = localAnswer(s, 'Почему не едет?', 'explain', CATALOG)
  assert.match(explain?.say ?? '', /15/)
  assert.deepEqual(explain?.calls, [])
  const fix = localAnswer(s, 'Почему не едет?', 'fix', CATALOG)
  assert.equal(fix?.calls.length, 1)
  assert.match(fix?.say ?? '', /\?$/, 'правка предлагается вопросом')
  // «Не понимаю» на первой ступени — без загадки.
  assert.match(localAnswer(s, 'не понимаю', 'hint', CATALOG)?.say ?? '', /15/)
  // Про экран и кубики отвечает и без модели.
  assert.match(localAnswer(s, 'как удалить кубик', 'hint', CATALOG)?.say ?? '', /палитру/)
  // Всё в порядке — честно так и говорит.
  const fine = localAnswer(snap([node('m2', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true })]), 'Почему не едет?', 'hint', CATALOG)
  assert.match(fine?.say ?? '', /сложено верно/)
})

test('готовые вопросы — под беду на экране, не больше четырёх', () => {
  const off = suggestAsks(snap([], { hub: { connected: false, battery: null, ports: [] } }))
  assert.equal(off[0], 'Как подключить хаб?')
  assert.ok(off.length <= 4)
  const school = suggestAsks(snap([node('m1', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true })], { place: 'school', hub: null, runs: 0 }))
  assert.equal(school[0], 'Как запустить?')
  assert.ok(school.includes('Почему динозавр не идёт?'))
  const slow = suggestAsks(snap([node('m1', 'robolab_motor_speed', { PORT: 'ANY', SPEED: 5 }, { last: true })]))
  assert.equal(slow[0], 'Почему не едет?')
})

test('набор букв переспрашиваем; эмодзи, казахский и английский — нет', () => {
  for (const q of ['asdfghjkl', 'фывапролд', 'ккккккк', 'qwerty']) assert.ok(isGibberish(q), q)
  for (const q of ['🦖🦖🦖???', 'неге динозавр жүрмейді?', 'why is my dinosaur not moving?', 'почему не едет', 'пачиму ни идет ничево', 'здравствуйте']) {
    assert.ok(!isGibberish(q), q)
  }
  const s = snap([], { place: 'school', hub: null })
  assert.equal(classify('asdfghjkl', CATALOG, 'school'), 'unclear')
  const reply = directAnswer(s, 'asdfghjkl', CATALOG)
  assert.match(reply?.say ?? '', /не понял/)
  assert.deepEqual(reply?.calls, [])
})

test('расстроился: сначала «это нормально», потом причина, без правки даже на «починить»', () => {
  assert.equal(classify('я тупой, у меня никогда ничего не получается', CATALOG, 'school'), 'upset')
  const s = snap([], { place: 'school', hub: null })
  const r = localAnswer(s, 'я тупой, у меня никогда ничего не получается', 'fix', CATALOG)
  assert.match(r?.say ?? '', /^Не получается сразу почти у всех/)
  assert.deepEqual(r?.calls, [])
})

test('не дошёл до цели на одном «крутить N секунд»: точное число секунд и правка', () => {
  const s = snap(
    [node('m1', 'robolab_motor_for', { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, { last: true })],
    { place: 'school', hub: null, sim: { outcome: 'ended', seconds: 2, distance: 1, reached: false, bumps: 0, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 } },
  )
  const t = troubles(s).find((x) => x.id === 'sim-short')
  assert.match(t?.explain ?? '', /2 с.*4/)
  assert.deepEqual(t?.calls, [{ tool: 'set_field', args: { block: 'm1', field: 'SECONDS', value: 4 } }])
  assert.doesNotMatch(localAnswer(s, 'почини', 'fix', CATALOG)?.say ?? '', /шестьдесят|60/)
})

test('школа кода: «полети как птеродактиль» — честно «не умеет», без модели', () => {
  const s = snap([], { place: 'school', hub: null })
  assert.equal(classify('сделай чтобы он полетел как птеродактиль', CATALOG, 'school'), 'impossible')
  assert.match(directAnswer(s, 'сделай чтобы он полетел как птеродактиль', CATALOG)?.say ?? '', /не умеет/)
  assert.notEqual(classify('сделай чтобы он полетел', CATALOG, 'lesson'), 'impossible', 'в уроке птеранодон летает')
  assert.equal(classify('почему он не дошёл до пальмы', CATALOG, 'school'), 'why')
})
