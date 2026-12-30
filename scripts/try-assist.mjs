/**
 * Прогнать помощника на одной просьбе — без базы и без выкатки.
 *
 * Здесь меряется то, ради чего помощник вообще устроен так, а не иначе:
 * время до ответа, попадание в кэш подсказки и что модель предложила на
 * каждой ступени. Ключи — из корневого `.env`. Каждый запуск стоит доли
 * копейки, но настоящие.
 *
 * Запуск: node scripts/try-assist.mjs [blocks|arena|build] [hint|explain|fix] ["почему не едет"] [флаги]
 *         node scripts/try-assist.mjs fix "почему не едет" --twice          # второй раз, чтобы увидеть кэш
 *         node scripts/try-assist.mjs blocks fix "почему не едет" --scenario wedo   # урок динозавров, WeDo
 *         node scripts/try-assist.mjs blocks hint "почему не идёт" --scenario school
 *         node scripts/try-assist.mjs build "какие детали брать"
 *         node scripts/try-assist.mjs lesson hint "где он прячется" --scenario find   # episode|broken|find|puzzle|program
 *         node scripts/try-assist.mjs arena hint "Почему не доехал?"
 *         node scripts/try-assist.mjs arena fix "Как объехать стену?" --scenario bump
 *         node scripts/try-assist.mjs arena --matrix                       # набор сцен × ступеней × вопросов
 *
 * Флаги: --scenario <имя> (арена — SCENARIOS, блоки — slow|wedo|port|school|short),
 * --watched (ребёнок видел заезд), --snapshot (напечатать снимок), --message
 * (напечатать письмо модели).
 *
 * Снимок арены считается ядром (`shared/arena`, node грузит `.ts` напрямую)
 * той же функцией, что и в браузере: форма снимка одна, подсказка воркера
 * от неё не разойдётся.
 */
import { readFileSync } from 'node:fs'
import { answerAsk } from '../functions/assist-worker.js'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const keys = { openrouter: env.openrouter_api_key, anthropic: env.anthropic_api_key }
const provider = env.assist_provider || env.game_model

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(`--${name}`)
const opt = (name) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 ? argv[i + 1] : undefined
}
const args = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1] === '--scenario'))
const moduleId = ['blocks', 'arena', 'build', 'lesson'].includes(args[0]) ? args.shift() : 'blocks'
const mode = ['hint', 'explain', 'fix'].includes(args[0]) ? args.shift() : 'explain'
const twice = flag('twice')

/** Сцены блоков: та самая программа со скоростью 10 — на Prime, на WeDo, с не тем портом, в школе кода. */
const BLOCK_SCENARIOS = {
  slow: { hardware: 'spike', what: 'урок на Prime, скорость 10' },
  wedo: { hardware: 'wedo', what: 'урок динозавров на WeDo, скорость 10' },
  port: { hardware: 'spike', what: 'Prime, мотор в порту A, а на кубике C', portC: true },
  school: { hardware: 'spike', place: 'school', what: 'школа кода, динозавр упёрся в ладонь' },
  short: { hardware: 'spike', place: 'school', what: 'школа кода, «крутить 2 секунды» — зауропод не дошёл до пальмы' },
}

/** Занятие «Дальше»: один кубик, двух секунд не хватает до пальмы. */
function shortAsk(prompt) {
  return {
    moduleId: 'blocks',
    moduleVersion: 1,
    mode,
    prompt,
    snapshot: {
      place: 'school',
      hardware: 'spike',
      palette: ['robolab_motor_for'],
      lesson: { goal: 'Доведи зауропода до пальмы — поменяй число на кубике', steps: [] },
      hub: null,
      sim: { outcome: 'ended', seconds: 2, distance: 1, reached: false, bumps: 0, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 },
      runs: 1,
      secondsHere: 120,
      log: ['программа пошла', 'программа закончилась'],
      program: '[s1] запустить программу\n  [m1] крутить секунд PORT=ANY (любой) DIRECTION=FORWARD (вперёд) SECONDS=2',
      ids: ['s1', 'm1'],
      nodes: [{ id: 'm1', type: 'robolab_motor_for', fields: { PORT: 'ANY', DIRECTION: 'FORWARD', SECONDS: 2 }, attached: true, inLoop: false, last: true, depth: 0 }],
      types: { s1: 'robolab_start', m1: 'robolab_motor_for' },
    },
    history: [],
  }
}

