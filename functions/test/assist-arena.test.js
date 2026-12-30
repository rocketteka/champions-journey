import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arena } from '../assist/modules/arena.js'
import { answerAsk } from '../assist-worker.js'
import { SANDBOX_CHALLENGES, arenaSnapshot } from '../shared/arena/index.js'

/**
 * Бип на арене со стороны воркера: смысловая проверка вызовов, палец,
 * прогон правки и второй заход к модели, когда первая правка не годится.
 * Модель подменяется заглушкой `fetch`: проверяется наша обвязка, а не
 * поставщик.
 */

const forest = SANDBOX_CHALLENGES.find((c) => c.id === 'forest')
const FORWARD = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }
const DETOUR = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }]
const DETOUR_R = [{ id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }]
const snap = (brain = FORWARD, watched = true) => arenaSnapshot({ challenge: forest, brain, watched, problems: [] })

test('смысл вызовов: вложенные шаги, шапка внутри проверки, лимит, лишний вариант', () => {
  const s = snap()
  const ok = arena.checkCalls([{
    tool: 'add_rule',
    args: { when: { id: 'wall', arg: 'ahead' }, do: [{ if: { id: 'free', arg: 'left' }, then: DETOUR, else: DETOUR_R }] },
  }], s)
  assert.deepEqual(ok, [])

  const hat = arena.checkCalls([{ tool: 'add_rule', args: { when: { id: 'spike', arg: 'ahead' }, do: [{ if: { id: 'always' }, then: [{ id: 'stop' }] }] } }], s)
  assert.ok(hat.some((e) => e.includes('шапка')), hat.join('; '))

  const same = arena.checkCalls([{ tool: 'move_rule', args: { rule: 0, to: 0 } }], s)
  assert.ok(same.length > 0)

  const foreign = arena.checkCalls([{ tool: 'add_rule', args: { when: { id: 'star', arg: 'under' }, do: [{ id: 'take' }] } }], s)
  assert.ok(foreign.some((e) => e.includes('нет')))

  const when = arena.checkCalls([{ tool: 'set_when', args: { rule: 0, when: { id: 'wall', arg: 'ahead' } } }], s)
  const noSide = arena.checkCalls([{ tool: 'set_when', args: { rule: 0, when: { id: 'wall' } } }], s)
  assert.ok(noSide.some((e) => e.includes('вариант')), 'у датчика сторона обязательна')
  assert.deepEqual(when, [])

  const full = arenaSnapshot({ challenge: { ...forest, limits: { maxRules: 1 } }, brain: FORWARD, watched: true, problems: [] })
  const over = arena.checkCalls([{ tool: 'add_rule', args: { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] } }], full)
  assert.ok(over.some((e) => e.includes('лимит')))
})

test('палец: только на то, что есть на экране', () => {
  const s = snap()
  assert.equal(arena.focusOk('rule-0', s), 'rule-0')
  assert.equal(arena.focusOk('rule-4', s), null)
  assert.equal(arena.focusOk('palette-spike', s), 'palette-spike')
  assert.equal(arena.focusOk('palette-take', s), null)
  assert.equal(arena.focusOk('palette-starter', s), 'palette-starter')
  assert.equal(arena.focusOk('go', s), 'go')
  assert.equal(arena.focusOk('block-7', s), null)
})

test('письмо модели: заезд, ключевой момент, чего нет в задании, вердикт прошлой правки', () => {
  const m = arena.message({ mode: 'fix', prompt: 'Почему не доехал?', snapshot: snap(), history: [] })
  assert.match(m, /ЗАЕЗД \(ребёнок его видел/)
  assert.match(m, /Ключевой момент: .*шипы/)
  assert.match(m, /НЕТ в этом задании: .*take/)
  assert.match(m, /Готовое правило подсказки/)
  const retry = arena.message({ mode: 'fix', prompt: 'x', snapshot: snap(), history: [], verify: 'стало хуже' })
  assert.match(retry, /ПРОВЕРКА ТВОЕЙ ПРОШЛОЙ ПРАВКИ/)
  const fresh = arena.message({ mode: 'hint', prompt: 'x', snapshot: snap(FORWARD, false), history: [] })
  assert.match(fresh, /ещё НЕ запускал/)
  assert.match(arena.system(), /КАК УСТРОЕН ЭКРАН/)
  assert.match(arena.system(), /ЧЕГО НЕ ПРЕДЛАГАТЬ/)
})

/** Ответ OpenRouter с одним вызовом `reply`. */
function openRouterReply(reply) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: { name: 'reply', arguments: JSON.stringify(reply) } }] } }],
      usage: { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 50 } },
    }),
  }
}

