import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BLOCK_LIST, BLOCKS, SENSORS, isCond, blockText, ruleText, sideOf } from '../blocks/index.ts'
import { runRace, runWith } from '../core/simulate.ts'
import { MAX_TICKS } from '../core/types.ts'
import type { Action, ActionId, Arg, Brain, BlockExample, CondId, Frame, Rule } from '../core/types.ts'

/** Мозг из коротких кортежей примера: `['spike-ahead', 'slow']` или `[cond, [actions]]`. */
function brainOf(rules: BlockExample['brain']): Brain {
  return {
    v: 3,
    rules: rules.map((r): Rule => {
      if (typeof r[0] === 'object') return { when: r[0], do: r[1] as readonly Action[] }
      const id = r[1] as ActionId
      const arg = r[2] as Arg | undefined
      return { when: { id: r[0] as CondId }, do: [arg ? { id, arg } : { id }] }
    }),
  }
}

function lastCell(frame: Frame, w: number): number {
  const r = frame.robots[0]!
  return r.y * w + r.x
}

for (const block of BLOCK_LIST) {
  test(`пример блока «${block.id}» ведёт себя как обещано`, () => {
    const { map, brain, expect } = block.example
    const trace = runWith(block.example.discipline ?? 'race', map, [brainOf(brain)], 1, {
      manualPick: block.example.manualPick ?? false,
      params: block.example.params ?? {},
    })
    const m = trace.outcome.measures[0]!
    if (expect.off !== undefined) assert.equal(m.off, expect.off)
    if (expect.parked !== undefined) assert.equal(m.parked, expect.parked)
    if (expect.delivered !== undefined) assert.equal(m.delivered, expect.delivered)
    if (expect.finished !== undefined) assert.equal(m.finished === 1, expect.finished)
    if (expect.crashes !== undefined) assert.equal(m.crashes, expect.crashes)
    if (expect.bumps !== undefined) assert.equal(m.bumps, expect.bumps)
    if (expect.stars !== undefined) assert.equal(m.stars, expect.stars)
    if (expect.dist !== undefined) assert.equal(m.dist, expect.dist)
    if (expect.ticksMax !== undefined) assert.ok(m.ticks <= expect.ticksMax, `ticks ${m.ticks}`)
    if (expect.stoppedAt !== undefined) {
      const w = map[0]!.length
      assert.equal(lastCell(trace.frames[trace.frames.length - 1]!, w), expect.stoppedAt)
    }
  })
}

test('реестр: у каждого блока свой файл, ид совпадает с ключом, условия отделены от действий', () => {
  for (const [id, block] of Object.entries(BLOCKS)) {
    assert.equal(block.id, id)
    assert.equal(block.ui.icon, id)
    assert.ok(block.ui.text.length > 0)
    assert.ok(block.worksIn.length > 0)
  }
  assert.deepEqual(
    BLOCK_LIST.filter(isCond).map((b) => b.id),
    ['start', 'wall', 'free', 'spike', 'star', 'line', 'cube', 'park', 'blue', 'finish', 'carrying', 'always'],
  )
  assert.deepEqual(
    BLOCK_LIST.filter((b) => b.kind === 'action').map((b) => b.id),
    ['forward', 'turn', 'stop', 'wait', 'take', 'drop'],
  )
  // Датчик — один на все вещи: сторона вариантом, у стены и «свободно» без «подо мной».
  assert.deepEqual(SENSORS, ['wall', 'free', 'spike', 'star', 'line', 'cube', 'park', 'blue', 'finish'])
  for (const id of SENSORS) {
    const b = BLOCKS[id]
    assert.deepEqual(b.args, id === 'wall' || id === 'free' ? ['ahead', 'left', 'right'] : ['ahead', 'left', 'right', 'under'], id)
  }
  assert.equal(sideOf('under'), 'under')
  assert.equal(sideOf(undefined), 'ahead')
})

test('датчик: одна вещь читается с четырёх сторон одинаково', () => {
  // Звезда слева и справа от дороги: оба датчика видят её ровно в тот тик, когда робот рядом.
  const map = ['.*..', 'S..F', '..*.']
  const see = (arg: Arg): Brain => brainOf([[{ id: 'star', arg }, [{ id: 'stop' }]], ['always', 'forward']])
  const left = runRace(map, [see('left')], 1)
  assert.equal(lastCell(left.frames[left.frames.length - 1]!, 4), 4 + 1, 'слева звезда — встал под ней')
  const right = runRace(map, [see('right')], 1)
  assert.equal(lastCell(right.frames[right.frames.length - 1]!, 4), 4 + 2, 'справа звезда — встал под ней')
  const ahead = runRace(map, [see('ahead')], 1)
  assert.equal(ahead.outcome.measures[0]!.finished, 1, 'впереди звезды нет — доехал')
  // «Подо мной звезда» на дороге со звездой: встал на ней (звезда берётся сама, датчик гаснет, робот едет дальше).
  const under = runRace(['S*.F'], [see('under')], 1)
  assert.equal(under.outcome.measures[0]!.finished, 1)
  assert.equal(under.outcome.measures[0]!.stars, 1)
  // «Свободно» — это «не стена»: шипы и звезда тоже свободно.
  const free = runRace(['S^*F'], [brainOf([[{ id: 'free', arg: 'ahead' }, [{ id: 'forward', arg: 'slow' }]], ['always', 'stop']])], 1)
  assert.equal(free.outcome.measures[0]!.finished, 1)
  assert.equal(free.outcome.measures[0]!.crashes, 0)
})

