/**
 * Бип в уроке — там, где у урока нет своего модуля: часть «смотрим» (ролик,
 * слайды, история Димы с заданиями) и простая программа пилота «Оживим Диму».
 *
 * Сборка и кубики уже с Бипом (`build`, `blocks`). А на первой части ребёнок
 * сидел один: ролик не играет, звука нет, «дальше» не нажимается, «а
 * диметродон — динозавр?» — и спросить некого, «?» молчал. Здесь то, что
 * отвечает без модели: вопрос про экран и медиа, «повтори», что делать
 * сейчас, подсказка к заданию по ступеням и короткие факты урока.
 *
 * Снимок сцены отдаёт плеер (`slides.ts`, `pilot-intro.ts`, `video.ts`,
 * `wedo-pilot.ts`): какой экран, что на нём написано, что прозвучало, какое
 * задание и ответ к нему. Ни DOM, ни плеера здесь нет — файл гоняется
 * `node --test` как есть и собирается в функции (`scripts/sync-shared.cjs`):
 * воркер берёт отсюда род вопроса и ответ, когда модель промахнулась.
 */

export type Mode = 'hint' | 'explain' | 'fix'

/** Какой экран урока на виду. */
export type Screen =
  // слайды колоды (`deck.ts`)
  | 'cover' | 'image' | 'video' | 'model' | 'quiz' | 'custom' | 'finish'
  // история Димы (`pilot-intro.ts`)
  | 'episode' | 'find' | 'puzzle' | 'ready'
  // ролик-заглушка (`video.ts`)
  | 'movie'
  // «Оживим Диму» (`wedo-pilot.ts`)
  | 'connect' | 'hold' | 'program' | 'done'

export interface Scene {
  /** Часть урока: смотрим или простая программа пилота. */
  readonly part: 'watch' | 'play'
  readonly screen: Screen
  /** Номер экрана с нуля и сколько их. */
  readonly index: number
  readonly total: number
  readonly title: string
  /** Что написано на экране — коротко. */
  readonly text: string | null
  /** Что прозвучало на этом экране: реплика слайда, слова героя в ролике. */
  readonly said: string | null
  /** Задание на экране словами, если есть. */
  readonly task: string | null
  /** Варианты ответа (вопрос, «найди Диму»). Слева направо, как на экране. */
  readonly options: readonly string[]
  /** Верный вариант — для подсказки по ступеням, ребёнку сразу не говорится. */
  readonly answer: string | null
  /** Задание экрана выполнено. */
  readonly solved: boolean
  /** Кнопка «дальше» живая. */
  readonly canNext: boolean
  readonly canPrev: boolean
  /** Ролик на экране. `real` — настоящее видео, не заглушка. */
  readonly video: { readonly playing: boolean; readonly at: number; readonly duration: number | null; readonly failed: boolean; readonly real: boolean } | null
  /** Строка состояния («Подключи хаб WeDo 2.0») — у программы пилота. */
  readonly status: string | null
  /** Хаб у программы пилота. */
  readonly hub: { readonly connected: boolean; readonly motorReady: boolean; readonly simulation: boolean } | null
  /** Программа пилота: сколько кубиков из трёх уже стоит и сколько секунд ждать. */
  readonly program: { readonly placed: number; readonly seconds: number } | null
}

export interface LessonSnapshot {
  readonly place: 'lesson'
  readonly lesson: { readonly id: string; readonly title: string; readonly about: string; readonly hardware: 'wedo' | 'spike' }
  readonly scene: Scene
  /** Что урок рассказывает целиком, по порядку: реплики слайдов и роликов. */
  readonly story: readonly string[]
  readonly secondsHere: number
  readonly voiceOn: boolean
  readonly watched: boolean
}

export interface LocalReply {
  readonly say: string
  readonly focus: string | null
  readonly calls: readonly never[]
}

/** Кнопки урока, на которые Бип показывает кольцом. Какие есть сейчас — решает страница. */
export const BUTTONS = [
  'next', 'prev', 'repeat', 'play', 'start', 'choices', 'piece', 'build', 'voice', 'bar', 'model', 'sun',
  'connect', 'demo', 'hold', 'halt', 'palette', 'durations', 'run', 'clear', 'finish',
] as const
export type Button = (typeof BUTTONS)[number]

