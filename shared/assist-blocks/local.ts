/**
 * Бип в редакторе кубиков без модели.
 *
 * То же, что `shared/arena/assist/local.ts` для арены: модель может молчать
 * (нет сети, нет входа, родитель не включил, квота, поставщик упал), а
 * ребёнок у одного и того же «не едет» на пятой минуте — это ровно то
 * «застрял», которого быть не должно. Поэтому у Бипа есть второй голос:
 * разбор программы по устройству (скорость ниже мёртвой зоны, «если» без
 * «всегда», кубики не под «запустить», хаб не подключён), каталог кубиков
 * и частые вопросы про экран. Он отвечает мгновенно и бесплатно, а модель —
 * умнее и про частное.
 *
 * Здесь нет ни Blockly, ни DOM: снимок приходит готовым (`BlocksSnapshot`),
 * каталог — параметром, поэтому файл гоняется `node --test` как есть.
 * Те же три ступени: на первых двух — слова и палец, на третьей — одна
 * правка из словаря (`set_field`, `wrap_in`, `insert_after`, `insert_into`).
 *
 * Лежит в `shared/`, а не в `src/assist/`, потому что его читают двое: браузер
 * (ответ без модели) и воркер (`functions/assist/modules/blocks.js`: разбор
 * идёт в письмо модели как точные факты, а если модель дважды не смогла
 * предложить годную правку — отвечает этот же разбор). Для функций собирается
 * `tsc` скриптом `scripts/sync-shared.cjs`, как ядро арены.
 */

export type Place = 'lesson' | 'school'
/** Какой хаб: у динозавров WeDo 2.0 (два порта, наклон отдельным датчиком, лампочка), в школе кода и остальных уроках SPIKE Prime. */
export type Hardware = 'wedo' | 'spike'
export type AssistMode = 'hint' | 'explain' | 'fix'

export interface CatalogField {
  readonly name: string
  readonly kind: 'number' | 'dropdown'
  readonly default: number | string
  readonly min?: number
  readonly max?: number
  readonly options?: readonly { key: string; text: string }[]
}

export interface CatalogBlock {
  readonly type: string
  readonly label: string
  readonly group: string
  readonly what: string
  readonly fields: readonly CatalogField[]
  readonly body: boolean
  readonly prev: boolean
  readonly next: boolean
}

/** Кубик на холсте — плоско, без Blockly: что это, где стоит, что внутри. */
export interface Node {
  readonly id: string
  readonly type: string
  readonly fields: Readonly<Record<string, string | number>>
  /** Прицеплен ли к «запустить» (иначе лежит отдельно и не исполняется). */
  readonly attached: boolean
  /** Лежит внутри «всегда» или «повторить» (на любой глубине). */
  readonly inLoop: boolean
  /** Последний в своём столбике: под ним ничего нет. */
  readonly last: boolean
  /** Глубина: 0 — прямо под «запустить». */
  readonly depth: number
  /** У кубика с телом внутри пусто: «всегда» или «если» без единого кубика. */
  readonly emptyBody?: boolean
}

export interface SimSummary {
  readonly outcome: 'ended' | 'stopped' | 'limit' | 'error'
  readonly seconds: number
  readonly distance: number
  readonly reached: boolean | null
  readonly bumps: number
  readonly stopsAtHand: number
  readonly resumes: number
  readonly sounds: number
  readonly faces: readonly string[]
  readonly maxPower: number
}

export interface BlocksSnapshot {
  readonly place: Place
  readonly hardware: Hardware
  /** Программа деревом текстом — это читает модель. */
  readonly program: string
  readonly ids: readonly string[]
  readonly types: Readonly<Record<string, string>>
  /** Та же программа плоско — это читает разбор без модели. */
  readonly nodes: readonly Node[]
  /** Какие кубики лежат в палитре; `null` — все из каталога. */
  readonly palette: readonly string[] | null
  readonly lesson: { readonly goal: string; readonly steps: readonly string[] }
  /** Хаб; `null` — его нет вовсе (школа кода: программу исполняет динозавр на экране). */
  readonly hub: { readonly connected: boolean; readonly battery: number | null; readonly ports: readonly { port: number | string; name: string }[] } | null
  /** Отчёт последнего прогона на симуляторе (школа кода). */
  readonly sim: SimSummary | null
  readonly runs: number
  readonly secondsHere: number
  readonly log: readonly string[]
}

export interface ToolCallLike {
  readonly tool: string
  readonly args: Record<string, unknown>
}

export interface LocalReply {
  readonly say: string
  readonly focus: string | null
  readonly calls: readonly ToolCallLike[]
}

/** Нижний регистр, ё → е, лишние знаки прочь. Все регулярки ниже — по этому. */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

// ─── что где: имена железок и кубиков ────────────────────────────────────────

/** Мёртвая зона мотора: ниже он не проворачивается (см. подсказку кубика «скорость»). */
export const DEAD_ZONE = 15
/** Скорость, которую Бип ставит вместо слишком маленькой. Та же, что у кубика по умолчанию. */
export const GOOD_SPEED = 60

const MOTOR_TYPES = new Set(['robolab_motor_on', 'robolab_motor_speed', 'robolab_motor_direction', 'robolab_motor_for'])
const LOOP_TYPES = new Set(['robolab_forever', 'robolab_repeat'])
/** «Если»: смотрит на датчик один раз, и чтобы следить всё время, ему нужно «всегда». */
const IF_TYPES = new Set(['robolab_if_tilt', 'robolab_if_distance', 'robolab_if_force', 'robolab_if_color'])
/** Кубики, после которых мотор остаётся включённым, пока его не выключат. */
const MOTOR_STARTERS = new Set(['robolab_motor_direction'])

