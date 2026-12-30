/**
 * Проверка правил Firestore через Rules API — без входа и без эмулятора.
 *
 * Правила здесь защищают не приватность, а деньги и детей, поэтому каждый
 * важный запрет проверяется явно: чужой не создаст комнату на чужую игру,
 * не запишет себя чужим именем, не откроет чужую приватную игру. И каждое
 * важное разрешение — тоже: без него мультиплеер просто не работает, а
 * узнать об этом хочется до выкатки, а не от ребёнка.
 *
 * Запуск: node scripts/rules-test.mjs [firestore.rules]
 */
import { readFileSync } from 'node:fs'
import { accessToken, PROJECT } from './cli-token.mjs'

const DB = '/databases/(default)/documents'
const doc = (path) => `${DB}/${path}`

const HOST = 'host-uid'
const GUEST = 'guest-uid'

/** Документы, которые правила читают через get()/getAfter(). */
const world = {
  [doc('games/g1')]: { ownerUid: HOST, visibility: 'link', status: 'ready', shape: 'world', playedCount: 3, version: 2, title: 'Змейки', files: {}, remixOf: null, remixCount: 0, design: null },
  [doc('games/g2')]: { ownerUid: HOST, visibility: 'private', status: 'ready', shape: 'solo', playedCount: 0, version: 1, title: 'Одна', files: {}, remixOf: null, remixCount: 0, design: null },
  // Каталог: выложенная игра хозяина и та, которую взрослый оттуда убрал.
  [doc('games/g3')]: { ownerUid: HOST, visibility: 'public', status: 'ready', shape: 'world', playedCount: 7, version: 3, title: 'Догонялки', files: {}, remixOf: null, remixCount: 2, design: null, authorName: 'Айгерим', authorChampion: 'cat', blocked: false },
  [doc('games/g4')]: { ownerUid: HOST, visibility: 'private', status: 'ready', shape: 'solo', playedCount: 1, version: 1, title: 'Убранная', files: {}, remixOf: null, remixCount: 0, design: null, authorName: 'Айгерим', authorChampion: 'cat', blocked: true },
  [doc('games/g5')]: { ownerUid: HOST, visibility: 'private', status: 'working', shape: 'solo', playedCount: 0, version: 0, title: 'Ещё пишется', files: {}, remixOf: null, remixCount: 0, design: null },
  [doc('rooms/r1')]: { hostUid: HOST, hostPlayerId: `${HOST}_c1`, status: 'lobby', shape: 'world', gameId: 'g1', code: 'КОТ42', files: {} },
  [doc('rooms/r2')]: { hostUid: HOST, hostPlayerId: `${HOST}_c1`, status: 'closed', shape: 'world', gameId: 'g1', code: 'ЛЕС55', files: {} },
  // ── арена
  [doc('arena/w1')]: { title: 'Лес', discipline: 'race', map: ['####', '#SF#', '####'], blocks: ['always', 'forward', 'wall', 'turn', 'spike'], limits: { maxRules: 3 }, scoring: { finished: 100 }, seed: 1, core: '0.2.0', status: 'open', week: 1, closesAt: new Date(Date.now() + 86400_000).toISOString() },
  [doc('arena/w0')]: { title: 'Старая', discipline: 'race', map: ['####', '#SF#', '####'], blocks: ['always', 'forward'], limits: { maxRules: 3 }, scoring: {}, seed: 1, core: '0.2.0', status: 'open', week: 0, closesAt: new Date(Date.now() - 1000).toISOString() },
  [doc('arena/w2')]: { title: 'Черновик', discipline: 'race', map: ['####', '#SF#', '####'], blocks: ['always', 'forward'], limits: { maxRules: 3 }, scoring: {}, seed: 1, core: '0.2.0', status: 'draft', week: 2 },
  [doc('arena/w3')]: { title: 'Итоги', discipline: 'race', map: ['####', '#SF#', '####'], blocks: ['always', 'forward'], limits: { maxRules: 3 }, scoring: {}, seed: 1, core: '0.2.0', status: 'done', week: 3, results: { top: [], total: 0 } },
  [doc('arena/w4')]: { title: 'Линия', discipline: 'line', map: ['#####', '#S-F#', '#####'], blocks: ['always', 'forward', 'turn', 'line'], limits: { maxRules: 4 }, scoring: { finished: 100, off: -15 }, seed: 1, core: '0.3.0', status: 'open', week: 4, params: {}, closesAt: new Date(Date.now() + 86400_000).toISOString() },
}