test('прогон правки: негодная правка уходит на второй заход, годная получает вердикт', async () => {
  const bodies = []
  const replies = [
    { say: 'Добавить правило про стену сбоку?', calls: [{ tool: 'add_rule', args: { when: { id: 'wall', arg: 'right' }, do: DETOUR } }] },
    { say: 'Добавить правило про шипы наверх?', focus: 'rule-0', calls: [{ tool: 'add_rule', args: { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] } }] },
  ]
  const realFetch = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body))
    return openRouterReply(replies[bodies.length - 1])
  }
  try {
    const out = await answerAsk(
      { moduleId: 'arena', moduleVersion: arena.version, mode: 'fix', prompt: 'Почему не доехал?', snapshot: snap(), history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    assert.equal(bodies.length, 2, 'два захода к модели')
    assert.match(bodies[1].messages[1].content, /ПРОВЕРКА ТВОЕЙ ПРОШЛОЙ ПРАВКИ/)
    assert.equal(out.calls.length, 1)
    assert.equal(out.calls[0].args.when.id, 'spike')
    assert.match(out.verdict ?? '', /Проверил/)
    assert.equal(out.usage.input, 200, 'токены двух заходов сложены')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('прогон правки: две негодные подряд — модель отброшена, правку и слова даёт ядро', async () => {
  const bad = { say: 'Добавить?', calls: [{ tool: 'add_rule', args: { when: { id: 'wall', arg: 'right' }, do: DETOUR } }] }
  const realFetch = globalThis.fetch
  let n = 0
  globalThis.fetch = async () => {
    n++
    return openRouterReply(bad)
  }
  try {
    const out = await answerAsk(
      { moduleId: 'arena', moduleVersion: arena.version, mode: 'fix', prompt: 'Почему не доехал?', snapshot: snap(), history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    assert.equal(n, 2)
    assert.equal(out.calls[0]?.args?.when?.id, 'spike', 'правило подсказки ядра')
    assert.notEqual(out.say, 'Добавить?')
    assert.match(out.say, /шипы/)
    assert.ok(out.dropped >= 1)
    assert.match(out.verdict ?? '', /Проверил/)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('ступень «починить» без подсказки ядра: отброшенная правка остаётся отброшенной', async () => {
  const good = { v: 3, rules: [{ when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }, { when: { id: 'star', arg: 'left' }, do: DETOUR }, { when: { id: 'star', arg: 'right' }, do: DETOUR_R }, { when: { id: 'wall', arg: 'ahead' }, do: DETOUR }, ...FORWARD.rules] }
  const s = snap(good)
  assert.equal(s.run?.hintCall ?? null, null, 'чистый заезд — подсказки с правилом нет')
  const bad = { say: 'Убрать?', calls: [{ tool: 'remove_rule', args: { rule: 9 } }] }
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => openRouterReply(bad)
  try {
    const out = await answerAsk(
      { moduleId: 'arena', moduleVersion: arena.version, mode: 'fix', prompt: 'Как набрать больше очков?', snapshot: s, history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    assert.deepEqual(out.calls, [])
    assert.equal(out.say, 'Убрать?')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('ступень «показать»: вызовов нет, а палец проходит проверку', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => openRouterReply({ say: 'Посмотри на правило один.', focus: 'rule-9' })
  try {
    const out = await answerAsk(
      { moduleId: 'arena', moduleVersion: arena.version, mode: 'hint', prompt: 'Почему?', snapshot: snap(), history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    assert.equal(out.focus, null, 'правила 9 нет — палец пустой')
    assert.deepEqual(out.calls, [])
  } finally {
    globalThis.fetch = realFetch
  }
})

test('add_hint_rule разворачивается в правило подсказки ядра', () => {
  const s = snap()
  const calls = arena.normalizeCalls([{ tool: 'add_hint_rule', args: {} }], s)
  assert.equal(calls[0].tool, 'add_rule')
  assert.equal(calls[0].args.when.id, 'spike')
  assert.deepEqual(arena.checkCalls(calls, s), [])
  const good = { v: 3, rules: [{ when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }, { when: { id: 'star', arg: 'left' }, do: DETOUR }, { when: { id: 'star', arg: 'right' }, do: DETOUR_R }, { when: { id: 'wall', arg: 'ahead' }, do: DETOUR }, ...FORWARD.rules] }
  const none = arena.normalizeCalls([{ tool: 'add_hint_rule', args: {} }], snap(good))
  assert.ok(arena.checkCalls(none, snap(good)).length > 0, 'без подсказки с правилом — вызов не проходит')
})

test('письмо модели начинается с рода вопроса и говорит, чего на карте нет', () => {
  const screen = arena.message({ mode: 'hint', prompt: 'как удалить блок', snapshot: snap(), history: [] })
  assert.match(screen, /^ВОПРОС ПРО ЭКРАН/)
  const why = arena.message({ mode: 'hint', prompt: 'Почему не доехал?', snapshot: snap(), history: [] })
  assert.match(why, /^СТУПЕНЬ 1/)
  const sprint = SANDBOX_CHALLENGES.find((c) => c.id === 'sprint')
  const noSpikes = arena.message({ mode: 'hint', prompt: 'Почему?', snapshot: arenaSnapshot({ challenge: sprint, brain: FORWARD, watched: true, problems: [] }), history: [] })
  assert.match(noSpikes, /На карте НЕТ: .*шипов/)
})

test('забытый вариант у «повернуть» берётся из фразы модели', () => {
  const s = snap()
  const calls = arena.normalizeCalls([{ tool: 'add_rule', args: { when: { id: 'line' }, do: [{ id: 'turn' }] } }], s, 'Добавить правило «справа линия — повернуть направо»?')
  assert.equal(calls[0].args.when.arg, 'right')
  assert.equal(calls[0].args.do[0].arg, 'right')
  const dflt = arena.normalizeCalls([{ tool: 'add_rule', args: { when: { id: 'wall' }, do: [{ id: 'turn' }] } }], s, 'Повернуть у стены.')
  assert.equal(dflt[0].args.when.arg, 'ahead')
  assert.equal(dflt[0].args.do[0].arg, 'left')
  const m = arena.message({ mode: 'hint', prompt: 'как удалить блок', snapshot: s, history: [] })
  assert.doesNotMatch(m, /Ключевой момент/)
})

test('«всегда» нельзя превратить в «снизить скорость» или «стоп»', () => {
  const s = snap()
  const crawl = arena.checkCalls([{ tool: 'set_action', args: { rule: 0, do: [{ id: 'forward', arg: 'slow' }] } }], s)
  assert.ok(crawl.some((e) => e.includes('везти')), crawl.join('; '))
  const ok = arena.checkCalls([{ tool: 'set_action', args: { rule: 0, do: [{ id: 'forward' }, { id: 'forward' }] } }], s)
  assert.deepEqual(ok, [])
})

test('обе правки модели отброшены — правку предлагает ядро, слова и вызов из одного места', async () => {
  const crawl = { say: 'Давай заменим «всегда» на «медленно». Заменить?', calls: [{ tool: 'set_action', args: { rule: 0, do: [{ id: 'forward', arg: 'slow' }] } }] }
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => openRouterReply(crawl)
  try {
    const out = await answerAsk(
      { moduleId: 'arena', moduleVersion: arena.version, mode: 'fix', prompt: 'Почему не доехал?', snapshot: snap(), history: [] },
      { keys: { openrouter: 'x' }, provider: 'openrouter' },
    )
    assert.equal(out.calls.length, 1)
    assert.equal(out.calls[0].args.when.id, 'spike')
    assert.match(out.say, /шипы/)
    assert.match(out.verdict ?? '', /Проверил/)
    assert.ok(out.dropped >= 2)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('ответ ядра вместо модели — только про то, о чём спросили', () => {
  const s = snap()
  assert.equal(s.run?.hintCall?.args?.when?.id, 'spike', 'подсказка ядра на лесу — про шипы')
  const spikes = arena.fallback({ snapshot: s, prompt: 'Почему влетел в шипы?', mode: 'fix' })
  assert.equal(spikes?.calls?.[0]?.tool, 'add_rule')
  const wall = arena.fallback({ snapshot: s, prompt: 'Почему бьётся в стену?', mode: 'fix' })
  assert.equal(wall, null, 'про стену правило про шипы не подсовываем')
  const any = arena.fallback({ snapshot: s, prompt: 'Почему не доехал?', mode: 'fix' })
  assert.equal(any?.calls?.[0]?.tool, 'add_rule', 'вопрос без темы — подсказка годится')
})

test('приветствие: письмо велит не называть причину', () => {
  const m = arena.message({ mode: 'hint', prompt: 'привет', snapshot: snap(), history: [] })
  assert.match(m, /ПРИВЕТСТВИЕ/)
  assert.match(m, /НЕ называй/)
  assert.match(arena.system(), /"tool":"set_when","rule":1/)
})

test('готовое правило подсказки не про тему вопроса — не разворачивается, проверка велит собрать своё', () => {
  const s = snap()
  const on = arena.normalizeCalls([{ tool: 'add_hint_rule', args: {} }], s, 'Добавить?', 'Почему влетел в шипы?')
  assert.equal(on[0]?.tool, 'add_rule')
  const off = arena.normalizeCalls([{ tool: 'add_hint_rule', args: {} }], s, 'Добавить?', 'Почему бьётся в стену?')
  assert.equal(off[0]?.tool, 'add_hint_rule')
  assert.ok(arena.checkCalls(off, s).some((e) => e.includes('не про то')))
})