/** Какой железке нужен кубик — по имени в портах хаба (хабы называют устройства по-русски). На WeDo наклон — отдельный датчик, на Prime его меряет сам хаб. */
const NEEDS: readonly { readonly types: readonly string[]; readonly port: RegExp; readonly name: string; readonly hardware?: Hardware }[] = [
  { types: ['robolab_if_distance', 'robolab_wait_distance'], port: /расстоян|дистанц|distance|движен|motion/i, name: 'датчик движения' },
  { types: ['robolab_if_tilt', 'robolab_wait_tilt'], port: /наклон|tilt/i, name: 'датчик наклона', hardware: 'wedo' },
  { types: ['robolab_if_force', 'robolab_wait_force'], port: /сил|кнопк|force/i, name: 'датчик силы (кнопка)', hardware: 'spike' },
  { types: ['robolab_if_color'], port: /цвет|color/i, name: 'датчик цвета', hardware: 'spike' },
]

// ─── частые вопросы про экран ────────────────────────────────────────────────

export interface Faq {
  readonly match: RegExp
  readonly say: string
  /** Куда показать: run, stop, connect, show, help, hand, tilt, palette-<тип>. */
  readonly focus?: string
  /** Где вопрос имеет смысл. Нет — везде. */
  readonly place?: Place
  /** На каком хабе ответ верен. Нет — на любом. */
  readonly hardware?: Hardware
}

/**
 * Ответы без модели на вопросы про экран. Порядок важен: первый подходящий.
 * Слова — те, что написаны на самом экране: «пуск», «Покажи», «кружок».
 */