test('шипы: «снизить скорость» спасает, без него — авария', () => {
  const map = ['S.^..F']
  const safe = runRace(map, [brainOf([[{ id: 'spike', arg: 'ahead' }, [{ id: 'forward', arg: 'slow' }]], ['always', 'forward']])], 1)
  const reckless = runRace(map, [brainOf([['always', 'forward']])], 1)
  assert.equal(safe.outcome.measures[0]!.crashes, 0)
  assert.equal(safe.outcome.measures[0]!.finished, 1)
  assert.equal(reckless.outcome.measures[0]!.crashes, 1)
  assert.equal(reckless.outcome.measures[0]!.finished, 1)
  assert.ok(reckless.events.some((e) => e.kind === 'crash'))
  // Медленно робот едет только пока шипы впереди: после шипов темп снова быстрый.
  const crawl = runRace(map, [brainOf([['always', 'forward', 'slow']])], 1)
  assert.ok(safe.ticks < crawl.ticks, `${safe.ticks} < ${crawl.ticks}`)
})

test('стена: один удар на одно касание, а не на каждый тик', () => {
  const trace = runRace(['S.#'], [brainOf([['always', 'forward']])], 1)
  assert.equal(trace.outcome.measures[0]!.bumps, 1)
  assert.equal(trace.events.filter((e) => e.kind === 'bump').length, 1)
  // Упёрся и стоит — заезд кончается сам, раньше трёхсот тиков.
  assert.ok(trace.ticks < MAX_TICKS, `ticks ${trace.ticks}`)
  assert.ok(trace.events.some((e) => e.kind === 'stall'))
  assert.equal(trace.outcome.measures[0]!.ticks, MAX_TICKS, 'недоехавшему засчитывается полное время')
})

test('скрипт: шаг в стену обрывает скрипт и считает удар', () => {
  // Объезд слева у верхнего края: поворот, а первый же шаг скрипта — в стену.
  // Три тика: шаг к стене, поворот, шаг в край карты.
  const detour = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] as const
  const trace = runRace(['S.#'], [brainOf([[{ id: 'wall', arg: 'ahead' }, [...detour]], ['always', 'forward']])], 1, 3)
  assert.equal(trace.ticks, 3)
  assert.equal(trace.outcome.measures[0]!.bumps, 1)
  const [, , turned, aborted] = trace.frames
  assert.equal(turned!.robots[0]!.busy, true)
  assert.equal(turned!.robots[0]!.dir, 0)
  assert.equal(aborted!.robots[0]!.busy, false)
  // Пока скрипт шёл, над роботом висело правило, которое его начало.
  assert.equal(turned!.robots[0]!.rule, 0)
  assert.equal(aborted!.robots[0]!.rule, 0)
  assert.equal(trace.fired[0]![3], -1)
})

test('трасса: кадров на один больше, чем тиков; сработавшие правила по тикам', () => {
  const trace = runRace(['S..F'], [brainOf([['always', 'forward']])], 1)
  assert.equal(trace.frames.length, trace.ticks + 1)
  assert.equal(trace.frames[0]!.tick, 0)
  assert.equal(trace.fired[0]!.length, MAX_TICKS + 1)
  assert.equal(trace.fired[0]![0], -1)
  for (let t = 1; t <= trace.ticks; t++) assert.equal(trace.fired[0]![t], 0)
  assert.deepEqual(trace.outcome.used[0], [trace.ticks])
})

test('звёзды: снятые клетки в кадре по возрастанию, у каждого робота свои', () => {
  const map = ['S*.*F']
  const trace = runRace(map, [brainOf([['always', 'forward']]), brainOf([['always', 'stop']])], 1)
  const last = trace.frames[trace.frames.length - 1]!
  assert.deepEqual(last.taken[0], [1, 3])
  assert.deepEqual(last.taken[1], [])
  assert.equal(trace.outcome.measures[0]!.stars, 2)
})

test('подписи: у датчика сторона впереди, у команды вариант сзади, правило читается фразой', () => {
  assert.equal(blockText('turn', 'left'), 'повернуть налево')
  assert.equal(blockText('turn', 'around'), 'повернуть кругом')
  assert.equal(blockText('wall', 'ahead'), 'впереди стена')
  assert.equal(blockText('free', 'right'), 'справа свободно')
  assert.equal(blockText('star', 'under'), 'подо мной звезда')
  // «Ехать вперёд» — это быстро: слово «быстро» в тексте не звучит, «медленно» — звучит.
  assert.equal(blockText('forward'), 'ехать вперёд')
  assert.equal(blockText('forward', 'fast'), 'ехать вперёд')
  assert.equal(blockText('forward', 'slow'), 'ехать вперёд медленно')
  assert.equal(blockText('take'), 'взять')
  assert.equal(ruleText({ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }] }), 'Когда впереди стена — повернуть налево')
  assert.equal(ruleText({ when: { id: 'always' }, do: [{ id: 'forward' }] }), 'Всегда — ехать вперёд')
  assert.equal(
    ruleText({ when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] }),
    'Когда слева свободно — повернуть налево, ехать вперёд',
  )
})