/** Кто существует для exists(): дети родителей и один админ. */
const existing = {
  [doc(`users/${HOST}/children/c1`)]: true,
  [doc(`users/${GUEST}/children/c5`)]: true,
  [doc(`users/${GUEST}/children/nope`)]: false,
  [doc('admins/admin-uid')]: true,
  [doc(`admins/${HOST}`)]: false,
  [doc(`admins/${GUEST}`)]: false,
}

const later = new Date(Date.now() + 3600_000).toISOString()

/*
 * Путь в аргументе — строкой: API сам превращает её в путь, а вот развёрнутая
 * форма с сегментами, которую он же печатает в ошибках, на вход не идёт.
 * Даты — ISO-строкой, их API тоже превращает в timestamp.
 */
function mocks() {
  const gets = Object.entries(world).flatMap(([path, data]) => ['get', 'getAfter'].map((fn) => ({
    function: fn,
    args: [{ exactValue: path }],
    result: { value: { data } },
  })))
  const exists = Object.entries(existing).map(([path, value]) => ({
    function: 'exists',
    args: [{ exactValue: path }],
    result: { value },
  }))
  return [...gets, ...exists]
}

/** Один случай. `resource` — что лежит сейчас, `data` — что пишут. */
function tc(expectation, method, path, auth, { resource, data, time } = {}) {
  const request = { auth: auth ? { uid: auth, token: { sub: auth } } : null, path: doc(path), method }
  if (time) request.time = time
  const c = { expectation, request, functionMocks: mocks() }
  if (resource) c.resource = { data: resource }
  if (data) c.request.resource = { data }
  return c
}

const T = later
const ASK = { status: 'queued', say: null, calls: null, prompt: 'почему не едет', moduleId: 'blocks', mode: 'hint', snapshot: { program: 'x' }, expiresAt: T }
const PARENT = { role: 'parent', approved: false, childrenCount: 1, childrenUsed: 0, email: 'a@b', displayName: 'A' }
const ADMIN = 'admin-uid'
const NOW = new Date().toISOString()
const SKIN = { chassis: 'rover', body: '#3b82f6', accent: '#ffd23f', eye: '#38bdf8', decal: 'star' }
const BRAIN = { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }] }, { when: { id: 'always' }, do: [{ id: 'forward' }] }] }
const ENTRY = { uid: GUEST, childId: 'c5', name: 'Быстрый Барс', skin: SKIN, brain: BRAIN, status: 'queued', attempt: 1, submittedAt: NOW, core: '0.2.0' }
const JUDGED = { ...ENTRY, status: 'done', score: 90, measures: { finished: 1, ticks: 10, stars: 0, crashes: 0, bumps: 0, rules: 2, dist: 2 }, traceHash: 'abcd', judgedAt: NOW }
const CHALLENGE = world[doc('arena/w1')]
const entryCase = (exp, over, opts = {}) => tc(exp, 'create', `arena/w1/entries/${GUEST}_c5`, GUEST, { data: { ...ENTRY, ...over }, time: NOW, ...opts })
const resubmit = (exp, resource, over, opts = {}) => tc(exp, 'update', `arena/w1/entries/${GUEST}_c5`, GUEST, { resource, data: { ...resource, ...ENTRY, ...over }, time: NOW, ...opts })