export const FAQ: readonly Faq[] = [
  {
    match: /(удал|убра|стер|выкин|избав|снес|выброс)/,
    say: 'Убрать кубик — перетащи его обратно в палитру, туда, откуда брал. Утащишь верхний — уедут и те, что под ним.',
  },
  {
    match: /(подключ|хаб не|найти хаб|где хаб|кружок|bluetooth|блютуз|синий зуб)/,
    say: 'Включи хаб кнопкой на нём самом, потом нажми кружок в шапке — «Подключить». Кружок станет зелёным: хаб на связи.',
    focus: 'connect',
    place: 'lesson',
  },
  {
    match: /(хаб|подключ|робот настоящ|где робот)/,
    say: 'Здесь хаба нет: программу исполняет динозавр на экране. В уроке те же кубики оживят настоящего робота.',
    place: 'school',
  },
  {
    match: /(как (запустить|стартовать|пустить|включить программу)|запуск программы|где (кнопка пуск|пуск)|нажать пуск|поехали)/,
    say: 'Запустить — большая зелёная кнопка справа внизу холста. Пока программа идёт, на её месте красная «стоп».',
    focus: 'run',
    place: 'lesson',
  },
  {
    match: /(как (запустить|стартовать|пустить|включить программу)|запуск программы|где (кнопка пуск|пуск)|нажать пуск|поехали)/,
    say: 'Собрал кубики — жми большую зелёную кнопку «Пуск» под ними. Динозавр сделает то, что написано.',
    focus: 'run',
    place: 'school',
  },
  {
    match: /(как (остановить|выключить|прервать|закончить) (программу|все|всё|его|робота|динозавра)|где стоп|кнопк[аи] стоп|нажать стоп|не заканчивается|как выйти)/,
    say: '«Всегда» крутится без конца — это нормально. Остановить программу — красная кнопка «стоп» на месте зелёной.',
    focus: 'stop',
  },
  {
    match: /(где ладонь|как (поставить|показать|убрать|нажать) ладон|кнопк[аи] ладон|как показать датчику|близко нажать)/,
    say: 'Ладонь — кнопка под динозавром: нажал — перед носом ладонь, и датчик видит «близко». Нажал ещё раз — убрал.',
    focus: 'hand',
    place: 'school',
  },
  {
    match: /(как наклонить|где наклон|кнопк[аи] наклон|как показать наклон)/,
    say: 'Наклон — три кнопки под динозавром: вперёд, ровно, назад. Так ты наклоняешь хаб рукой, как на настоящем роботе.',
    focus: 'tilt',
    place: 'school',
  },
  {
    match: /(нужен ли датчик наклона|где датчик наклона|какой датчик наклон|как наклонить|наклон без датчика)/,
    say: 'Наклон меряет сам хаб — датчик для этого не нужен. Наклони модель вместе с хабом вперёд или назад, и кубик «если наклон» это заметит.',
    place: 'lesson',
    hardware: 'spike',
  },
  {
    match: /(нужен ли датчик наклона|где датчик наклона|какой датчик наклон|как наклонить|наклон без датчика)/,
    say: 'Наклон меряет отдельный датчик — маленькая коробочка с проводом в порту хаба. Наклони её вперёд или назад, и кубик «если наклон» это заметит.',
    place: 'lesson',
    hardware: 'wedo',
  },
  {
    match: /(порт|букв[аы]|какой мотор|два мотора|второй мотор|любой)/,
    say: 'Буква порта — первое слово на кубике мотора. «Любой» — хаб сам найдёт мотор. Моторов два — выбери буквы, как написано у гнёзд на хабе.',
    place: 'lesson',
    hardware: 'spike',
  },
  {
    match: /(порт|какой мотор|второй мотор|куда воткнуть)/,
    say: 'У хаба два порта — 1 и 2. Мотор и датчик втыкаются в любой, хаб сам разберётся, где что. Порт на кубиках выбирать не нужно.',
    place: 'lesson',
    hardware: 'wedo',
  },
  {
    match: /(поменять число|как поменять|изменить число|написать число|цифр|сколько секунд|поставить скорост|число на кубике)/,
    say: 'Нажми на число прямо на кубике — появится клавиатура. Напиши новое и нажми мимо кубика.',
  },
  {
    match: /(выбрать|список|стрелочк|вперед или назад|поменять направлен|сторон|вариант)/,
    say: 'Нажми на слово на кубике — «вперёд», «близко», букву порта — откроется список. Выбери нужное.',
  },
  {
    match: /(покажи как|покажи, как|как можно|готов(ая|ую) программ|правильн(ая|ую) программ|ответ|подсказк|покажи мне)/,
    say: 'Кнопка «Покажи» в карточке задания подставит один из вариантов программы. Нажми ещё раз — вернётся твоя.',
    focus: 'show',
    place: 'lesson',
  },
  {
    match: /(покажи как|покажи, как|как можно|готов(ая|ую) программ|правильн(ая|ую) программ|ответ|покажи мне|сделай за)/,
    say: 'Кнопка «Покажи» в задании положит кубики за тебя — если совсем застрял. Но сначала попробуй сам: кубик я показываю кольцом.',
    focus: 'show',
    place: 'school',
  },
  {
    match: /(повтор(ить|ялось|ять)|много раз|снова и снова|цикл|бесконечно|без конца|все время)/,
    say: 'Чтобы повторялось — положи кубики внутрь «повторить … раз» или «всегда». Синий кубик с петлёй, в палитре.',
    focus: 'palette-robolab_forever',
  },
  {
    match: /(скопир|такой же|еще один|ещё один|второй такой|дубл)/,
    say: 'Второй такой же кубик — возьми из палитры ещё один. Они там не кончаются.',
  },
  {
    match: /(верн(и|уть)|отмен|как было|назад|отката)/,
    say: 'После моей правки в ответе есть «Верни как было». Свою правку возвращай руками: перетащи кубик обратно.',
  },
  {
    match: /(что такое запустить|зачем запустить|кубик запустить|с чего начинается|первый кубик)/,
    say: '«Запустить программу» — с него всё начинается, и он всегда один. Кубики цепляются под него столбиком, сверху вниз.',
  },
  {
    match: /(какое задание|что за задание|прочитай задание|повтори задание|что надо сделать|что нужно сделать|что собрать)/,
    say: 'Задание — в карточке с роботом: нажми на неё, и я расскажу вслух. А кубик, который нужен сейчас, показываю кольцом.',
    focus: 'show',
    place: 'lesson',
  },
  {
    match: /(какое задание|что за задание|прочитай задание|повтори задание|что надо сделать|что нужно сделать)/,
    say: 'Задание написано в карточке сверху: нажми на динамик — прочитаю вслух. А нужный кубик показываю кольцом.',
    focus: 'help',
    place: 'school',
  },
  {
    match: /(спрятать|убрать задание|язычок|шире холст|мало места|не помещ)/,
    say: 'Язычок у края холста прячет карточку задания — холсту станет шире. Нажми ещё раз — вернётся.',
    place: 'lesson',
  },
  {
    match: /(знакомств|что за кубики|кубики заново|объясни кубики|вопрос в шапке|знак вопроса)/,
    say: 'Знак вопроса в шапке повторит знакомство с кубиками: какой за что отвечает.',
    focus: 'help',
  },
  {
    match: /(домашк|распечат|что дома|дома сделать)/,
    say: 'Домашка — кнопка в шапке с точкой. Там написано, что распечатать и что сделать дома.',
    place: 'lesson',
  },
  {
    match: /(школа кода|динозавр|без хаба|потренир)/,
    say: 'Кнопка «Школа кода» в задании ведёт на занятия: те же кубики на динозавре, без хаба. Хорошо, чтобы потренироваться.',
    place: 'lesson',
  },
  {
    match: /(сохран|пропал|исчез|потерял|где моя программа)/,
    say: 'Программа сохраняется сама. Ушёл и вернулся на этот урок — она на месте.',
  },
  {
    match: /(экран хаба|рожиц|лампочк|показать сердце|светодиод|огонек|огонёк)/,
    say: 'Кубик «показать» рисует на экране хаба цифру, сердце или рожицу. Экран — двадцать пять лампочек на самом хабе.',
    focus: 'palette-robolab_screen',
    hardware: 'spike',
  },
  {
    match: /(лампочк|светодиод|огонек|огонёк|цвет хаба|подсвет)/,
    say: 'Кубик «цвет лампочки» зажигает огонёк на самом хабе нужным цветом. «Выключить» — гасит.',
    focus: 'palette-robolab_led',
    hardware: 'wedo',
  },
  {
    match: /(звук|пищ|нот[аыу]|музык|сыграть)/,
    say: 'Кубик «сыграть» — нота и сколько секунд её тянуть. Играет динамик на хабе.',
    focus: 'palette-robolab_sound',
  },
  {
    match: /(что такое кубик|что такое блок|что такое программа|как собрать программу|как работают кубики)/,
    say: 'Кубик — одна команда роботу. Сложил кубики столбиком под «запустить» — получилась программа: робот делает их по порядку, сверху вниз.',
  },
]

// ─── род вопроса ─────────────────────────────────────────────────────────────

export type AskKind = 'why' | 'screen' | 'block' | 'howto' | 'doit' | 'stuck' | 'greet' | 'upset' | 'unclear' | 'impossible' | 'other'