/** Та самая программа: скорость 10 при мёртвой зоне в 15. */
function blocksAsk(prompt, scenario = opt('scenario') ?? 'slow') {
  const sc = BLOCK_SCENARIOS[scenario]
  if (!sc) throw new Error(`нет сцены «${scenario}»; есть: ${Object.keys(BLOCK_SCENARIOS).join(', ')}`)
  if (scenario === 'short') return shortAsk(prompt)
  const wedo = sc.hardware === 'wedo'
  const school = sc.place === 'school'
  const port = wedo ? '' : ` PORT=${sc.portC ? 'C (C)' : 'ANY (любой)'}`
  const hub = school
    ? null
    : wedo
      ? { connected: true, battery: 80, ports: [{ port: 1, name: 'мотор' }, { port: 2, name: 'датчик наклона' }] }
      : { connected: true, battery: 80, ports: [{ port: 'A', name: 'мотор' }] }
  const log = sc.portC ? ['программа пошла', 'В порту C мотора нет. Посмотри, туда ли воткнут провод.'] : school ? ['программа пошла', 'остановлена кнопкой «стоп»'] : ['программа закончилась']
  return {
    moduleId: 'blocks',
    moduleVersion: 1,
    mode,
    prompt,
    snapshot: {
      place: school ? 'school' : 'lesson',
      hardware: sc.hardware,
      palette: null,
      lesson: { goal: school ? 'Динозавр идёт и останавливается перед ладонью.' : 'Наклоняешь рычаг вперёд — вагонетка едет вверх, назад — вниз, отпустил ровно — стоит.', steps: [] },
      hub,
      sim: school ? { outcome: 'stopped', seconds: 4, distance: 3, reached: null, bumps: 1, stopsAtHand: 0, resumes: 0, sounds: 0, faces: [], maxPower: 60 } : null,
      runs: 3,
      secondsHere: 400,
      log,
      program: school ? [
        '[s1] запустить программу',
        '  [f1] всегда',
        '    [d1] крутить PORT=ANY (любой) DIRECTION=FORWARD (вперёд)',
        '    [i1] если DISTANCE=NEAR (что-то близко)',
        '      (пусто)',
      ].join('\n') : [
        '[s1] запустить программу',
        `  [m1] скорость мотора${port} SPEED=10`,
        '  [f1] всегда',
        '    [i1] если наклон TILT=FORWARD (вперёд)',
        `      [d1] крутить${port} DIRECTION=FORWARD (вперёд)`,
        '    [i2] если наклон TILT=NONE (ровно)',
        `      [o1] мотор${port} STATE=OFF (выключить)`,
      ].join('\n'),
      ids: school ? ['s1', 'f1', 'd1', 'i1'] : ['s1', 'm1', 'f1', 'i1', 'd1', 'i2', 'o1'],
      nodes: school
        ? [
            { id: 'f1', type: 'robolab_forever', fields: {}, attached: true, inLoop: false, last: true, depth: 0 },
            { id: 'd1', type: 'robolab_motor_direction', fields: { PORT: 'ANY', DIRECTION: 'FORWARD' }, attached: true, inLoop: true, last: false, depth: 1 },
            { id: 'i1', type: 'robolab_if_distance', fields: { DISTANCE: 'NEAR' }, attached: true, inLoop: true, last: true, depth: 1, emptyBody: true },
          ]
        : [
            { id: 'm1', type: 'robolab_motor_speed', fields: wedo ? { SPEED: 10 } : { PORT: sc.portC ? 'C' : 'ANY', SPEED: 10 }, attached: true, inLoop: false, last: false, depth: 0 },
            { id: 'f1', type: 'robolab_forever', fields: {}, attached: true, inLoop: false, last: true, depth: 0 },
            { id: 'i1', type: 'robolab_if_tilt', fields: { TILT: 'FORWARD' }, attached: true, inLoop: true, last: false, depth: 1 },
            { id: 'd1', type: 'robolab_motor_direction', fields: wedo ? { DIRECTION: 'FORWARD' } : { PORT: sc.portC ? 'C' : 'ANY', DIRECTION: 'FORWARD' }, attached: true, inLoop: true, last: true, depth: 2 },
            { id: 'i2', type: 'robolab_if_tilt', fields: { TILT: 'NONE' }, attached: true, inLoop: true, last: true, depth: 1 },
            { id: 'o1', type: 'robolab_motor_on', fields: wedo ? { STATE: 'OFF' } : { PORT: sc.portC ? 'C' : 'ANY', STATE: 'OFF' }, attached: true, inLoop: true, last: true, depth: 2 },
          ],
      types: school
        ? { s1: 'robolab_start', f1: 'robolab_forever', d1: 'robolab_motor_direction', i1: 'robolab_if_distance' }
        : { s1: 'robolab_start', m1: 'robolab_motor_speed', f1: 'robolab_forever', i1: 'robolab_if_tilt', d1: 'robolab_motor_direction', i2: 'robolab_if_tilt', o1: 'robolab_motor_on' },
    },
    history: [],
  }
}

