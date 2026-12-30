import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STALL_TICKS, MAX_TICKS } from '../core/types.ts'
import { simulate } from '../core/simulate.ts'
import { challengeById, SANDBOX_CHALLENGES } from '../challenges.ts'
import { CORE_VERSION } from '../version.ts'
import { NAME_FIRST, NAME_PATTERN, NAME_SECOND, isRobotName } from '../names.ts'
import { maze } from '../disciplines/index.ts'
import {
  compareEntries, entryId, isOpen, judge, judgeStuck, LEAGUE, parseChallengeDoc, parseEntryDoc, publishProblems,
  queuePosition, rankEntries, referenceOf, resultsOf, type Entry,
} from '../league.ts'
import type { Brain } from '../core/types.ts'

const SKIN = { chassis: 'rover', body: '#3b82f6', accent: '#ffd23f', eye: '#38bdf8', decal: 'star' }
const FORWARD: Brain = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }
const SMART: Brain = {
  v: 3,
  rules: [
    { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] },
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ],
}

function docOf(over: Record<string, unknown> = {}): Record<string, unknown> {
  const c = challengeById('forest')!
  return {
    title: c.title, discipline: c.discipline, map: [...c.map], blocks: [...c.blocks], limits: { maxRules: 6 },
    scoring: { ...c.scoring }, seed: c.seed, core: CORE_VERSION, status: 'open', week: 3, blurb: 'Лес',
    opensAt: 1000, closesAt: 2000, ...over,
  }
}

function entry(id: string, over: Partial<Entry> = {}): Entry {
  return {
    id, uid: 'u', childId: 'c', name: 'Быстрый Барс', skin: SKIN as Entry['skin'], brain: FORWARD, status: 'done',
    attempt: 1, submittedAt: 100, score: 10,
    measures: { finished: 1, ticks: 50, stars: 0, crashes: 0, bumps: 0, rules: 1, dist: 10, off: 0, parked: 0, delivered: 0 },
    traceHash: 'x', core: CORE_VERSION, judgedAt: 200, judgeTries: 1, error: null, rank: null, ...over,
  }
}

test('задание из документа: читается целиком и с теми же полями', () => {
  const { challenge, errors } = parseChallengeDoc('w3', docOf())
  assert.deepEqual(errors, [])
  assert.ok(challenge)
  assert.equal(challenge.id, 'w3')
  assert.equal(challenge.status, 'open')
  assert.equal(challenge.week, 3)
  assert.equal(challenge.closesAt, 2000)
  assert.equal(challenge.reference, null)
  // Метка времени в форме Firestore тоже читается.
  const ts = parseChallengeDoc('w3', docOf({ closesAt: { toMillis: () => 5000 } })).challenge
  assert.equal(ts?.closesAt, 5000)
  const sec = parseChallengeDoc('w3', docOf({ closesAt: { seconds: 7, nanoseconds: 0 } })).challenge
  assert.equal(sec?.closesAt, 7000)
})

test('задание из документа: каждая поломка названа по-русски', () => {
  const bad = (over: Record<string, unknown>) => parseChallengeDoc('x', docOf(over)).errors
  assert.ok(bad({ title: '' }).some((e) => e.includes('Название')))
  assert.ok(bad({ discipline: 'football' }).some((e) => e.includes('Дисциплина')))
  assert.ok(bad({ map: ['S..', '..'] }).some((e) => e.includes('Карта')))
  assert.ok(bad({ map: ['#####', '#S..#', '#####'] }).some((e) => e.includes('финиш')))
  assert.ok(bad({ blocks: ['forward'] }).some((e) => e.includes('условие')))
  assert.ok(bad({ blocks: ['always', 'teleport'] }).some((e) => e.includes('Неизвестный блок')))
  assert.ok(bad({ discipline: 'maze', blocks: ['always', 'forward', 'star'] }).some((e) => e.includes('не работает')))
  assert.ok(bad({ limits: { maxRules: 9 } }).some((e) => e.includes('Мест')))
  assert.ok(bad({ scoring: { stars: 10, magic: 1 } }).some((e) => e.includes('Неизвестная мера')))
  assert.ok(bad({ scoring: { stars: 5000 } }).some((e) => e.includes('целым')))
  assert.ok(bad({ status: 'live' }).some((e) => e.includes('Состояние')))
  assert.ok(bad({ opensAt: 5000, closesAt: 2000 }).some((e) => e.includes('раньше')))
  assert.equal(parseChallengeDoc('x', null).challenge, null)
})