export function normalize(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

const reply = (say: string, focus: string | null = null): LocalReply => ({ say, focus, calls: [] })

// ─── род вопроса ─────────────────────────────────────────────────────────────

export type AskKind =
  | 'greet' | 'unclear' | 'upset'
  | 'repeat' | 'media' | 'sound' | 'next' | 'back' | 'skip' | 'doing'
  | 'answer' | 'what' | 'hub'
  | 'fact' | 'other'

const GREET = /^(привет|здравствуй|салют|салем|сәлем|hi|hello|спасибо|рахмет|пока|до свидания|как дела|кто ты|ты кто|как тебя зовут)(?=\s|$)/
const UPSET = /(я (тупой|тупая|глупый|глупая|дурак|дура)|ничего не получа|надоело|не хочу больше|бесит|скучно|я не смогу|сдаюсь)/
const REPEAT = /(повтор|еще раз|не расслыш|не услыш|что (он|она|дима|бип|ты) сказал|что сказал|скажи снова|прочитай|не понял что)/
const SOUND = /(нет звука|без звука|звука нет|не слышно|не слышу|тихо|громче|звук)/
const MEDIA = /(видео|ролик|мультик|кино|фильм).*(не (играет|идет|работает|грузится|запускается|показывает|включается|открывается)|завис|черн|сломал|пропал)|(не (играет|грузится|запускается|показывает|открывается))|(черный экран|завис|крутится колесико|долго грузится)|(как (включить|запустить|посмотреть) (видео|ролик|мультик))/
const NEXT = /(что дальше|что делать|что теперь|куда (жать|нажать|нажимать)|как (дальше|идти дальше|перейти)|дальше не (нажимается|работает|идет)|не нажимается|кнопка (серая|не работает)|застрял|не могу дальше|как пройти)/
const BACK = /(назад|вернуться|предыдущ|пропустил|снова посмотреть)/
const SKIP = /(пропуст|уже смотрел|уже видел|не хочу смотреть|сразу собирать|сразу строить|скорее собирать)/
const ANSWER = /(какой (ответ|правильный)|правильный ответ|скажи ответ|подскажи|не знаю (ответ|какой|куда|где)|где (он|дима|парус|диметродон)|куда нажать|не могу найти|не нахожу|какую картинку|помоги|что выбрать|как (собрать|сложить|найти))/
const WHAT = /(что (мы )?(строим|будем (строить|собирать|делать))|какого робота|что собираем|зачем (мы )?(смотрим|это)|про что урок|что сегодня)/
const HUB = /(хаб|блютуз|bluetooth|подключ|мотор не|не едет|не идет|не шагает|не двигается|держ|кнопк[аиу] держи|на экране)/

/** Набор букв без слов: «asdfgh», «фывапр». Переспросить честнее, чем гадать. */
export function isGibberish(prompt: string): boolean {
  const n = normalize(prompt)
  if (!/\p{L}/u.test(n)) return false
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю']
  for (const word of n.split(' ')) {
    if (word.length < 4) continue
    for (const row of rows) {
      const back = [...row].reverse().join('')
      for (let i = 0; i + 4 <= word.length; i++) {
        const chunk = word.slice(i, i + 4)
        if (row.includes(chunk) || back.includes(chunk)) return true
      }
    }
    if (/[bcdfghjklmnpqrstvwxzбвгджзйклмнпрстфхцчшщ]{5,}/.test(word)) return true
  }
  return false
}

export function classify(prompt: string, s: LessonSnapshot): AskKind {
  const n = normalize(prompt)
  if (isGibberish(prompt)) return 'unclear'
  if (!n) return 'other'
  if (GREET.test(n) && n.length < 40) return 'greet'
  if (UPSET.test(n)) return 'upset'
  if (REPEAT.test(n)) return 'repeat'
  if (MEDIA.test(n)) return 'media'
  if (SOUND.test(n)) return 'sound'
  if (SKIP.test(n)) return 'skip'
  if (s.scene.part === 'play' && HUB.test(n)) return 'hub'
  if (ANSWER.test(n) && hasTask(s.scene)) return 'answer'
  if (NEXT.test(n)) return 'next'
  if (BACK.test(n)) return 'back'
  if (WHAT.test(n)) return 'what'
  if (factFor(n, s)) return 'fact'
  return 'other'
}

const hasTask = (sc: Scene): boolean => Boolean(sc.task) && !sc.solved

// ─── факты урока ─────────────────────────────────────────────────────────────

interface Fact {
  readonly match: RegExp
  readonly say: string
  /** Для какого урока. Нет — для любого. */
  readonly lesson?: string
}

/**
 * Короткие проверенные факты — то, о чём дети спрашивают на ролике чаще
 * всего. Формулировки сверены с `docs/concepts/dimetrodon-pilot-60s.md`:
 * что не установлено наукой (зачем парус), не выдаём за точное.
 */
const FACTS: readonly Fact[] = [
  {
    lesson: 'dimetrodon',
    match: /(диметродон|дима|он).*(динозавр)|(динозавр ли|это динозавр)/,
    say: 'Нет, диметродон — не динозавр! Он жил ещё раньше первых динозавров, почти триста миллионов лет назад.',
  },
  {
    lesson: 'dimetrodon',
    match: /(зачем|для чего|почему).*(парус)|(парус).*(зачем|для чего|нужен)/,
    say: 'Точно этого пока не знает никто — учёные ещё исследуют. Может, парус помогал греться на солнце или узнавать своих.',
  },
  {
    lesson: 'dimetrodon',
    match: /(как|откуда).*(узнали|знают|известно).*(выглядел|как(ой|им) (он )?был)|(ископаем|окамен|скелет|кости|косточк)/,
    say: 'Помогли ископаемые — окаменевшие кости в земле. Учёные нашли длинные косточки на спине: они держали парус.',
  },
  {
    lesson: 'dimetrodon',
    match: /(что|кого) (он )?(ел|ест|кушал)|хищник/,
    say: 'Диметродон был хищником: охотился на других древних животных.',
  },
  {
    lesson: 'dimetrodon',
    match: /(какой|какого|насколько) (он )?(большой|размер|длин|высок|огромн)|(размер|длина) (диметродона|димы)/,
    say: 'Самые большие диметродоны были длиной с легковую машину, а парус торчал выше тебя.',
  },
  {
    lesson: 'dimetrodon',
    match: /(когда|сколько лет назад|давно).*(жил|был)/,
    say: 'Диметродон жил почти триста миллионов лет назад — ещё до первых динозавров.',
  },
  {
    lesson: 'dimetrodon',
    match: /(кто такой|кто это|кто) (дима|диметродон)|(дима|диметродон) это кто/,
    say: 'Дима — диметродон, герой урока: четыре лапы, длинный хвост и огромный парус на спине. Сегодня соберём его робота.',
  },
  {
    lesson: 'dimetrodon',
    match: /(точк|секунд).*(что будет|зачем|что значит|что делают)|(что (будет|значит|делают)).*(точк)|(зачем|что делает) (кубик )?ждем/,
    say: 'Точки — сколько секунд ждать. Пока ждём, мотор крутится и робот идёт. Три точки — три секунды: робот пройдёт дальше.',
  },
  {
    match: /(как|почему) (робот|он|модель) (ходит|шагает|двигается|идет)|(зачем|что делает) мотор|(шестер|механизм)/,
    say: 'Мотор крутится, а шестерёнки и рычаги передают это движение лапам — так робот шагает.',
  },
  {
    match: /(что такое|зачем|что делает) хаб|(хаб|wedo) (это|что)/,
    say: 'Хаб — мозг робота: он получает программу с планшета и включает мотор.',
  },
]

function factFor(n: string, s: LessonSnapshot): Fact | null {
  return FACTS.find((f) => (!f.lesson || f.lesson === s.lesson.id) && f.match.test(n)) ?? null
}

// ─── что делать на этом экране ───────────────────────────────────────────────

const who = (s: LessonSnapshot): string => (s.lesson.id === 'dimetrodon' ? 'Диму' : 'робота')

/** Одна фраза: что сделать прямо сейчас, и куда показать. */
export function nowWhat(s: LessonSnapshot): LocalReply {
  const sc = s.scene
  switch (sc.screen) {
    case 'episode':
    case 'video':
    case 'movie':
      if (sc.video?.failed) return reply('Ролик не загрузился. Нажми на зелёный кружок ещё раз — попробуем снова.', 'play')
      if (!sc.video?.playing && !sc.canNext) return reply('Нажми на зелёный кружок — начнётся мультик. Досмотришь — пойдём дальше.', 'play')
      if (!sc.video?.playing) return reply('Нажми на зелёный кружок, чтобы смотреть, или зелёную стрелку — чтобы идти дальше.', sc.canNext ? 'next' : 'play')
      return reply(sc.canNext ? 'Смотри мультик. Когда закончится — жми зелёную стрелку.' : 'Смотри до конца — дальше откроется само.', null)
    case 'find':
      return sc.solved
        ? reply('Нашёл! Жми зелёную стрелку — идём дальше.', 'next')
        : reply('Дима спрятался. Найди его на картинке и нажми туда, где он прячется.', 'choices')
    case 'puzzle':
      return sc.solved
        ? reply('Находка собрана! Жми зелёную стрелку.', 'next')
        : reply('Нажми на кусочек скелета внизу, а потом на пустое место в картинке.', 'piece')
    case 'quiz':
      return sc.solved
        ? reply('Верно! Листай дальше зелёной стрелкой.', 'next')
        : reply('Нажми на картинку с правильным ответом. Ошибиться не страшно — попробуешь ещё.', 'choices')
    case 'cover':
      return reply('Жми на зелёный кружок — я расскажу, что сегодня построим.', 'start')
    case 'model':
      return reply('Покрути модель пальцем и рассмотри её. Потом жми зелёную стрелку.', 'next')
    case 'custom':
      return reply(sc.task ? `${sc.task} Потом жми зелёную стрелку.` : 'Попробуй потрогать картинку, а потом жми зелёную стрелку.', sc.task ? 'sun' : 'next')
    case 'finish':
    case 'ready':
      return reply(`Всё посмотрели! Жми большую зелёную кнопку — будем собирать ${who(s)}.`, 'build')
    case 'image':
      return reply('Послушай, что я рассказываю, и жми зелёную стрелку.', 'next')
    case 'connect':
      return reply('Включи хаб кнопкой на нём и нажми «Подключить WeDo». Хаба нет рядом — жми «На экране».', 'connect')
    case 'hold':
      return reply('Держи зелёную кнопку — робот идёт. Отпусти — остановится. Попробуй дойти до флажка.', 'hold')
    case 'program': {
      const placed = sc.program?.placed ?? 0
      if (placed < 3) {
        const nextBlock = ['«Мотор»', '«Ждём»', '«Стоп»'][placed]
        return reply(`Составь три команды по порядку: мотор, ждём, стоп. Сейчас нужен кубик ${nextBlock}.`, 'palette')
      }
      return reply('Команды готовы. Выбери, сколько ждать, — точки внизу — и жми «Пуск».', 'run')
    }
    case 'done':
      return reply('Получилось! Жми большую зелёную кнопку «Получилось!».', 'finish')
  }
}

/** Подсказка к заданию по ступеням: сначала наводка, потом почти ответ, потом ответ. */
export function answerHelp(s: LessonSnapshot, mode: Mode): LocalReply {
  const sc = s.scene
  if (sc.screen === 'find') {
    if (mode === 'hint') return reply('Посмотри внимательно: у Димы высокий оранжевый парус. Он торчит из-за листьев.', 'choices')
    const i = sc.answer ? sc.options.indexOf(sc.answer) : -1
    const where = i === 0 ? 'слева' : i === sc.options.length - 1 ? 'справа' : 'посередине'
    if (mode === 'explain') return reply(`Ищи оранжевый парус. Он ${where}.`, 'choices')
    return reply(`Нажми на кружок ${where} — там оранжевый парус Димы.`, 'choices')
  }
  if (sc.screen === 'puzzle') {
    if (mode === 'hint') return reply('Внизу лежит кусочек скелета. Нажми на него, а потом на пустое место в картинке.', 'piece')
    return reply('Сначала нажми на кусочек с высокими косточками внизу. Он станет выделенным. Потом нажми на пустое место в скелете — оно мигает.', 'piece')
  }
  if (sc.screen === 'quiz') {
    if (mode === 'hint') return reply(sc.said ? `Послушай вопрос ещё раз: ${sc.said}` : 'Послушай вопрос ещё раз и посмотри на картинки.', 'repeat')
    if (mode === 'explain' && sc.answer && sc.options.length > 2) {
      const wrong = sc.options.find((o) => o !== sc.answer)
      return reply(`«${wrong}» — точно нет. Выбирай из оставшихся.`, 'choices')
    }
    return sc.answer ? reply(`Правильный ответ — «${sc.answer}». Нажми на эту картинку.`, 'choices') : nowWhat(s)
  }
  if (sc.screen === 'program') return nowWhat(s)
  return nowWhat(s)
}

// ─── ответы ──────────────────────────────────────────────────────────────────

/** Готовые вопросы под то, что на экране. Нажать быстрее, чем напечатать. */
export function suggestAsks(s: LessonSnapshot): string[] {
  const sc = s.scene
  const out: string[] = []
  if (sc.video?.failed) out.push('Видео не играет')
  if (hasTask(sc)) out.push(sc.screen === 'find' ? 'Где он прячется?' : 'Подскажи')
  if (sc.part === 'play') out.push(sc.hub?.connected || sc.hub?.simulation ? 'Робот не идёт' : 'Как подключить хаб?')
  if (sc.video) out.push('Нет звука')
  out.push('Повтори')
  if (s.lesson.id === 'dimetrodon') out.push(sc.screen === 'puzzle' ? 'Зачем парус?' : 'Диметродон — динозавр?')
  out.push('Что делать дальше?')
  out.push('Что мы строим?')
  return out.filter((q, i) => out.indexOf(q) === i).slice(0, 4)
}

/**
 * Ответ, для которого модель не нужна: экран, медиа, «повтори», что делать,
 * известный факт. `null` — пусть думает модель.
 */
export function directAnswer(s: LessonSnapshot, prompt: string): LocalReply | null {
  const sc = s.scene
  const n = normalize(prompt)
  switch (classify(prompt, s)) {
    case 'unclear':
      return reply('Я не понял. Скажи словами, что не так, — или нажми готовый вопрос.')
    case 'repeat':
      return sc.said ? reply(sc.said, 'repeat') : nowWhat(s)
    case 'media':
      if (sc.video?.real === false) return reply('Это черновик ролика: настоящий мультик ещё снимают. Я рассказал главное — жми дальше.', 'next')
      return reply('Нажми на зелёный кружок ещё раз. Если крутится долго — подожди немного: мультик загружается из интернета.', 'play')
    case 'sound':
      return s.voiceOn
        ? reply('Звук включён. Прибавь громкость кнопками сбоку планшета и проверь, что на нём не включена тишина.', 'repeat')
        : reply('Звук выключен. Нажми кнопку с динамиком наверху — и я заговорю.', 'voice')
    case 'skip':
      return s.watched || sc.canNext
        ? reply('Можно дальше: жми зелёную стрелку.', sc.screen === 'finish' || sc.screen === 'ready' ? 'build' : 'next')
        : reply('Досмотри до конца — тут всего минута. Без этого непонятно, что мы будем строить.', sc.video ? 'play' : 'next')
    case 'back':
      return sc.canPrev ? reply('Серая стрелка слева вернёт на прошлый экран.', 'prev') : reply('Это самое начало — назад некуда.')
    case 'next':
      return nowWhat(s)
    case 'what':
      return reply(`Сегодня строим: ${s.lesson.title}. ${s.lesson.about}`)
    case 'fact': {
      const f = factFor(n, s)
      return f ? reply(f.say) : null
    }
    default:
      return null
  }
}

/**
 * Ответ без модели: сеть, вход, квота. Порядок — от точного к общему: прямой
 * ответ, подсказка к заданию, программа пилота, что делать на экране.
 */
export function localAnswer(s: LessonSnapshot, prompt: string, mode: Mode): LocalReply {
  const direct = directAnswer(s, prompt)
  if (direct) return direct
  const kind = classify(prompt, s)
  if (kind === 'greet') return reply(`Привет! Я Бип. Спроси, что делать дальше, — или про ${s.lesson.id === 'dimetrodon' ? 'диметродона' : 'модель'}.`)
  if (kind === 'upset') {
    const now = nowWhat(s)
    return reply(`Не получается сразу почти у всех — это нормально. ${now.say}`, now.focus)
  }
  if (kind === 'answer') return answerHelp(s, mode)
  if (kind === 'hub') return hubHelp(s)
  return nowWhat(s)
}

/** Программа пилота: хаб, кнопка «Держи», команды. */
function hubHelp(s: LessonSnapshot): LocalReply {
  const sc = s.scene
  const hub = sc.hub
  if (!hub || sc.part !== 'play') return nowWhat(s)
  if (hub.simulation) return reply('Сейчас робот идёт на экране. Держи зелёную кнопку — он шагает, отпусти — стоп.', 'hold')
  if (!hub.connected) return reply('Включи хаб кнопкой на нём — огонёк замигает — и нажми «Подключить WeDo». Хаба нет — жми «На экране».', 'connect')
  if (!hub.motorReady) return reply('Хаб на связи, а мотор не виден. Вынь штекер мотора из хаба и вставь обратно.', 'connect')
  return nowWhat(s)
}