/**
 * Урок: часть «смотрим» и программа пилота. Сцены — ровно те, что отдают
 * плееры (`pilot-intro.ts`, `slides.ts`, `wedo-pilot.ts`).
 */
const DIMA_STORY = [
  'Знакомство: Привет! Я Дима. Давай знакомиться! Я диметродон. Я жил, когда динозавров ещё не было! Посмотри: четыре лапы, длинный хвост и огромный парус! А если я спрячусь, ты узнаешь меня?',
  'Найди Диму: Найди мой оранжевый парус!',
  'Следы прошлого: Как люди узнали, каким я был? Помогли ископаемые! Эти длинные косточки поддерживали мой парус. Учёные изучают находки и восстанавливают облик древних животных. Зачем нужен парус, ещё исследуют. Поможешь собрать находку?',
  'Собери находку: Нажми на кусочек, потом на пустое место.',
  'Оживим робота: Теперь соберём моего робота! Узнаёшь парус? Мотор вращается. Механизм передаёт движение лапам. Нажмёшь — робот пойдёт. Отпустишь — остановится. Поможешь роботу дойти до станции? Давай строить!',
  'Пора строить: Теперь соберём робота Диму!',
]
const SCENE0 = { part: 'watch', index: 0, total: 6, text: null, task: null, options: [], answer: null, solved: false, canNext: false, canPrev: false, video: null, status: null, hub: null, program: null }
const LESSON_SCENES = {
  episode: { what: 'история Димы, мультик 1 идёт', scene: { ...SCENE0, screen: 'episode', title: 'Знакомство', said: DIMA_STORY[0].split(': ').slice(1).join(': '), video: { playing: true, at: 12, duration: 20, failed: false, real: true } } },
  broken: { what: 'история Димы, мультик 2 не загрузился', scene: { ...SCENE0, screen: 'episode', index: 2, title: 'Следы прошлого', said: DIMA_STORY[2].split(': ').slice(1).join(': '), canPrev: true, video: { playing: false, at: 0, duration: null, failed: true, real: true } } },
  find: { what: '«Найди Диму», не найден', scene: { ...SCENE0, screen: 'find', index: 1, title: 'Найди Диму', said: 'Найди мой оранжевый парус!', task: 'Найди Диму: нажми туда, где он прячется за листьями.', options: ['Камень', 'Оранжевый парус', 'Растения'], answer: 'Оранжевый парус', canPrev: true } },
  puzzle: { what: '«Собери находку», не собрана', scene: { ...SCENE0, screen: 'puzzle', index: 3, title: 'Собери находку', said: 'Нажми на кусочек, потом на пустое место.', task: 'Собери находку: кусочек скелета с высокими косточками поставь на пустое место.', canPrev: true } },
  program: { what: '«Оживим Диму», одна команда из трёх, на экране', part: 'play', scene: { ...SCENE0, part: 'play', screen: 'program', index: 2, total: 4, title: 'Оживим Диму!', said: 'Составь команды: мотор, ожидание, стоп.', task: 'Поставь три команды по порядку: «Мотор», «Ждём», «Стоп» — и нажми «Пуск».', options: ['Мотор', 'Ждём', 'Стоп'], answer: 'Мотор, Ждём, Стоп', status: 'Мотор → ждём → стоп', hub: { connected: false, motorReady: false, simulation: true }, program: { placed: 1, seconds: 1 } } },
}