test('публикация: без эталона нельзя, с доезжающим эталоном и сроком — можно', () => {
  const c = parseChallengeDoc('w3', docOf()).challenge!
  const problems = publishProblems(c, 1500)
  assert.ok(problems.some((p) => p.includes('проверочного мозга')))
  const ref = referenceOf(c, SMART)
  assert.equal(ref.finished, true)
  assert.equal(ref.core, CORE_VERSION)
  const ok = parseChallengeDoc('w3', docOf({ reference: ref })).challenge!
  assert.deepEqual(publishProblems(ok, 1500), [])
  assert.ok(publishProblems(ok, 3000).some((p) => p.includes('уже прошло')))
  const stale = parseChallengeDoc('w3', docOf({ reference: { ...ref, core: '0.0.1' } })).challenge!
  assert.ok(publishProblems(stale, 1500).some((p) => p.includes('версией')))
  const lost = parseChallengeDoc('w3', docOf({ reference: referenceOf(c, FORWARD) })).challenge!
  assert.ok(publishProblems(lost, 1500).some((p) => p.includes('не доезжает')))
})

test('приём открыт только в open и до срока', () => {
  const c = parseChallengeDoc('w3', docOf()).challenge!
  assert.equal(isOpen(c, 1500), true)
  assert.equal(isOpen(c, 2000), false)
  assert.equal(isOpen({ ...c, status: 'closed' }, 1500), false)
  assert.equal(isOpen({ ...c, closesAt: null }, 99999), true)
})

test('судья: тот же счёт, что у ребёнка, чужие блоки не судит', () => {
  const c = challengeById('forest')!
  const v = judge(c, SMART)
  const own = simulate(c, [SMART]).outcome.measures[0]!
  assert.equal(v.measures.ticks, own.ticks)
  assert.equal(v.finished, true)
  assert.ok(v.score > 0)
  assert.equal(v.traceHash.length, 8)
  const tight = { ...c, limits: { maxRules: 2 } }
  assert.throws(() => judge(tight, SMART), /Правил больше/)
  const sprint = challengeById('sprint')!
  assert.throws(() => judge({ ...sprint, blocks: ['always', 'forward'] }, SMART), /нет/)
})

test('попытка из документа: имя из списков, внешность из списков, мозг по форме', () => {
  const base = { uid: 'u', childId: 'c', name: 'Быстрый Барс', skin: SKIN, brain: FORWARD, status: 'queued', attempt: 1, submittedAt: 5 }
  const e = parseEntryDoc('u_c', base)
  assert.ok(e)
  assert.equal(e.attempt, 1)
  assert.equal(e.score, null)
  assert.equal(parseEntryDoc('u_c', { ...base, name: 'Вася' }), null)
  assert.equal(parseEntryDoc('u_c', { ...base, skin: { ...SKIN, body: 'red' } }), null)
  assert.equal(parseEntryDoc('u_c', { ...base, brain: { v: 3, rules: [{ when: { id: 'forward' }, do: [{ id: 'always' }] }] } }), null)
  assert.equal(parseEntryDoc('u_c', { ...base, brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'turn' }] }] } })?.brain.rules.length, 1)
  assert.equal(parseEntryDoc('u_c', { ...base, brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'turn', arg: 'up' }] }] } }), null)
  assert.equal(parseEntryDoc('u_c', { ...base, status: 'winner' }), null)
  assert.equal(entryId('u', 'c'), 'u_c')
  // Меры старого ядра — без съездов и парковки — читаются нулями, а не ломают попытку.
  const old = parseEntryDoc('u_c', { ...base, status: 'done', score: 5, measures: { finished: 1, ticks: 9, stars: 0, crashes: 0, bumps: 0, rules: 1, dist: 3 } })
  assert.equal(old?.measures?.off, 0)
  assert.equal(old?.measures?.ticks, 9)
  assert.equal(parseEntryDoc('u_c', { ...base, status: 'done', score: 5, measures: { finished: 'yes' } })?.measures, null)
})

test('задание: настройки игры читаются и проверяются, карта миссии живёт без финиша', () => {
  const ok = parseChallengeDoc('p1', docOf({ params: { park: 3 } }))
  assert.deepEqual(ok.errors, [])
  assert.equal(ok.challenge?.params?.park, 3)
  assert.deepEqual(parseChallengeDoc('p2', docOf({ params: undefined })).challenge?.params, {})
  assert.ok(parseChallengeDoc('p3', docOf({ params: { park: 99 } })).errors.some((e) => e.includes('park')))
  assert.ok(parseChallengeDoc('p4', docOf({ params: { magic: 1 } })).errors.some((e) => e.includes('Неизвестная настройка')))
  assert.ok(parseChallengeDoc('p5', docOf({ params: 'no' })).errors.some((e) => e.includes('словарём')))
  // Миссия: дом — старт, финиш не нужен; но без заданий это не миссия.
  const m = challengeById('mission')!
  const mdoc = docOf({ discipline: 'mission', map: [...m.map], blocks: [...m.blocks], scoring: { ...m.scoring }, params: { park: 2 } })
  assert.deepEqual(parseChallengeDoc('m1', mdoc).errors, [])
  const empty = parseChallengeDoc('m2', { ...mdoc, map: ['#####', '#S..#', '#####'] })
  assert.ok(empty.errors.some((e) => e.includes('нет заданий')))
  const lonely = parseChallengeDoc('m3', { ...mdoc, map: ['#####', '#SR.#', '#####'] })
  assert.ok(lonely.errors.some((e) => e.includes('синей площадки')))
  assert.ok(parseChallengeDoc('m4', { ...mdoc, mapMode: 'random' }).errors.some((e) => e.includes('одна на всех')))
  // Линия: без линии карта не годится.
  const l = challengeById('line')!
  const ldoc = docOf({ discipline: 'line', map: [...l.map], blocks: [...l.blocks], scoring: { ...l.scoring } })
  assert.deepEqual(parseChallengeDoc('l1', ldoc).errors, [])
  assert.ok(parseChallengeDoc('l2', { ...ldoc, map: ['#####', '#S.F#', '#####'] }).errors.some((e) => e.includes('нет линии')))
})