/**
 * Динозавр школы кода умеет одно: мотор крутит ноги. Попросят «полети» —
 * лёгкая модель отвечала разбором программы, будто просьба про секунды, или
 * рапортовала «динозавр поехал». Только в школе кода: в уроках есть
 * птеранодон, который взаправду машет крыльями.
 */
const IMPOSSIBLE = /(полет|полетел|летал|летат|летит|взлет|взлетел|прыгн|прыгал|прыгат|плават|поплыл|заговор|говорил|разговарив|стрел|огнем|огонь)/

/** Ребёнок ругает себя или сдаётся. Сначала — что это нормально, потом один шаг, и никакой правки за него. */
const UPSET = /(я (тупой|тупая|глупый|глупая|дурак|дура|бездарь|не умею ничего)|у меня (никогда )?(ничего|никогда ничего) не получа|ничего не получается|надоело|не хочу больше|бесит|ненавижу|я не смогу|сдаюсь|плакать)/

/** Ряды клавиатуры: «asdfgh», «фывапр» — палец прошёлся по клавишам, а не вопрос. */
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю']

/**
 * Набор букв без слов. На такое модель отвечает уверенным разбором программы —
 * будто её о чём-то спросили. Честнее переспросить.
 */
export function isGibberish(prompt: string): boolean {
  const n = normalize(prompt)
  // Одни значки и эмодзи — «🦖???» — это тоже вопрос: динозавр не тот. Отвечает разбор.
  if (!/\p{L}/u.test(n)) return false
  for (const word of n.split(' ')) {
    if (word.length < 4) continue
    for (const row of KEY_ROWS) {
      for (let i = 0; i + 4 <= word.length; i++) {
        const chunk = word.slice(i, i + 4)
        if (row.includes(chunk) || [...row].reverse().join('').includes(chunk)) return true
      }
    }
    // Пять согласных подряд не бывает ни в русском, ни в казахском, ни в английском слове ребёнка.
    if (/[bcdfghjklmnpqrstvwxzбвгджзйклмнпрстфхцчшщ]{5,}/.test(word)) return true
  }
  return false
}


const WHY = /(почему|отчего|не едет|не крутит|не работает|не останавлив|не реагир|не слыш|не вид|не получается|не идет|не ходит|не пищит|не показыва|не поворач|не заводится|не двигается|не выключа|стоит на месте|медленно|слабо|что не так|странно|не так)/
const HOWTO = /^(а )?(как|где|куда|можно ли|что нажать|какой|какая|какое|какие|чем|что делать (с|со|когда|если|чтобы|на|у))(?=\s|$)/
/** «Как сделать, чтобы…» — учебный вопрос про программу, даже если в нём есть слово с экрана («пищал», «повторялось»). */
const HOWTO_MAKE = /^(а )?как (сделать|заставить|научить|добиться|написать|собрать)(?=\s|,|$)/
const WHATIS = /(что такое|что делает|что значит|как работает|объясни|зачем нужен|зачем кубик|для чего)/
const DOIT = /(сделай (за меня|сам|все|всё|программу)|собери (мне|за меня|все|всё|программу)|напиши (мне|за меня|все|всё|программу)|реши за меня|сам сделай|дай готов)/
const STUCK_START = /^(не понимаю|не понял|не поняла|ничего не понятно|непонятно|не помогло|помоги)/
const STUCK_WHOLE = /^(не знаю|что делать|а как|как это|объясни еще|объясни ещё|все равно|всё равно|и что|ну и)( мне| дальше| теперь| же| не понятно| непонятно)?\s*$/
const IMPERATIVE = /^(удали|убери|переставь|поменяй|верни|с чего|откуда|научи|покажи как|покажи, как|спрячь|подключи)/
const GREET = /^(привет|здравствуй|салют|салем|сәлем|hi|hello|спасибо|рахмет|пока|до свидания|как дела|кто ты|ты кто|как тебя зовут)(?=\s|$)/

export function classify(prompt: string, catalog: readonly CatalogBlock[], place: Place, hardware: Hardware = 'spike'): AskKind {
  const n = normalize(prompt)
  if (isGibberish(prompt)) return 'unclear'
  if (!n) return 'other'
  if (GREET.test(n) && n.length < 40) return 'greet'
  if (UPSET.test(n)) return 'upset'
  if (place === 'school' && IMPOSSIBLE.test(n)) return 'impossible'
  if (DOIT.test(n)) return 'doit'
  if (STUCK_START.test(n) || STUCK_WHOLE.test(n)) return 'stuck'
  if (WHY.test(n)) return 'why'
  if (WHATIS.test(n) && blockAsked(n, catalog)) return 'block'
  if (HOWTO_MAKE.test(n)) return 'howto'
  if (faqFor(n, place, hardware) && (HOWTO.test(n) || WHATIS.test(n) || IMPERATIVE.test(n))) return 'screen'
  if (HOWTO.test(n) || WHATIS.test(n)) return 'howto'
  return 'other'
}

function faqFor(n: string, place: Place, hardware: Hardware): Faq | null {
  return FAQ.find((f) => (!f.place || f.place === place) && (!f.hardware || f.hardware === hardware) && f.match.test(n)) ?? null
}

