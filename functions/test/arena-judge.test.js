import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verdictFields } from '../arena-judge.js'
import { SANDBOX_CHALLENGES, CORE_VERSION, simulate } from '../shared/arena/index.js'

/**
 * Судья считает тем же ядром, что браузер: сравниваем его вердикт с прямым
 * прогоном. Обвязка с базой здесь не гоняется — она тонкая и проверяется
 * живьём (`npm run rules:test` для правил, выкатка для триггера).
 */

const SKIN = { chassis: 'rover', body: '#3b82f6', accent: '#ffd23f', eye: '#38bdf8', decal: 'star' }
const BRAIN = {
  v: 3,
  rules: [
    { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] },
    { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
    { when: { id: 'always' }, do: [{ id: 'forward' }] },
  ],
}

function challengeDoc(over = {}) {
  const c = SANDBOX_CHALLENGES[1]
  return {
    title: c.title, discipline: c.discipline, map: [...c.map], blocks: [...c.blocks], limits: { ...c.limits },
    scoring: { ...c.scoring }, seed: c.seed, core: CORE_VERSION, status: 'open', week: 1, ...over,
  }
}

const entryDoc = (over = {}) => ({
  uid: 'u', childId: 'c', name: 'Быстрый Барс', skin: SKIN, brain: BRAIN, status: 'judging', attempt: 1, ...over,
})

test('вердикт совпадает с прогоном ядра', () => {
  const v = verdictFields(challengeDoc(), entryDoc(), { cid: 'w1', eid: 'u_c', now: 5 })
  assert.equal(v.status, 'done')
  const own = simulate({ ...SANDBOX_CHALLENGES[1] }, [BRAIN]).outcome.measures[0]
  assert.equal(v.measures.ticks, own.ticks)
  assert.equal(v.core, CORE_VERSION)
  assert.ok(v.score > 0)
  assert.equal(typeof v.traceHash, 'string')
})

test('чужие блоки и лишние правила — failed с причиной, а не счёт', () => {
  const tight = verdictFields(challengeDoc({ limits: { maxRules: 2 } }), entryDoc(), { cid: 'w1', eid: 'e', now: 0 })
  assert.equal(tight.status, 'failed')
  assert.match(tight.error, /Правил больше/)
  const foreign = verdictFields(challengeDoc({ blocks: ['always', 'forward'] }), entryDoc(), { cid: 'w1', eid: 'e', now: 0 })
  assert.equal(foreign.status, 'failed')
})

test('сломанное задание и кривая попытка не роняют судью', () => {
  assert.equal(verdictFields(null, entryDoc(), { cid: 'w1', eid: 'e', now: 0 }).status, 'failed')
  assert.equal(verdictFields(challengeDoc({ map: ['S'] }), entryDoc(), { cid: 'w1', eid: 'e', now: 0 }).status, 'failed')
  assert.equal(verdictFields(challengeDoc(), entryDoc({ name: 'Вася' }), { cid: 'w1', eid: 'e', now: 0 }).status, 'failed')
  assert.equal(verdictFields(challengeDoc(), { brain: 'нет' }, { cid: 'w1', eid: 'e', now: 0 }).status, 'failed')
})