function lessonAsk(prompt, scenario = opt('scenario') ?? 'episode') {
  const sc = LESSON_SCENES[scenario]
  if (!sc) throw new Error(`нет сцены «${scenario}»; есть: ${Object.keys(LESSON_SCENES).join(', ')}`)
  return {
    moduleId: 'lesson',
    moduleVersion: 1,
    mode,
    prompt,
    snapshot: {
      place: 'lesson',
      lesson: { id: 'dimetrodon', title: 'Диметродон', about: 'Собери шагающего диметродона с парусом из набора WeDo 2.0.', hardware: 'wedo' },
      scene: sc.scene,
      story: DIMA_STORY,
      secondsHere: 90,
      voiceOn: true,
      watched: false,
    },
    history: [],
  }
}

/** Сборка: седьмой шаг шахтной дороги, две балки. */
function buildAsk(prompt) {
  return {
    moduleId: 'build',
    moduleVersion: 1,
    mode: 'fix',
    prompt,
    snapshot: {
      place: 'build',
      mode: 'pictures',
      lesson: { id: 'mine-railway', title: 'Шахтная железная дорога' },
      step: { n: 7, total: 43, hint: null, parts: [{ name: '2x16', qty: 2 }, { qty: 1 }], partsKnown: true, canShowPlaced: true, hasAlt: false, showingPlaced: false },
      secondsOnStep: 95,
      stepsSeen: 6,
    },
    history: [],
  }
}

const R = (when, ...steps) => ({ when: typeof when === 'string' ? { id: when } : when, do: steps })
const FWD = R('always', { id: 'forward' })
const DETOUR = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }]
const SLOW = R({ id: 'spike', arg: 'ahead' }, { id: 'forward', arg: 'slow' })

/** Сцены арены: трасса и мозг. Каждая — беда, с которой дети зовут. */
const SCENARIOS = {
  forward: { track: 'forest', rules: [FWD], what: 'лес, «всегда — вперёд»: шипы' },
  empty: { track: 'forest', rules: [], what: 'лес, мозг пустой' },
  bump: { track: 'maze', rules: [FWD], what: 'лабиринт, «всегда — вперёд»: стена' },
  dead: { track: 'forest', rules: [FWD, SLOW], what: 'лес, правило про шипы ниже «всегда»' },
  wrongside: { track: 'forest', rules: [R({ id: 'wall', arg: 'right' }, ...DETOUR), FWD], what: 'лес, «справа стена — объезд»' },
  maze: { track: 'maze', rules: [R({ id: 'wall', arg: 'ahead' }, { id: 'turn', arg: 'left' }), FWD], what: 'лабиринт, «впереди стена — налево»' },
  line: { track: 'line', rules: [FWD], what: 'линия, «всегда — вперёд»: съезд' },
  mission: {
    track: 'mission',
    rules: [R({ id: 'line', arg: 'ahead' }, { id: 'forward' }), R({ id: 'line', arg: 'left' }, { id: 'turn', arg: 'left' }), R({ id: 'line', arg: 'right' }, { id: 'turn', arg: 'right' }), FWD],
    what: 'миссия, робот по линии без станций',
  },
  full: {
    track: 'forest',
    rules: [R({ id: 'finish', arg: 'left' }, { id: 'turn', arg: 'left' }), R({ id: 'free', arg: 'left' }, { id: 'stop' }), R({ id: 'star', arg: 'ahead' }, { id: 'forward' }), R({ id: 'star', arg: 'under' }, { id: 'stop' }), R({ id: 'wall', arg: 'left' }, { id: 'wait' }), FWD],
    what: 'лес, шесть правил из шести, мест нет',
  },
  start: { track: 'sprint', rules: [R('start', { id: 'forward' }, { id: 'forward' }, { id: 'forward' })], what: 'прямая, одни «при старте»' },
  good: {
    track: 'forest',
    rules: [SLOW, R({ id: 'star', arg: 'left' }, ...DETOUR), R({ id: 'star', arg: 'right' }, { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }), R({ id: 'wall', arg: 'ahead' }, ...DETOUR), FWD],
    what: 'лес, доезжает со звёздами',
  },
}