const cases = [
  // ── арена: задания
  ['вошедший читает открытое задание', tc('ALLOW', 'get', 'arena/w1', GUEST, { resource: CHALLENGE })],
  ['без входа задание не читается', tc('DENY', 'get', 'arena/w1', null, { resource: CHALLENGE })],
  ['черновик детям не виден', tc('DENY', 'get', 'arena/w2', GUEST, { resource: world[doc('arena/w2')] })],
  ['черновик виден админу', tc('ALLOW', 'get', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')] })],
  ['задание заводит админ, только черновиком', tc('ALLOW', 'create', 'arena/w9', ADMIN, { data: { ...world[doc('arena/w2')], status: 'draft' } })],
  ['задание сразу open — нет', tc('DENY', 'create', 'arena/w9', ADMIN, { data: { ...world[doc('arena/w2')], status: 'open' } })],
  ['родитель задание не заводит', tc('DENY', 'create', 'arena/w9', HOST, { data: world[doc('arena/w2')] })],
  ['лимит правил больше восьми — нет', tc('DENY', 'create', 'arena/w9', ADMIN, { data: { ...world[doc('arena/w2')], limits: { maxRules: 9 } } })],
  ['админ открывает задание', tc('ALLOW', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], status: 'open' } })],
  ['задание со случайной картой — да', tc('ALLOW', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], mapMode: 'random' } })],
  ['задание с чужим режимом карты — нет', tc('DENY', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], mapMode: 'lottery' } })],
  ['настройки игры: секунды парковки — да', tc('ALLOW', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], params: { park: 3, obstacles: 2, gaps: 1 } } })],
  ['настройки игры: пустые — да', tc('ALLOW', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], params: {} } })],
  ['настройки игры: чужой ключ — нет', tc('DENY', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], params: { magic: 1 } } })],
  ['настройки игры: парковка дольше десяти секунд — нет', tc('DENY', 'update', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')], data: { ...world[doc('arena/w2')], params: { park: 99 } } })],
  ['попытка с блоком линии в задании линии — да', tc('ALLOW', 'create', `arena/w4/entries/${GUEST}_c5`, GUEST, { data: { ...ENTRY, brain: { v: 3, rules: [{ when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] }, { when: { id: 'always' }, do: [{ id: 'forward' }] }] } }, time: NOW })],
  ['админ не пишет итоги сам', tc('DENY', 'update', 'arena/w1', ADMIN, { resource: CHALLENGE, data: { ...CHALLENGE, results: { top: [] } } })],
  ['админ не ставит done руками', tc('DENY', 'update', 'arena/w1', ADMIN, { resource: CHALLENGE, data: { ...CHALLENGE, status: 'done' } })],
  ['у готового задания можно поправить название', tc('ALLOW', 'update', 'arena/w3', ADMIN, { resource: world[doc('arena/w3')], data: { ...world[doc('arena/w3')], title: 'Итоги недели' } })],
  ['удалить можно только черновик', tc('ALLOW', 'delete', 'arena/w2', ADMIN, { resource: world[doc('arena/w2')] })],
  ['открытое задание не удаляется', tc('DENY', 'delete', 'arena/w1', ADMIN, { resource: CHALLENGE })],
  // ── арена: попытки
  ['попытку кладёт родитель за своего ребёнка', entryCase('ALLOW', {})],
  ['попытка за чужого ребёнка — нет', tc('DENY', 'create', `arena/w1/entries/${HOST}_c1`, GUEST, { data: { ...ENTRY, uid: HOST, childId: 'c1' }, time: NOW })],
  ['попытка за несуществующего ребёнка — нет', tc('DENY', 'create', `arena/w1/entries/${GUEST}_nope`, GUEST, { data: { ...ENTRY, childId: 'nope' }, time: NOW })],
  ['имя документа = uid_child', tc('DENY', 'create', `arena/w1/entries/${GUEST}_zzz`, GUEST, { data: ENTRY, time: NOW })],
  ['попытка со счётом — нет', entryCase('DENY', { score: 999 })],
  ['попытка не queued — нет', entryCase('DENY', { status: 'done' })],
  ['попытка с чужим блоком — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'take' }] }] } })],
  ['попытка длиннее лимита — нет', entryCase('DENY', { brain: { v: 3, rules: [BRAIN.rules[1], BRAIN.rules[1], BRAIN.rules[1], BRAIN.rules[1]] } })],
  ['попытка с пустым мозгом — нет', entryCase('DENY', { brain: { v: 3, rules: [] } })],
  ['попытка со странным вариантом — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'turn', arg: 'up' }] }] } })],
  ['датчик со стороной и «ехать вперёд медленно» — да', entryCase('ALLOW', { brain: { v: 3, rules: [{ when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }, { when: { id: 'always' }, do: [{ id: 'forward' }] }] } })],
  ['попытка с лишним полем в правиле — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }], hack: 1 }] } })],
  ['скрипт из трёх действий — да', entryCase('ALLOW', { brain: { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] }] } })],
  ['скрипт из восьми действий — да', entryCase('ALLOW', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: new Array(8).fill({ id: 'forward' }) }] } })],
  ['скрипт из девяти действий — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: new Array(9).fill({ id: 'forward' }) }] } })],
  ['«если — иначе» внутри скрипта — да', entryCase('ALLOW', { brain: { v: 3, rules: [{ when: { id: 'wall', arg: 'ahead' }, do: [{ if: { id: 'wall', arg: 'left' }, then: [{ id: 'turn', arg: 'right' }], else: [{ id: 'turn', arg: 'left' }] }] }] } })],
  ['шаг без id и без управления — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ then: [{ id: 'forward' }] }] }] } })],
  ['пустой список действий — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: [] }] } })],
  ['чужой блок вторым действием — нет', entryCase('DENY', { brain: { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }, { id: 'take' }] }] } })],
  ['мозг первой версии — нет', entryCase('DENY', { brain: { v: 1, rules: [{ when: { id: 'always' }, do: { id: 'forward' } }] } })],
  ['мозг второй версии — нет', entryCase('DENY', { brain: { v: 2, rules: [{ when: { id: 'wall-ahead' }, do: [{ id: 'around', arg: 'left' }] }] } })],
  ['вопрос Бипу с арены', tc('ALLOW', 'create', `users/${GUEST}/asks/a1`, GUEST, { data: { ...ASK, moduleId: 'arena' } })],
  ['вопрос Бипу из урока (ролик, слайды)', tc('ALLOW', 'create', `users/${GUEST}/asks/a1`, GUEST, { data: { ...ASK, moduleId: 'lesson' } })],
  ['имя не из списков — нет', entryCase('DENY', { name: 'Вася Пупкин' })],
  ['цвет не hex — нет', entryCase('DENY', { skin: { ...SKIN, body: 'red' } })],
  ['шасси не из списка — нет', entryCase('DENY', { skin: { ...SKIN, chassis: 'tank' } })],
  ['время отправки не серверное — нет', entryCase('DENY', { submittedAt: new Date(Date.now() - 3600_000).toISOString() })],
  ['после срока — нет', tc('DENY', 'create', `arena/w0/entries/${GUEST}_c5`, GUEST, { data: ENTRY, time: NOW })],
  ['в черновик — нет', tc('DENY', 'create', `arena/w2/entries/${GUEST}_c5`, GUEST, { data: ENTRY, time: NOW })],
  ['в подведённое — нет', tc('DENY', 'create', `arena/w3/entries/${GUEST}_c5`, GUEST, { data: ENTRY, time: NOW })],
  ['первая попытка с attempt 2 — нет', entryCase('DENY', { attempt: 2 })],
  ['переотправка после вердикта', resubmit('ALLOW', JUDGED, { attempt: 2 })],
  ['переотправка, пока судья смотрит — нет', resubmit('DENY', { ...JUDGED, status: 'judging' }, { attempt: 2 })],
  ['переотправка без +1 — нет', resubmit('DENY', JUDGED, { attempt: 1 })],
  ['переотправка с подменой счёта — нет', resubmit('DENY', JUDGED, { attempt: 2, score: 1000 })],
  ['тридцать первая попытка — нет', resubmit('DENY', { ...JUDGED, attempt: 30 }, { attempt: 31 })],
  ['чужую попытку не переотправить', tc('DENY', 'update', `arena/w1/entries/${GUEST}_c5`, HOST, { resource: JUDGED, data: { ...JUDGED, attempt: 2, status: 'queued', submittedAt: NOW }, time: NOW })],
  ['чужая попытка читается (лобби)', tc('ALLOW', 'get', `arena/w1/entries/${GUEST}_c5`, HOST, { resource: JUDGED })],
  ['попытки не удаляются', tc('DENY', 'delete', `arena/w1/entries/${GUEST}_c5`, GUEST, { resource: JUDGED })],
  ['админ возвращает попытку судье', tc('ALLOW', 'update', `arena/w1/entries/${GUEST}_c5`, ADMIN, { resource: { ...JUDGED, status: 'failed' }, data: { ...JUDGED, status: 'queued', judgeTries: 0, error: null } })],
  ['админ не правит счёт', tc('DENY', 'update', `arena/w1/entries/${GUEST}_c5`, ADMIN, { resource: JUDGED, data: { ...JUDGED, score: 1 } })],
  // ── ссылка на игру
  ['гость читает игру по ссылке', tc('ALLOW', 'get', 'games/g1', GUEST, { resource: world[doc('games/g1')] })],
  ['гость не читает приватную', tc('DENY', 'get', 'games/g2', GUEST, { resource: world[doc('games/g2')] })],
  ['без входа нельзя', tc('DENY', 'get', 'games/g1', null, { resource: world[doc('games/g1')] })],
  ['хозяин открывает ссылку', tc('ALLOW', 'update', 'games/g2', HOST, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], visibility: 'link' } })],
  // ── каталог: опубликовать, убрать, взять себе
  ['хозяин выкладывает в каталог', tc('ALLOW', 'update', 'games/g2', HOST, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], visibility: 'public', authorName: 'Айгерим', authorChampion: 'cat' } })],
  ['хозяин убирает из каталога', tc('ALLOW', 'update', 'games/g3', HOST, { resource: world[doc('games/g3')], data: { ...world[doc('games/g3')], visibility: 'private' } })],
  ['чужой не выкладывает чужую', tc('DENY', 'update', 'games/g2', GUEST, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], visibility: 'public' } })],
  ['имя автора длиннее 24 — нет', tc('DENY', 'update', 'games/g2', HOST, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], visibility: 'public', authorName: 'а'.repeat(25) } })],
  ['убранную взрослым не выложить заново', tc('DENY', 'update', 'games/g4', HOST, { resource: world[doc('games/g4')], data: { ...world[doc('games/g4')], visibility: 'public' } })],
  ['убранную можно править дальше', tc('ALLOW', 'update', 'games/g4', HOST, { resource: world[doc('games/g4')], data: { ...world[doc('games/g4')], title: 'Другое имя' } })],
  ['ребёнок не снимает отметку взрослого', tc('DENY', 'update', 'games/g4', HOST, { resource: world[doc('games/g4')], data: { ...world[doc('games/g4')], blocked: false } })],
  ['взрослый убирает из каталога', tc('ALLOW', 'update', 'games/g3', ADMIN, { resource: world[doc('games/g3')], data: { ...world[doc('games/g3')], visibility: 'private', blocked: true } })],
  ['взрослый не переписывает чужую игру', tc('DENY', 'update', 'games/g3', ADMIN, { resource: world[doc('games/g3')], data: { ...world[doc('games/g3')], title: 'Не моё дело' } })],
  ['взрослый не выкладывает за ребёнка', tc('DENY', 'update', 'games/g2', ADMIN, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], visibility: 'public' } })],
  ['недописанную в каталог — нет', tc('DENY', 'update', 'games/g5', HOST, { resource: world[doc('games/g5')], data: { ...world[doc('games/g5')], visibility: 'public' } })],
  ['чужой считает «взяли себе» +1', tc('ALLOW', 'update', 'games/g3', GUEST, { resource: world[doc('games/g3')], data: { ...world[doc('games/g3')], remixCount: 3 } })],
  ['по ссылке «взяли себе» не считается', tc('DENY', 'update', 'games/g1', GUEST, { resource: world[doc('games/g1')], data: { ...world[doc('games/g1')], remixCount: 1 } })],
  ['копия публичной рождается готовой', tc('ALLOW', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'ready', visibility: 'private', shape: 'world', playedCount: 0, version: 0, remixCount: 0, title: 'Догонялки', prompt: 'кот', files: { '/App.js': 'x' }, remixOf: 'g3', authorName: 'Аня', authorChampion: 'cat', blocked: false } })],
  ['копия не меняет форму источника', tc('DENY', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'ready', visibility: 'private', shape: 'solo', playedCount: 0, version: 0, remixCount: 0, title: 'Догонялки', prompt: 'кот', files: { '/App.js': 'x' }, remixOf: 'g3', authorName: 'Аня', authorChampion: 'cat', blocked: false } })],
  ['своя игра сразу ready — нет', tc('DENY', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'ready', visibility: 'private', shape: 'solo', playedCount: 0, version: 0, remixCount: 0, title: '', prompt: 'кот', files: { '/App.js': 'x' }, remixOf: null } })],
  ['копия сразу публичной — нет', tc('DENY', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'ready', visibility: 'public', shape: 'world', playedCount: 0, version: 0, remixCount: 0, title: 'Догонялки', prompt: 'кот', files: {}, remixOf: 'g3' } })],
  ['ремикс с просьбой — solo и queued', tc('ALLOW', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'queued', visibility: 'private', shape: 'solo', playedCount: 0, version: 0, remixCount: 0, title: 'Догонялки', prompt: 'пусть будет дракон', files: { '/App.js': 'x' }, remixOf: 'g3' } })],
  ['копия приватной — нет', tc('DENY', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'ready', visibility: 'private', shape: 'solo', playedCount: 0, version: 0, remixCount: 0, title: 'Одна', prompt: 'кот', files: {}, remixOf: 'g2' } })],
  ['хозяин не меняет форму', tc('DENY', 'update', 'games/g2', HOST, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], shape: 'world' } })],
  ['гость считает открытие +1', tc('ALLOW', 'update', 'games/g1', GUEST, { resource: world[doc('games/g1')], data: { ...world[doc('games/g1')], playedCount: 4 } })],
  ['гость не считает +2', tc('DENY', 'update', 'games/g1', GUEST, { resource: world[doc('games/g1')], data: { ...world[doc('games/g1')], playedCount: 5 } })],
  ['гость не трогает файлы', tc('DENY', 'update', 'games/g1', GUEST, { resource: world[doc('games/g1')], data: { ...world[doc('games/g1')], playedCount: 4, files: { '/App.js': 'x' } } })],
  ['гость не считает приватную', tc('DENY', 'update', 'games/g2', GUEST, { resource: world[doc('games/g2')], data: { ...world[doc('games/g2')], playedCount: 1 } })],
  ['новая игра — solo и без открытий', tc('ALLOW', 'create', 'games/g9', HOST, { data: { ownerUid: HOST, status: 'queued', visibility: 'private', shape: 'solo', playedCount: 0, version: 0, remixCount: 0, title: '', prompt: 'кот', files: {}, remixOf: null } })],
  ['новая игра сразу world — нельзя', tc('DENY', 'create', 'games/g9', HOST, { data: { ownerUid: HOST, status: 'queued', visibility: 'private', shape: 'world', playedCount: 0, version: 0, remixCount: 0, title: '', prompt: 'кот', files: {}, remixOf: null } })],
  ['просьба together', tc('ALLOW', 'create', 'games/g1/turns/t1', HOST, { data: { kind: 'together', prompt: 'вдвоём', status: 'queued' } })],
  // ── комната
  ['хозяин заводит комнату', tc('ALLOW', 'create', 'rooms/r9', HOST, { data: { hostUid: HOST, hostPlayerId: `${HOST}_c1`, status: 'lobby', shape: 'world', gameId: 'g1', code: 'ДОМ77', files: {}, expiresAt: T } })],
  ['чужой не заводит комнату на чужую игру', tc('DENY', 'create', 'rooms/r9', GUEST, { data: { hostUid: GUEST, hostPlayerId: `${GUEST}_c1`, status: 'lobby', shape: 'world', gameId: 'g1', code: 'ДОМ77', files: {}, expiresAt: T } })],
  ['комната не стартует сразу playing', tc('DENY', 'create', 'rooms/r9', HOST, { data: { hostUid: HOST, hostPlayerId: `${HOST}_c1`, status: 'playing', shape: 'world', gameId: 'g1', code: 'ДОМ77', files: {}, expiresAt: T } })],
  ['хозяин начинает партию', tc('ALLOW', 'update', 'rooms/r1', HOST, { resource: world[doc('rooms/r1')], data: { ...world[doc('rooms/r1')], status: 'playing' } })],
  ['гость не начинает партию', tc('DENY', 'update', 'rooms/r1', GUEST, { resource: world[doc('rooms/r1')], data: { ...world[doc('rooms/r1')], status: 'playing' } })],
  ['хозяин не подменяет файлы', tc('DENY', 'update', 'rooms/r1', HOST, { resource: world[doc('rooms/r1')], data: { ...world[doc('rooms/r1')], files: { '/App.js': 'x' } } })],
  ['гость читает комнату', tc('ALLOW', 'get', 'rooms/r1', GUEST, { resource: world[doc('rooms/r1')] })],
  ['комнаты не листаются', tc('DENY', 'list', 'rooms', GUEST)],
  // ── игроки
  ['гость записывает себя', tc('ALLOW', 'create', `rooms/r1/players/${GUEST}_c5`, GUEST, { data: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false } })],
  ['гость не записывает другого', tc('DENY', 'create', `rooms/r1/players/${HOST}_c1`, GUEST, { data: { uid: HOST, childId: 'c1', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false } })],
  ['имя документа = uid_child', tc('DENY', 'create', `rooms/r1/players/${GUEST}_zzz`, GUEST, { data: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false } })],
  ['в закрытую не войти', tc('DENY', 'create', `rooms/r2/players/${GUEST}_c5`, GUEST, { data: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false } })],
  ['свои очки и готовность', tc('ALLOW', 'update', `rooms/r1/players/${GUEST}_c5`, GUEST, { resource: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false }, data: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: true, score: 12, left: false } })],
  ['чужие очки — нет', tc('DENY', 'update', `rooms/r1/players/${GUEST}_c5`, HOST, { resource: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false }, data: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 99, left: false } })],
  ['имя не переписать', tc('DENY', 'update', `rooms/r1/players/${GUEST}_c5`, GUEST, { resource: { uid: GUEST, childId: 'c5', name: 'Аня', champion: 'cat', ready: false, score: 0, left: false }, data: { uid: GUEST, childId: 'c5', name: 'Зло', champion: 'cat', ready: false, score: 0, left: false } })],
  // ── сигналы и код
  ['сигнал от себя', tc('ALLOW', 'create', 'rooms/r1/signals/s1', GUEST, { data: { uid: GUEST, from: `${GUEST}_c5`, to: `${HOST}_c1`, kind: 'answer', payload: 'v=0' } })],
  ['сигнал от чужого имени', tc('DENY', 'create', 'rooms/r1/signals/s1', GUEST, { data: { uid: HOST, from: `${HOST}_c1`, to: `${GUEST}_c5`, kind: 'offer', payload: 'v=0' } })],
  ['код заводит хозяин комнаты', tc('ALLOW', 'create', 'codes/КОТ42', HOST, { data: { roomId: 'r1', hostUid: HOST, expiresAt: T } })],
  ['код на чужую комнату — нет', tc('DENY', 'create', 'codes/КОТ42', GUEST, { data: { roomId: 'r1', hostUid: GUEST, expiresAt: T } })],
  ['код читает вошедший', tc('ALLOW', 'get', 'codes/КОТ42', GUEST, { resource: { roomId: 'r1', hostUid: HOST, expiresAt: T } })],
  // ── старое не сломано
  ['ремикс с приватной — нет', tc('DENY', 'create', 'games/g9', GUEST, { data: { ownerUid: GUEST, status: 'queued', visibility: 'private', shape: 'solo', playedCount: 0, version: 0, remixCount: 0, title: '', prompt: 'кот', files: {}, remixOf: 'g2' } })],
  ['квоту не пишет никто', tc('DENY', 'update', `users/${HOST}/quota/2026-09-04`, HOST, { resource: { games: 1 }, data: { games: 0 } })],
  // ── Бип
  ['вопрос Бипу кладёт владелец', tc('ALLOW', 'create', `users/${HOST}/asks/a1`, HOST, { data: ASK })],
  ['вопрос в чужой аккаунт — нет', tc('DENY', 'create', `users/${HOST}/asks/a1`, GUEST, { data: ASK })],
  ['вопрос не рождается done', tc('DENY', 'create', `users/${HOST}/asks/a1`, HOST, { data: { ...ASK, status: 'done' } })],
  ['вопрос с готовыми calls — нет', tc('DENY', 'create', `users/${HOST}/asks/a1`, HOST, { data: { ...ASK, calls: [{ tool: 'set_field' }] } })],
  ['вопрос с готовым say — нет', tc('DENY', 'create', `users/${HOST}/asks/a1`, HOST, { data: { ...ASK, say: 'привет' } })],
  ['вопрос в неизвестный модуль — нет', tc('DENY', 'create', `users/${HOST}/asks/a1`, HOST, { data: { ...ASK, moduleId: 'root' } })],
  ['вопрос без срока жизни — нет', tc('DENY', 'create', `users/${HOST}/asks/a1`, HOST, { data: { ...ASK, expiresAt: null } })],
  ['вопрос длиннее 1000 — нет', tc('DENY', 'create', `users/${HOST}/asks/a1`, HOST, { data: { ...ASK, prompt: 'а'.repeat(1001) } })],
  ['ответ клиент не пишет', tc('DENY', 'update', `users/${HOST}/asks/a1`, HOST, { resource: ASK, data: { ...ASK, status: 'done', say: 'ок' } })],
  ['стереть свои вопросы — можно', tc('ALLOW', 'delete', `users/${HOST}/asks/a1`, HOST, { resource: ASK })],
  ['чужие вопросы не читаются', tc('DENY', 'get', `users/${HOST}/asks/a1`, GUEST, { resource: ASK })],
  ['согласие на Бипа ставит родитель', tc('ALLOW', 'update', `users/${HOST}`, HOST, { resource: PARENT, data: { ...PARENT, assist: true } })],
  ['согласие не снимает оплату', tc('DENY', 'update', `users/${HOST}`, HOST, { resource: PARENT, data: { ...PARENT, assist: true, approved: true } })],
]

async function main() {
  const file = process.argv[2] ?? 'firestore.rules'
  const source = readFileSync(file, 'utf8')
  const token = await accessToken()
  const res = await fetch(`https://firebaserules.googleapis.com/v1/projects/${PROJECT}:test`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      source: { files: [{ name: 'firestore.rules', content: source }] },
      testSuite: { testCases: cases.map(([, c]) => c) },
    }),
  })
  const json = await res.json()
  if (!res.ok) {
    console.error(JSON.stringify(json, null, 2))
    process.exit(1)
  }
  if (json.issues?.length) {
    console.error('правила не компилируются:', JSON.stringify(json.issues, null, 2))
    process.exit(1)
  }
  let bad = 0
  json.testResults.forEach((r, i) => {
    const ok = r.state === 'SUCCESS'
    if (!ok) bad++
    console.log(`${ok ? '✓' : '✗'} ${cases[i][0]}${ok ? '' : ` — ${r.state} ${(r.debugMessages ?? []).join(' | ')} ${(r.errorPosition ? JSON.stringify(r.errorPosition) : '')}`}`)
  })
  console.log(bad === 0 ? `\nвсе ${cases.length} случаев прошли` : `\nне прошло: ${bad}`)
  process.exit(bad === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