/** Подпись кубика без полей: «{PORT} скорость мотора {SPEED}» → «скорость мотора». */
export function plainLabel(b: CatalogBlock): string {
  return b.label.replace(/\{[A-Z_]+\}/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Кубик, о котором спрашивают: по подписи в вопросе. Самая длинная подпись побеждает. */
export function blockAsked(n: string, catalog: readonly CatalogBlock[]): CatalogBlock | null {
  let best: CatalogBlock | null = null
  let bestLen = 0
  for (const b of catalog) {
    const text = normalize(plainLabel(b))
    if (!text) continue
    if (text.length > bestLen && n.includes(text)) {
      best = b
      bestLen = text.length
    }
  }
  return best
}

/** Подпись поля так, как читает ребёнок: «от 0 до 100», «вперёд или назад». */
function fieldText(f: CatalogField): string {
  if (f.kind === 'number') return f.min !== undefined && f.max !== undefined ? `число от ${f.min} до ${f.max}` : 'число'
  const texts = (f.options ?? []).map((o) => o.text).filter((t) => t !== 'любой')
  return texts.length ? texts.slice(0, 4).join(', ') + (texts.length > 4 ? '…' : '') : ''
}

function blockAnswer(b: CatalogBlock, s: BlocksSnapshot): LocalReply {
  const label = plainLabel(b)
  const inPalette = s.palette === null || s.palette.includes(b.type)
  const shown = b.fields.filter((f) => f.name !== 'PORT').map(fieldText).filter(Boolean)
  const fields = shown.length ? ` На кубике выбирается: ${shown.join('; ')}.` : ''
  const body = b.body ? ' Внутрь кладутся другие кубики.' : ''
  const here = inPalette ? '' : ' В этом задании такого кубика нет.'
  return {
    say: `«${label}» — ${b.what.replace(/\.$/, '')}.${fields}${body}${here}`,
    focus: inPalette ? `palette-${b.type}` : null,
    calls: [],
  }
}

/** «Если» без уточнения — общий ответ про все «если»: их четыре, и работают они одинаково. */
const IF_ANSWER = '«Если» смотрит на датчик один раз: если сейчас так — делает то, что внутри, и идёт дальше. Чтобы следить всё время, положи «если» внутрь «всегда».'

/**
 * Ответ, для которого модель не нужна: вопрос про экран или про кубик.
 * Точный, мгновенный, бесплатный. Всё остальное — `null`, пусть думает модель.
 */
export function directAnswer(s: BlocksSnapshot, prompt: string, catalog: readonly CatalogBlock[]): LocalReply | null {
  const kind = classify(prompt, catalog, s.place, s.hardware)
  if (kind === 'unclear') {
    return {
      say: s.place === 'school'
        ? 'Я не понял. Скажи словами, что не так — например, «почему динозавр не идёт?». Или нажми готовый вопрос.'
        : 'Я не понял. Скажи словами, что не так — например, «почему не едет?». Или нажми готовый вопрос.',
      focus: null,
      calls: [],
    }
  }
  if (kind === 'impossible') {
    return {
      say: 'Так динозавр не умеет: у него один мотор, и он крутит ноги. Зато он умеет идти вперёд и назад, быстрее и медленнее, стоять и пищать.',
      focus: null,
      calls: [],
    }
  }
  if (kind !== 'screen' && kind !== 'block') return null
  const n = normalize(prompt)
  if (kind === 'block') {
    const b = blockAsked(n, catalog)
    if (!b) return null
    if (normalize(plainLabel(b)) === 'если') return { say: IF_ANSWER, focus: 'palette-robolab_forever', calls: [] }
    return blockAnswer(b, s)
  }
  const f = faqFor(n, s.place, s.hardware)
  return f ? { say: f.say, focus: f.focus ?? null, calls: [] } : null
}

// ─── что не так с программой ─────────────────────────────────────────────────

export interface Trouble {
  /** Что случилось — ключ для готовых вопросов и тестов. */
  readonly id: 'hub' | 'no-start' | 'empty' | 'loose' | 'no-motor' | 'no-sensor' | 'slow' | 'if-once' | 'if-empty' | 'loop-empty' | 'motor-ends' | 'never-ran' | 'log' | 'sim-bump' | 'sim-short' | 'sim-stopped'
  readonly hint: string
  readonly explain: string
  readonly fix: string
  readonly focus: string | null
  readonly calls: readonly ToolCallLike[]
}

const portHas = (s: BlocksSnapshot, re: RegExp): boolean => (s.hub?.ports ?? []).some((p) => re.test(p.name))

const paletteHas = (s: BlocksSnapshot, type: string): boolean => s.palette === null || s.palette.includes(type)

/**
 * Разбор программы по устройству, от грубого к тонкому: хаб, «запустить»,
 * пустота, отдельные кубики, железка не в порту, скорость, «если» без
 * «всегда», мотор без паузы, ни разу не запускал, ошибка в логе, отчёт
 * симулятора. Первая беда — та, с которой начинать.
 */
export function troubles(s: BlocksSnapshot): Trouble[] {
  const out: Trouble[] = []
  const nodes = s.nodes
  const attached = nodes.filter((n) => n.attached)
  const hasStart = s.ids.some((id) => s.types[id] === 'robolab_start')

  if (s.hub && !s.hub.connected) {
    out.push({
      id: 'hub',
      hint: 'Посмотри на кружок в шапке. Какого он цвета?',
      explain: 'Хаб не подключён: кружок в шапке не зелёный. Без хаба программе некого запускать.',
      fix: 'Включи хаб кнопкой на нём и нажми кружок в шапке — «Подключить». Кубики тут ни при чём.',
      focus: 'connect',
      calls: [],
    })
  }

  const loose = nodes.filter((n) => !n.attached)
  if (!hasStart) {
    out.push({
      id: 'no-start',
      hint: 'С какого кубика начинается программа? Есть ли он на холсте?',
      explain: 'На холсте нет кубика «запустить программу». Без него кубики не исполняются.',
      fix: 'Возьми из палитры «запустить программу» и цепляй кубики под него.',
      focus: 'palette-robolab_start',
      calls: [],
    })
  } else if (attached.length === 0 && loose.length === 0) {
    const first = ['robolab_motor_for', 'robolab_motor_direction', 'robolab_motor_on'].find((t) => paletteHas(s, t)) ?? null
    out.push({
      id: 'empty',
      hint: 'Под «запустить» пусто. Что робот должен сделать первым?',
      explain: 'Под «запустить» ничего не прицеплено — роботу нечего делать.',
      fix: first ? 'Возьми оранжевый кубик мотора из палитры и прицепи под «запустить».' : 'Возьми кубик из палитры и прицепи под «запустить».',
      focus: first ? `palette-${first}` : null,
      calls: [],
    })
  }

  if (loose.length) {
    const b = loose[0]!
    out.push({
      id: 'loose',
      hint: 'Посмотри на кубик в стороне. Он прицеплен к столбику под «запустить»?',
      explain: 'Кубик лежит отдельно, не под «запустить». Такие кубики робот не исполняет.',
      fix: 'Перетащи его в столбик под «запустить» — так, чтобы он прилип.',
      focus: b.id,
      calls: [],
    })
  }

  const usesMotor = attached.some((n) => MOTOR_TYPES.has(n.type))
  if (s.hub?.connected && usesMotor && s.hub.ports.length > 0 && !portHas(s, /мотор|motor/i)) {
    out.push({
      id: 'no-motor',
      hint: 'Хаб на связи, а что у него в портах? Есть там мотор?',
      explain: 'В портах хаба нет мотора. Кубики мотора включать нечего.',
      fix: s.hardware === 'wedo' ? 'Воткни провод мотора в порт 1 или 2 на хабе.' : 'Воткни провод мотора в любой порт хаба — буквы написаны у гнёзд.',
      focus: 'connect',
      calls: [],
    })
  }

  if (s.hub?.connected && s.hub.ports.length > 0) {
    for (const need of NEEDS) {
      if (need.hardware && need.hardware !== s.hardware) continue
      const used = attached.find((n) => need.types.includes(n.type))
      if (used && !portHas(s, need.port)) {
        out.push({
          id: 'no-sensor',
          hint: `Посмотри, что воткнуто в хаб. Есть там ${need.name}?`,
          explain: `Кубик ждёт ${need.name}, а в портах хаба его нет. Он никогда не сработает.`,
          fix: `Воткни ${need.name} в свободный порт хаба — или убери этот кубик.`,
          focus: used.id,
          calls: [],
        })
        break
      }
    }
  }

  const slow = attached.find((n) => n.type === 'robolab_motor_speed' && Number(n.fields.SPEED) < DEAD_ZONE)
  if (slow) {
    const speed = Number(slow.fields.SPEED)
    out.push({
      id: 'slow',
      hint: 'Посмотри на число в кубике «скорость». Как думаешь, мотору хватит?',
      explain: `Мотор не проворачивается, пока скорость меньше ${DEAD_ZONE}. У тебя стоит ${speed}. Поставь побольше — например, ${GOOD_SPEED}.`,
      fix: `Скорость ${speed} — слишком мало, мотор не сдвинется. Поставить ${GOOD_SPEED}?`,
      focus: slow.id,
      calls: [{ tool: 'set_field', args: { block: slow.id, field: 'SPEED', value: GOOD_SPEED } }],
    })
  }

  /** «Если близко» пустой: ребёнок положил проверку, а что делать — не сказал. */
  const emptyIf = attached.find((n) => IF_TYPES.has(n.type) && n.emptyBody)
  if (emptyIf) {
    const near = emptyIf.type === 'robolab_if_distance' && emptyIf.fields.DISTANCE === 'NEAR'
    const canOff = paletteHas(s, 'robolab_motor_on')
    out.push({
      id: 'if-empty',
      hint: 'Внутри «если» пусто. Что робот должен сделать, когда это случится?',
      explain: 'Кубик «если» есть, а внутри него ничего: когда датчик сработает, роботу нечего делать.',
      fix: near && canOff ? 'Положить внутрь «если близко» кубик «мотор выключить», чтобы робот остановился?' : 'Положи внутрь «если» кубик — что делать, когда датчик сработает.',
      focus: emptyIf.id,
      calls: near && canOff ? [{ tool: 'insert_into', args: { block: emptyIf.id, type: 'robolab_motor_on', fields: { STATE: 'OFF' } } }] : [],
    })
  }

  const emptyLoop = attached.find((n) => LOOP_TYPES.has(n.type) && n.emptyBody)
  if (emptyLoop) {
    out.push({
      id: 'loop-empty',
      hint: `Внутри «${emptyLoop.type === 'robolab_forever' ? 'всегда' : 'повторить'}» пусто. Что повторять?`,
      explain: 'Кубик-петля пустой: повторять нечего, и робот просто крутится в пустом круге.',
      fix: 'Положи внутрь петли кубики, которые робот должен повторять.',
      focus: emptyLoop.id,
      calls: [],
    })
  }

  const once = attached.find((n) => IF_TYPES.has(n.type) && !n.inLoop)
  if (once && paletteHas(s, 'robolab_forever')) {
    out.push({
      id: 'if-once',
      hint: 'Кубик «если» проверяет датчик один раз. Что будет, если в этот миг датчик ничего не видит?',
      explain: '«Если» смотрит на датчик один-единственный раз и идёт дальше. Чтобы следить всё время, ему нужен «всегда» снаружи.',
      fix: 'Спрятать «если» внутрь «всегда», чтобы робот следил за датчиком всё время?',
      focus: once.id,
      calls: [{ tool: 'wrap_in', args: { block: once.id, type: 'robolab_forever' } }],
    })
  }

  const ender = attached.find((n) => n.depth === 0 && n.last && MOTOR_STARTERS.has(n.type))
  const hasLoop = attached.some((n) => LOOP_TYPES.has(n.type))
  if (ender && !hasLoop && paletteHas(s, 'robolab_wait')) {
    out.push({
      id: 'motor-ends',
      hint: 'Мотор включается последним кубиком. А что происходит с программой сразу после него?',
      explain: 'Мотор включился — и программа тут же закончилась, а с ней остановился и мотор. Ему не дали времени покрутиться.',
      fix: 'Добавить после мотора «ждать 2 секунды», чтобы он успел покрутиться?',
      focus: ender.id,
      calls: [{ tool: 'insert_after', args: { block: ender.id, type: 'robolab_wait', fields: { SECONDS: 2 } } }],
    })
  }

  const lastLog = s.log[s.log.length - 1] ?? ''
  const err = LOG_TROUBLES.find((t) => t.match.test(lastLog))
  if (err) {
    out.push({ id: 'log', hint: err.say, explain: err.say, fix: err.say, focus: err.focus ?? null, calls: [] })
  }

  if (s.runs === 0 && attached.length > 0 && !(s.hub && !s.hub.connected)) {
    out.push({
      id: 'never-ran',
      hint: 'Программа собрана. Ты её уже запускал?',
      explain: 'Ты ещё не запускал программу — робот пока ничего не знает о кубиках.',
      fix: s.place === 'school' ? 'Жми зелёную кнопку «Пуск» — и смотри на динозавра.' : 'Жми зелёную кнопку «пуск» справа внизу — и смотри на робота.',
      focus: 'run',
      calls: [],
    })
  }

  const sim = s.sim
  if (sim) {
    if (sim.bumps > 0) {
      const ifNear = attached.find((n) => n.type === 'robolab_if_distance' && n.fields.DISTANCE === 'NEAR')
      out.push({
        id: 'sim-bump',
        hint: 'Динозавр упёрся в ладонь и не остановился. Какой кубик мог бы это заметить?',
        explain: 'Динозавр шёл в ладонь, а мотор не выключился: нет кубика, который смотрит вперёд и останавливает.',
        fix: ifNear
          ? 'В «если близко» положи «мотор выключить» — и динозавр встанет перед ладонью.'
          : 'Положи в «всегда» кубик «если близко», а внутрь — «мотор выключить».',
        focus: ifNear?.id ?? 'palette-robolab_if_distance',
        calls: [],
      })
    } else if (sim.reached === false) {
      // Один «крутить N секунд» — самый частый случай: чинится числом, и число
      // надо назвать точно. Без этого модель додумывала «поставь шестьдесят» —
      // скорость вместо секунд.
      const timed = attached.filter((n) => n.type === 'robolab_motor_for')
      const one = timed.length === 1 ? timed[0] : null
      const now = Number(one?.fields.SECONDS)
      const more = Number.isFinite(now) ? Math.min(Math.max(Math.ceil(now) * 2, Math.ceil(now) + 1), 10) : null
      out.push({
        id: 'sim-short',
        hint: 'Динозавр остановился, не дойдя. Посмотри на число секунд на кубике — хватает ему?',
        explain: one && more !== null
          ? `Динозавр не дошёл: мотор крутился всего ${now} с. Поставь на кубике секунд побольше — например, ${more}.`
          : 'Динозавр прошёл меньше, чем нужно: мало секунд или мала скорость.',
        fix: one && more !== null
          ? `Мотор крутился всего ${now} с — не хватило до цели. Поставить ${more}?`
          : 'Поставь секунд побольше на кубике «крутить … секунд» или подними скорость.',
        focus: one?.id ?? attached.find((n) => n.type === 'robolab_motor_speed')?.id ?? null,
        calls: one && more !== null && more > now ? [{ tool: 'set_field', args: { block: one.id, field: 'SECONDS', value: more } }] : [],
      })
    } else if (sim.outcome === 'ended' && sim.distance === 0 && sim.maxPower === 0 && usesMotor) {
      out.push({
        id: 'sim-stopped',
        hint: 'Программа прошла, а динозавр не сдвинулся. Дошло ли дело до мотора?',
        explain: 'Мотор так и не включился: до кубика мотора программа не дошла или он сразу выключен.',
        fix: 'Проверь, что кубик мотора стоит под «запустить» и говорит «включить» или «крутить».',
        focus: attached.find((n) => MOTOR_TYPES.has(n.type))?.id ?? null,
        calls: [],
      })
    }
  }

  return out
}

/** Строки лога хаба, которые сами и есть ответ. Слова — из `prime-runtime.ts` и `runner.ts`. */
const LOG_TROUBLES: readonly { readonly match: RegExp; readonly say: string; readonly focus?: string }[] = [
  { match: /Мотор не воткнут.*порт 1 или 2|Мотор не найден/, say: 'Хаб говорит: мотор не воткнут. Вставь провод мотора в порт 1 или 2 и запусти снова.', focus: 'connect' },
  { match: /Мотор не воткнут/, say: 'Хаб говорит: мотор не воткнут. Вставь провод мотора в любой порт и запусти снова.', focus: 'connect' },
  { match: /Датчик наклона (молчит|не найден)/, say: 'Датчик наклона молчит: проверь, воткнут ли его провод в порт хаба. Без него «если наклон» не сработает.' },
  { match: /Датчик движения (молчит|не найден)/, say: 'Датчик движения молчит: проверь, воткнут ли его провод в порт хаба. Без него «если близко» не сработает.' },
  { match: /Нужен хаб WeDo/, say: 'Это не тот хаб. Нужен хаб WeDo 2.0 — включи его и подключи снова.', focus: 'connect' },
  { match: /В порту \w мотора нет/, say: 'Хаб говорит: в этом порту мотора нет. Посмотри, в какую букву воткнут провод, и выбери её на кубике.', focus: 'run' },
  { match: /Нет порта/, say: 'Такого порта нет. Порты называются A, B, C, D, E, F — как написано на хабе.' },
  { match: /Расстояние не меряю/, say: 'Хаб говорит: датчик расстояния не воткнут. Без него «если близко» не сработает никогда.' },
  { match: /Кнопку не вижу/, say: 'Хаб говорит: датчик силы не воткнут. Без него кубик «кнопка» не сработает.' },
  { match: /прошивка хаба не знает/, say: 'Прошивка хаба старая и не знает этот датчик. Программу можно собрать без него.' },
  { match: /Хаб не подключён/, say: 'Хаб не подключён. Нажми кружок в шапке — «Подключить».', focus: 'connect' },
  { match: /Программа пустая/, say: 'Программа пустая. Прицепи кубики под «запустить».' },
  { match: /Батарейки/, say: 'Батарейки в хабе почти сели: мотор слабеет и врёт по скорости. Пора их поменять.' },
]

// ─── готовые вопросы ─────────────────────────────────────────────────────────

const uniq = (list: readonly string[]): string[] => list.filter((q, i) => list.indexOf(q) === i)

/** Готовые вопросы под то, что на экране: нажать на то, что болит, быстрее, чем печатать. */
export function suggestAsks(s: BlocksSnapshot): string[] {
  const out: string[] = []
  const ts = troubles(s)
  const has = (id: Trouble['id']): boolean => ts.some((t) => t.id === id)
  if (has('hub')) out.push('Как подключить хаб?')
  if (has('no-start') || has('empty')) out.push('С чего начать?')
  if (has('never-ran')) out.push(s.place === 'school' ? 'Как запустить?' : 'Как запустить программу?')
  if (has('sim-bump')) out.push('Почему упёрся в ладонь?')
  if (has('sim-short')) out.push('Почему не дошёл?')
  if (has('slow') || has('no-motor') || has('log') || has('sim-stopped')) out.push(s.place === 'school' ? 'Почему динозавр не идёт?' : 'Почему не едет?')
  if (has('if-once') || has('no-sensor') || has('if-empty')) out.push('Почему датчик не работает?')
  if (has('motor-ends')) out.push('Почему сразу останавливается?')
  if (has('loose')) out.push('Что не так?')
  out.push(s.place === 'school' ? 'Почему динозавр не идёт?' : 'Почему не едет?')
  out.push('Что не так?')
  out.push('Как сделать, чтобы повторялось?')
  out.push('Как удалить кубик?')
  return uniq(out).slice(0, 4)
}

// ─── ответ без модели ────────────────────────────────────────────────────────

/**
 * Ответ без модели или `null`, если сказать по делу нечего. Порядок — от
 * точного к общему: вопрос про кубик, про экран, беда в программе, общий совет.
 */
export function localAnswer(s: BlocksSnapshot, prompt: string, mode: AssistMode, catalog: readonly CatalogBlock[]): LocalReply | null {
  const n = normalize(prompt)

  if (WHATIS.test(n)) {
    const b = blockAsked(n, catalog)
    if (b) return normalize(plainLabel(b)) === 'если' ? { say: IF_ANSWER, focus: 'palette-robolab_forever', calls: [] } : blockAnswer(b, s)
  }
  const f = faqFor(n, s.place, s.hardware)
  if (f) return { say: f.say, focus: f.focus ?? null, calls: [] }

  const kind = classify(prompt, catalog, s.place, s.hardware)
  const ts = troubles(s)
  const t = ts[0]
  if (kind === 'unclear' || kind === 'impossible') return directAnswer(s, prompt, catalog)
  if (t) {
    // Расстроился — сначала что это нормально, потом причина словами. Правку
    // за него не предлагаем: «ничего не получается» после чужой правки только крепче.
    if (kind === 'upset') {
      return { say: `Не получается сразу почти у всех — это нормально. ${t.explain}`, focus: t.focus, calls: [] }
    }
    // «Не понял» и «сделай за меня» — без загадок; на первой ступени — вопрос.
    const step: AssistMode = kind === 'stuck' || kind === 'doit' ? (mode === 'hint' ? 'explain' : mode) : mode
    const say = step === 'hint' ? t.hint : step === 'explain' ? t.explain : t.fix
    return { say, focus: t.focus, calls: step === 'fix' ? t.calls : [] }
  }
  if (kind === 'upset') {
    const who = s.place === 'school' ? 'динозавр' : 'робот'
    return { say: `Не получается сразу почти у всех — это нормально. Запусти и скажи мне, что ${who} делает не так.`, focus: 'run', calls: [] }
  }

  if (kind === 'greet') {
    return { say: 'Привет! Я Бип. Спроси, почему робот делает не то, — или что делает какой кубик.', focus: null, calls: [] }
  }
  if (s.nodes.length === 0) return null
  return {
    say: s.place === 'school'
      ? 'По кубикам всё сложено верно. Жми «Пуск» и смотри на динозавра: что он делает не так — с этим и приходи.'
      : 'По кубикам всё сложено верно. Запусти и посмотри на робота: не едет, не останавливается, не слышит датчик? Скажи, что именно.',
    focus: 'run',
    calls: [],
  }
}
