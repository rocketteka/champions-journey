/**
 * Завести задание лиги без админки — с макбука, токеном Firebase CLI.
 *
 * Зачем: первый сезон стоит собрать заранее, «двенадцать заданий на полке»
 * (ARENA-CONCEPT), а ещё это способ проверить лигу живьём до того, как
 * админка выкачена. Берёт трассу песочницы, считает эталон тем же ядром и
 * кладёт документ через REST — правила базы такой токен обходит, как и
 * Admin SDK, поэтому это инструмент организатора, а не клиента.
 *
 *   node scripts/arena-seed.mjs --track forest --week 1 --hours 72 --status open
 *   node scripts/arena-seed.mjs --track stars --week 2 --status draft
 *   node scripts/arena-seed.mjs --track maze --title "Лабиринт" --week 1
 *   node scripts/arena-seed.mjs --track maze-random --week 2 --status draft   # карта у каждого своя
 *   node scripts/arena-seed.mjs --track sprint --scoring '{"finished":100,"ticks":-3}'
 *   node scripts/arena-seed.mjs --track line --week 3                              # робот по линии
 *   node scripts/arena-seed.mjs --track line-hard --week 4 --status draft          # линия со столбиками и разрывами
 *   node scripts/arena-seed.mjs --track mission --week 5                           # парковка, кубик, домой
 *
 * Несколько турниров разом — это просто несколько запусков: у каждого
 * своя трасса, свои блоки и свои веса, дети выбирают в лобби.
 *   node scripts/arena-seed.mjs --get <id>          # прочитать документ
 *   node scripts/arena-seed.mjs --entries <id>      # попытки и их статусы
 */
import { accessToken, PROJECT } from './cli-token.mjs'
import { challengeById, CORE_VERSION, maze, referenceOf } from '../shared/arena/index.ts'

/**
 * Лабиринт — не из песочницы: своя карта и своя дисциплина. Спираль по
 * часовой: «стена впереди — повернуть направо» проходит её тремя правилами,
 * а «всегда вперёд» встаёт на первом же углу.
 */
const MAZE = {
  id: 'maze',
  title: 'Лабиринт',
  discipline: 'maze',
  map: [
    '################',
    '#S.............#',
    '##############.#',
    '#...........F#.#',
    '#.############.#',
    '#..............#',
    '################',
  ],
  blocks: maze.blocks,
  limits: { maxRules: 4 },
  scoring: { finished: 100, ticks: -1, bumps: -5, rules: -2 },
  seed: 3131,
  core: CORE_VERSION,
}

/** Кандидаты в эталон, от умного к простому: берём первый, что по правилам и доезжает. */
const BRAINS = {
  race: [
    [
      { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
      { when: { id: 'star', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] },
      { when: { id: 'star', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }] },
      { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
    [
      { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
      { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
    [
      { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
    [{ when: { id: 'always' }, do: [{ id: 'forward' }] }],
  ],
  maze: [
    [
      { when: { id: 'free', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }] },
      { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
    [
      { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
  ],
  // Робот по линии из одного датчика с тремя сторонами; со столбиком впереди — объезд с возвратом на линию, выше линии.
  line: [
    [
      {
        when: { id: 'wall', arg: 'ahead' },
        do: [
          { id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'forward' },
          { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' },
        ],
      },
      { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
      { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] },
      { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
    [
      { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
      { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] },
      { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
  ],
  // Станции — правилами, дорога — датчиками линии.
  mission: [
    [
      { when: { id: 'park', arg: 'under' }, do: [{ id: 'stop' }] },
      { when: { id: 'cube', arg: 'under' }, do: [{ id: 'take' }] },
      { when: { id: 'blue', arg: 'under' }, do: [{ id: 'drop' }] },
      { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] },
      { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] },
      { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] },
      { when: { id: 'always' }, do: [{ id: 'forward' }] },
    ],
  ],
}

function pickReference(challenge) {
  for (const rules of BRAINS[challenge.discipline] ?? []) {
    try {
      const ref = referenceOf(challenge, { v: 3, rules })
      if (ref.finished) return ref
    } catch {
      /* не по правилам этого задания — следующий */
    }
  }
  throw new Error('ни один эталон не доезжает — задание не публикуем')
}

const args = process.argv.slice(2)
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : def
}

const ROOT = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`

/** JSON → значения Firestore. Нужны только те виды, что есть в задании. */
function encode(v) {
  if (v === null || v === undefined) return { nullValue: null }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } }
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } }
}

function decode(v) {
  if ('nullValue' in v) return null
  if ('booleanValue' in v) return v.booleanValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  if ('stringValue' in v) return v.stringValue
  if ('timestampValue' in v) return v.timestampValue
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode)
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, decode(x)]))
  return v
}

async function call(method, path, body) {
  const token = await accessToken()
  const res = await fetch(`${ROOT}/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json()
  if (!res.ok) throw new Error(JSON.stringify(json, null, 2))
  return json
}

async function main() {
  const get = opt('get')
  if (get) {
    const doc = await call('GET', `arena/${get}`)
    console.log(JSON.stringify(decode({ mapValue: { fields: doc.fields } }), null, 2))
    return
  }
  const entries = opt('entries')
  if (entries) {
    const list = await call('GET', `arena/${entries}/entries?pageSize=200`)
    for (const d of list.documents ?? []) {
      const e = decode({ mapValue: { fields: d.fields } })
      console.log(`${d.name.split('/').pop()}  ${e.status}  attempt ${e.attempt}  score ${e.score ?? '—'}  ${e.error ?? ''}`)
    }
    if (!list.documents?.length) console.log('попыток нет')
    return
  }

  const track = opt('track', 'forest')
  const base = track === 'maze' ? MAZE : challengeById(track)
  if (!base) throw new Error(`нет трассы ${track}: sprint | forest | stars | pick | maze | maze-random | race-random | line | line-random | line-hard | mission`)
  const title = opt('title', base.title)
  const scoring = opt('scoring') ? JSON.parse(opt('scoring')) : base.scoring
  const week = Number(opt('week', '1'))
  const hours = Number(opt('hours', '72'))
  const status = opt('status', 'open')
  const id = opt('id', `w${week}-${track}`)

  // Эталон — «умный» мозг из документа для гонки, правая рука для лабиринта.
  const withScoring = { ...base, scoring }
  const reference = pickReference(withScoring)
  const now = new Date()
  const doc = {
    title,
    blurb: opt('blurb', `${title}: собери мозг, посмотри заезд и отправь лучший!`),
    discipline: base.discipline,
    map: [...base.map],
    blocks: [...base.blocks],
    limits: { ...base.limits },
    scoring: { ...scoring },
    seed: base.seed,
    core: CORE_VERSION,
    // Случайная карта едет из песочницы как есть: судья и страница построят её по имени попытки.
    mapMode: base.mapMode ?? 'fixed',
    params: { ...(base.params ?? {}) },
    status,
    week,
    opensAt: now,
    closesAt: new Date(now.getTime() + hours * 3600_000),
    reference,
    results: null,
    createdAt: now,
    updatedAt: now,
  }
  await call('PATCH', `arena/${id}`, { fields: encode(doc).mapValue.fields })
  console.log(`arena/${id}: ${status}, неделя ${week}, эталон ${reference.score} очков за ${reference.ticks / 10} с`)
  console.log(`открыть: http://localhost:5173/arena.html?league=${id}`)
}

main().catch((err) => {
  console.error(err.message ?? err)
  process.exit(1)
})