test('имена: списки и регулярное выражение согласованы', () => {
  const re = new RegExp(NAME_PATTERN, 'u')
  for (const a of NAME_FIRST) for (const b of NAME_SECOND) {
    assert.ok(isRobotName(`${a} ${b}`))
    assert.ok(re.test(`${a} ${b}`))
  }
  assert.equal(isRobotName('Быстрый  Барс'), false)
  assert.equal(re.test('Злой Барс'), false)
})

test('места: очки, потом время, потом кто раньше; ждущие и проваленные вне таблицы', () => {
  const list: Entry[] = [
    entry('a', { score: 50, measures: { ...entry('x').measures!, ticks: 80 } }),
    entry('b', { score: 50, measures: { ...entry('x').measures!, ticks: 60 } }),
    entry('c', { score: 90, submittedAt: 300 }),
    entry('d', { score: 90, submittedAt: 200 }),
    entry('e', { status: 'queued', score: null, measures: null }),
    entry('f', { status: 'failed', score: null, measures: null }),
  ]
  const ranked = rankEntries(list)
  assert.deepEqual(ranked.map((e) => e.id), ['d', 'c', 'b', 'a'])
  assert.deepEqual(ranked.map((e) => e.rank), [1, 2, 3, 4])
  assert.equal(compareEntries(list[0]!, list[0]!), 0)
  const res = resultsOf(list, 999)
  assert.equal(res.total, 4)
  assert.equal(res.top[0]?.id, 'd')
  assert.equal(res.judgedAt, 999)
  assert.ok(res.top.length <= LEAGUE.topSize)
})

test('очередь: место считается по времени отправки среди ждущих', () => {
  const list: Entry[] = [
    entry('a', { status: 'queued', submittedAt: 10 }),
    entry('b', { status: 'judging', submittedAt: 20 }),
    entry('c', { status: 'done', submittedAt: 5 }),
    entry('d', { status: 'queued', submittedAt: 30 }),
  ]
  assert.equal(queuePosition(list, list[3]!), 3)
  assert.equal(queuePosition(list, list[0]!), 1)
  assert.equal(queuePosition(list, list[2]!), 0)
  assert.equal(judgeStuck(entry('b', { status: 'judging', judgedAt: 0 }), LEAGUE.judgeStuckMs + 1), true)
  assert.equal(judgeStuck(entry('b', { status: 'judging', judgedAt: 0 }), 1000), false)
  assert.equal(judgeStuck(entry('b', { status: 'judging', judgedAt: null }), 0), true)
})

test('застрявший робот заканчивает заезд сам, и это видно судье', () => {
  const stuck: Brain = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'stop' }] }] }
  const t = simulate(challengeById('sprint')!, [stuck])
  assert.ok(t.ticks <= STALL_TICKS + 1, `ticks ${t.ticks}`)
  assert.ok(t.events.some((e) => e.kind === 'stall'))
  assert.equal(t.outcome.measures[0]!.ticks, MAX_TICKS)
  // Пока хоть кто-то едет, заезд продолжается.
  const pair = simulate(challengeById('sprint')!, [stuck, FORWARD])
  assert.ok(pair.events.some((e) => e.kind === 'finish' && e.robot === 1))
})

test('лабиринт: новая дисциплина считается тем же ядром', () => {
  const map = ['#######', '#S....#', '#####.#', '#F....#', '#######']
  const c = { ...SANDBOX_CHALLENGES[0]!, id: 'm', discipline: 'maze' as const, map, blocks: maze.blocks, limits: { maxRules: 3 }, scoring: { finished: 100, ticks: -1 } }
  const right: Brain = { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] }, { when: { id: 'always' }, do: [{ id: 'forward' }] }] }
  const t = simulate(c, [right])
  assert.equal(t.outcome.measures[0]!.finished, 1)
  assert.ok(!maze.blocks.includes('star'))
  assert.throws(() => simulate({ ...c, discipline: 'football' }, [right]), /не умеет/)
})