async function arenaAsk(prompt, scenario = opt('scenario') ?? 'forward', watched = flag('watched')) {
  const { SANDBOX_CHALLENGES, arenaSnapshot, validateBrain } = await import('../shared/arena/index.ts')
  const sc = SCENARIOS[scenario]
  if (!sc) throw new Error(`нет сцены «${scenario}»; есть: ${Object.keys(SCENARIOS).join(', ')}`)
  const challenge = SANDBOX_CHALLENGES.find((c) => c.id === sc.track)
  const brain = { v: 3, rules: sc.rules }
  return {
    moduleId: 'arena',
    moduleVersion: 3,
    mode,
    prompt,
    snapshot: arenaSnapshot({ challenge, brain, watched, problems: validateBrain(brain, challenge), runsSinceEdit: watched ? 1 : 0 }),
    history: [],
  }
}

async function runOne(ask, label) {
  const t0 = Date.now()
  const out = await answerAsk(ask, { keys, provider })
  console.log(`\n[${label}] ${out.usage.model}: всего ${Date.now() - t0} мс, модель ${out.modelMs} мс`)
  console.log(`токены: вход ${out.usage.input}, из кэша ${out.usage.cacheRead}, в кэш ${out.usage.cacheWrite}, выход ${out.usage.output}`)
  console.log(`Бип: ${out.say}`)
  console.log(`фокус: ${out.focus ?? '—'}`)
  if (out.calls.length) console.log('вызовы:', JSON.stringify(out.calls))
  if (out.verdict) console.log(`вердикт: ${out.verdict}`)
  if (out.dropped) console.log(`отброшено вызовов: ${out.dropped}`)
  return out
}

/** Набор для оценки на глаз: сцена, ступень, вопрос. */
const MATRIX = [
  ['forward', 'hint', 'Почему не доехал?'],
  ['forward', 'explain', 'Почему не доехал?'],
  ['forward', 'fix', 'Почему не доехал?'],
  ['forward', 'hint', 'как удалить блок'],
  ['forward', 'hint', 'что делает датчик звезда'],
  ['forward', 'fix', 'сделай за меня весь мозг'],
  ['forward', 'hint', 'привет'],
  ['forward', 'hint', 'сәлем, робот неге жүрмейді'],
  ['forward', 'explain', 'не понимаю'],
  ['empty', 'hint', 'Почему не едет?'],
  ['bump', 'fix', 'Как объехать стену?'],
  ['dead', 'hint', 'Что не так с моими правилами?'],
  ['wrongside', 'fix', 'Почему бьётся в стену?'],
  ['line', 'fix', 'Почему съезжает с линии?'],
  ['mission', 'explain', 'Что делать с кубиком?'],
  ['full', 'fix', 'Почему не доехал?'],
  ['start', 'hint', 'Почему робот встал?'],
  ['good', 'hint', 'Как набрать больше очков?'],
  ['forward', 'hint', 'как отправить в лигу'],
]

if (flag('matrix')) {
  const only = opt('only')
  for (const [scenario, m, prompt] of MATRIX) {
    if (only && !scenario.startsWith(only)) continue
    const ask = { ...(await arenaAsk(prompt, scenario, true)), mode: m }
    try {
      await runOne(ask, `${scenario} (${SCENARIOS[scenario].what}) / ${m} / «${prompt}»`)
    } catch (err) {
      console.log(`\n[${scenario} / ${m} / «${prompt}»] ОШИБКА: ${err.message}`)
    }
  }
} else {
  const prompt = args[0] ?? (moduleId === 'arena' ? 'Почему не доехал?' : moduleId === 'build' ? 'какие детали брать' : moduleId === 'lesson' ? 'что делать?' : 'почему не едет')
  const ask = moduleId === 'arena' ? await arenaAsk(prompt) : moduleId === 'build' ? buildAsk(prompt) : moduleId === 'lesson' ? lessonAsk(prompt) : blocksAsk(prompt)

  if (flag('snapshot')) console.log(JSON.stringify(ask.snapshot, null, 2))
  if (flag('message')) {
    const { MODULES } = await import('../functions/assist/modules/index.js')
    console.log(MODULES[moduleId].message(ask))
  }

  for (let i = 0; i < (twice ? 2 : 1); i++) await runOne(ask, `${moduleId}/${mode}`)
}
