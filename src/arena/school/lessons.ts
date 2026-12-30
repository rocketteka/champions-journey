import {
  CORE_VERSION, EMPTY_BRAIN, flatActions,
  type ActionId, type Arg, type BlockId, type Brain, type Challenge, type CondId, type Debrief, type MapData, type PlainAction,
  type DisciplineId, type Rule,
} from '../../../shared/arena/index.ts'
import type { EditorSpot, HatInfo } from '../brain-editor.ts'

/**
 * Автошкола: занятия, на которых Бип учит собирать мозг, гонять и читать
 * разбор. Каждое занятие — маленькая карта, короткая палитра и сценарий
 * шагов; страница (`src/arena-school-main.ts`) только исполняет сценарий.
 *
 * Шаги четырёх родов:
 *   • `say` — Бип объясняет: затемнение, дырка вокруг нужного места, кнопка
 *     «Дальше». Ребёнок смотрит, не делает.
 *   • `ask` — Бип просит сделать: кольцо вокруг блока или кнопки, экран
 *     живой; шаг сам заканчивается, когда `check` увидит на холсте нужное.
 *     Кнопка «Покажи» кладёт `show` за ребёнка — для того, кто читать ещё
 *     не умеет и ждёт, чтобы ему показали.
 *   • `run` — «Поехали»: кольцо на кнопке, после заезда `route` решает, куда
 *     идти дальше по `id` шага; `null` — остаться, сказать `stay` и дать
 *     попробовать снова.
 *   • `card` — показать разбор последнего заезда и объяснить его.
 *   • `done` — занятие пройдено: победа, звёзды, дальше.
 *
 * Семь занятий — по одному новому понятию словаря на каждое: шапка и
 * команда («Поехали»), датчик и список варианта («Поворот»), скрипт из
 * нескольких шагов («Стена»), разбор и второй список у команды («Шипы»),
 * сторона у датчика («Звезда»), линейный алгоритм («По шагам») и три
 * правила одного датчика («Линия»). Готовых манёвров вроде «обойти» или
 * «ехать по линии» в словаре нет, и здесь ребёнок собирает и объезд, и
 * робота по линии сам — это и есть содержание занятий.
 *
 * Карты нарочно крошечные и на каждой ровно одна беда: стена, поворот,
 * шипы, звезда. Первый заезд на каждой карте кончается этой бедой, и
 * ребёнок видит её сам, прежде чем услышит, как чинить. Что каждая карта
 * действительно ведёт себя так — проверяет `lessons.test.ts` ядром.
 *
 * Здесь нет ничего про DOM: строки-места (`'go'`, `'stage'`) разрешает
 * страница, а `EditorSpot` — редактор. Поэтому файл читается и в `node --test`.
 */

export type Mood = 'idle' | 'happy' | 'cheer' | 'think' | 'oops'

/** Куда показать: место на странице (строкой) или блок в редакторе. */
export type Spot =
  | 'go' | 'stage' | 'score' | 'points' | 'editor' | 'debrief' | 'stats' | 'hint' | 'add' | 'play'
  | EditorSpot

/** Что видно на холсте: мозг (только целые правила) и все шапки, включая пустые. */
export interface Canvas {
  readonly brain: Brain
  readonly hats: readonly HatInfo[]
}

export interface SayStep {
  readonly id?: string
  readonly say: string
  readonly at?: Spot
  readonly mood?: Mood
  readonly ok?: string
}

export interface AskStep {
  readonly id?: string
  readonly ask: string
  /** Куда показать кольцом; функция — если место зависит от того, что уже на холсте. */
  readonly at: Spot | ((c: Canvas) => Spot)
  /** Сделано ли то, о чём просили: шаг заканчивается сам, как только это правда. */
  readonly check: (c: Canvas) => boolean
  /** Мозг, который кладёт «Покажи». Нет — кнопки нет. */
  readonly show?: Brain
  readonly mood?: Mood
}

export interface RunStep {
  readonly id?: string
  readonly run: string
  /** Куда идти после заезда: `id` шага; `null` — остаться и сказать `stay`. */
  readonly route: (d: Debrief) => string | null
  readonly stay: string
  /** Что сказать, пока идёт заезд. */
  readonly watch?: string
}

export interface CardStep {
  readonly id?: string
  readonly card: string
  readonly at?: Spot
  readonly mood?: Mood
}

export interface DoneStep {
  readonly id?: string
  readonly done: string
  readonly text: string
}

export type Step = SayStep | AskStep | RunStep | CardStep | DoneStep

export interface Lesson {
  readonly id: string
  readonly title: string
  /** Одной фразой, что надо сделать: в списке занятий и вслух. */
  readonly goal: string
  /** Игра занятия; по умолчанию гонка. «Линия» идёт на дисциплине линии. */
  readonly discipline?: DisciplineId
  readonly map: MapData
  readonly blocks: readonly BlockId[]
  readonly maxRules: number
  /** С чего начинается холст. */
  readonly start: Brain
  /** Показывать ли разбор после неудачного заезда: до занятия про разбор — нет. */
  readonly debrief: boolean
  readonly steps: readonly Step[]
}

// ─── правила, из которых собраны занятия ─────────────────────────────────────

const FORWARD: Rule = { when: { id: 'always' }, do: [{ id: 'forward' }] }
const TURN_R: Rule = { when: { id: 'wall', arg: 'ahead' }, do: [{ id: 'turn', arg: 'right' }] }
/** Объезд по соседней дорожке: налево, шаг, направо. Дальше везёт «всегда — вперёд». */
const DETOUR_L: Rule = {
  when: { id: 'wall', arg: 'ahead' },
  do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }],
}
const SLOW: Rule = { when: { id: 'spike', arg: 'ahead' }, do: [{ id: 'forward', arg: 'slow' }] }
/** Звезда слева: заехать за ней и поехать дальше по той дорожке. */
const STAR_L: Rule = {
  when: { id: 'star', arg: 'left' },
  do: [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }],
}

/** Робот по линии: один датчик с тремя сторонами. Готового блока нет — занятие «Линия» собирает его из этих трёх правил. */
const LINE_AHEAD: Rule = { when: { id: 'line', arg: 'ahead' }, do: [{ id: 'forward' }] }
const LINE_RIGHT: Rule = { when: { id: 'line', arg: 'right' }, do: [{ id: 'turn', arg: 'right' }] }
const LINE_LEFT: Rule = { when: { id: 'line', arg: 'left' }, do: [{ id: 'turn', arg: 'left' }] }

const brain = (...rules: Rule[]): Brain => ({ v: 3, rules })

const GO_ONLY = brain(FORWARD)

// ─── что уже есть на холсте ──────────────────────────────────────────────────

function ruleIndex(b: Brain, when: CondId): number {
  return b.rules.findIndex((r) => r.when.id === when)
}

/** Есть правило с такой шапкой; если сказано — и с таким действием (и вариантом) внутри. */
function hasRule(b: Brain, when: CondId, act?: ActionId, arg?: Arg): boolean {
  return b.rules.some((r) =>
    r.when.id === when
    && (!act || flatActions(r.do).some((a) => a.id === act && (arg === undefined || a.arg === arg))))
}

const hasHat = (c: Canvas, when: CondId): boolean => c.hats.some((h) => h.when?.id === when)

/** Шапка с датчиком именно с этой стороны: шапок «когда линия» на холсте бывает три. */
const hasSide = (c: Canvas, when: CondId, arg: Arg): boolean =>
  c.hats.some((h) => h.when?.id === when && h.when.arg === arg)

/** Целое правило «когда [датчик][сторона] — [команда][вариант]»: шапка со стороной и нужный шаг под ней. */
function hasSideRule(b: Brain, when: CondId, side: Arg, act: ActionId, arg?: Arg): boolean {
  return b.rules.some((r) =>
    r.when.id === when && r.when.arg === side
    && flatActions(r.do).some((a) => a.id === act && (arg === undefined || a.arg === arg)))
}

/** Правило с такой шапкой стоит выше «всегда» (или «всегда» нет вовсе). */
function aboveAlways(b: Brain, when: CondId): boolean {
  const i = ruleIndex(b, when)
  const a = ruleIndex(b, 'always')
  return i >= 0 && (a < 0 || i < a)
}

/** Шаги первого правила с такой шапкой, подряд и без управления. */
function stepsOf(b: Brain, when: CondId): PlainAction[] {
  const r = b.rules.find((x) => x.when.id === when)
  return r ? flatActions(r.do) : []
}

/**
 * Объезд под шапкой «впереди стена»: поворот, шаг, поворот обратно.
 * Считает, сколько из трёх шагов уже на месте, — по ним занятие ведёт
 * ребёнка блок за блоком.
 */
function detour(b: Brain): { turn: boolean; forward: boolean; back: boolean } {
  const steps = stepsOf(b, 'wall')
  const t = steps.findIndex((a) => a.id === 'turn')
  const f = t >= 0 ? steps.findIndex((a, i) => i > t && a.id === 'forward') : -1
  const side = t >= 0 ? steps[t]?.arg : undefined
  const back = f >= 0 && steps.some((a, i) => i > f && a.id === 'turn' && a.arg !== side && a.arg !== 'around')
  return { turn: t >= 0, forward: f >= 0, back }
}

/** Шаги под «при старте» подряд: сколько «вперёд» до поворота и после него, и куда поворот. */
function route(b: Brain): { before: number; turn: Arg | null; after: number } {
  const out = { before: 0, turn: null as Arg | null, after: 0 }
  for (const a of stepsOf(b, 'start')) {
    if (a.id === 'turn' && out.turn === null) out.turn = a.arg ?? 'left'
    else if (a.id === 'forward') {
      if (out.turn === null) out.before++
      else out.after++
    }
  }
  return out
}

/** Шаг «подними правило выше «всегда»»: пропускается сам, если оно уже выше. */
function orderStep(when: CondId, show: Brain, what = 'про стену'): AskStep {
  return {
    ask: `Смотри на номера: правило ${what} должно стоять выше «всегда», иначе робот до него не дочитает. Перетащи шапку вверх`,
    at: { kind: 'hat', when },
    check: (c) => aboveAlways(c.brain, when),
    show,
    mood: 'think',
  }
}

const won = (d: Debrief): string | null => (d.finished ? 'win' : null)

// ─── занятия ─────────────────────────────────────────────────────────────────

export const LESSONS: readonly Lesson[] = [
  {
    id: 'go',
    title: 'Поехали',
    goal: 'Собери первый мозг и довези робота до флажка',
    map: ['############', '#S........F#', '############'],
    blocks: ['always', 'forward'],
    maxRules: 2,
    start: EMPTY_BRAIN,
    debrief: false,
    steps: [
      {
        say: 'Привет! Это твой робот, а там — флажок финиша. Сам робот не поедет: ему нужен мозг. Соберём?',
        at: 'stage',
        mood: 'cheer',
        ok: 'Соберём!',
      },
      {
        say: 'Мозг собирают здесь: берёшь блок из ряда и кладёшь на холст. Синяя шапка говорит, когда; оранжевая команда под ней — что делать',
        at: 'editor',
        mood: 'think',
      },
      {
        ask: 'Возьми блок «всегда — ехать вперёд» и перетащи его на холст',
        at: { kind: 'palette', block: 'starter' },
        check: (c) => hasRule(c.brain, 'always', 'forward'),
        show: GO_ONLY,
        mood: 'happy',
      },
      {
        run: 'Есть мозг! «Всегда — ехать вперёд» значит: робот всё время едет вперёд. Жми «Поехали»',
        route: won,
        stay: 'Робот не доехал. Проверь, что на холсте лежит «всегда — ехать вперёд», и жми ещё раз',
        watch: 'Смотри: над роботом — правило, которое им сейчас рулит. А слева оно горит зелёным',
      },
      {
        id: 'win',
        done: 'Финиш!',
        text: 'Ты собрал первый мозг и проверил его заездом. Так и работает арена: собрал, поехал, посмотрел',
      },
    ],
  },
  {
    id: 'turn',
    title: 'Поворот',
    goal: 'Дорога поворачивает — научи робота видеть стену',
    map: ['#####', '#S..#', '#...#', '#..F#', '#####'],
    blocks: ['always', 'forward', 'wall', 'turn'],
    maxRules: 3,
    start: GO_ONLY,
    debrief: false,
    steps: [
      {
        run: 'Тут дорога поворачивает, а мозг прежний: «всегда — ехать вперёд». Жми «Поехали» — посмотрим, что сделает робот',
        route: (d) => (d.finished ? 'win' : 'bump'),
        stay: 'Жми «Поехали»',
      },
      {
        id: 'bump',
        say: 'Упёрся! Робот не видит стену — у него нет датчика. Датчик — бирюзовый блок «впереди стена», а шапка «когда» с датчиком в гнезде говорит: увидел — делай',
        at: 'stage',
        mood: 'think',
      },
      {
        ask: 'Возьми шапку «когда впереди стена» и положи её на холст',
        at: { kind: 'palette', block: 'when' },
        check: (c) => hasHat(c, 'wall'),
        show: brain(TURN_R, FORWARD),
      },
      {
        ask: 'Положи под неё «повернуть» и выбери в списке, куда. К флажку — направо',
        at: { kind: 'palette', block: 'turn' },
        check: (c) => hasRule(c.brain, 'wall', 'turn'),
        show: brain(TURN_R, FORWARD),
      },
      orderStep('wall', brain(TURN_R, FORWARD)),
      {
        run: 'Два правила: про стену и «всегда». Жми «Поехали»!',
        route: won,
        stay: 'Не доехал? Посмотри повтор: куда повернул робот. Поменяй сторону в списке и попробуй снова',
      },
      {
        id: 'win',
        done: 'Повернул!',
        text: 'У датчика два списка: где смотреть и что искать. У «повернуть» — куда. Правила читаются сверху вниз: сначала про стену, потом «всегда»',
      },
    ],
  },
  {
    id: 'wall',
    title: 'Стена',
    goal: 'Объедь столбик и доберись до финишной черты',
    map: ['##########', '#.......F#', '#S...#..F#', '#.......F#', '##########'],
    blocks: ['always', 'forward', 'wall', 'turn'],
    maxRules: 3,
    start: GO_ONLY,
    debrief: false,
    steps: [
      {
        run: 'На дороге столбик, а мозг прежний: «всегда — ехать вперёд». Жми «Поехали» и смотри, что случится',
        route: (d) => (d.finished ? 'win' : 'bump'),
        stay: 'Жми «Поехали»',
      },
      {
        id: 'bump',
        say: 'Бум! Объехать столбик — это три шага: повернуть, шаг вперёд, повернуть обратно. Робот окажется на соседней дорожке и поедет дальше. Соберём их под одной шапкой',
        at: 'stage',
        mood: 'oops',
      },
      {
        ask: 'Возьми шапку «когда впереди стена» и положи её на холст',
        at: { kind: 'palette', block: 'when' },
        check: (c) => hasHat(c, 'wall'),
        show: brain(DETOUR_L, FORWARD),
      },
      {
        ask: 'Под шапку — «повернуть». Налево или направо — выбери сам',
        at: { kind: 'palette', block: 'turn' },
        check: (c) => detour(c.brain).turn,
        show: brain(DETOUR_L, FORWARD),
      },
      {
        ask: 'Теперь «ехать вперёд» — один шаг на соседнюю дорожку',
        at: { kind: 'palette', block: 'forward' },
        check: (c) => detour(c.brain).forward,
        show: brain(DETOUR_L, FORWARD),
      },
      {
        ask: 'И ещё раз «повернуть» — в другую сторону, чтобы робот снова смотрел на флажки',
        at: { kind: 'palette', block: 'turn' },
        check: (c) => detour(c.brain).back,
        show: brain(DETOUR_L, FORWARD),
      },
      orderStep('wall', brain(DETOUR_L, FORWARD)),
      {
        run: 'Три шага под одной шапкой — это скрипт: робот сделает их по очереди. Жми «Поехали»!',
        route: won,
        stay: 'Всё равно упёрся? Проверь порядок: повернуть, вперёд, повернуть в другую сторону. И правило про стену — выше «всегда»',
      },
      {
        id: 'win',
        done: 'Объехал!',
        text: 'Объезд собран из трёх команд, а не взят готовым. Пока скрипт идёт, робот по сторонам не смотрит; кончился — снова читает правила сверху вниз',
      },
    ],
  },
  {
    id: 'spikes',
    title: 'Шипы',
    goal: 'Проедь шипы, не потеряв очки',
    map: ['############', '#S...^....F#', '############'],
    blocks: ['always', 'forward', 'spike'],
    maxRules: 3,
    start: GO_ONLY,
    debrief: true,
    steps: [
      {
        run: 'Впереди шипы! На быстром ходу робот об них бьётся. Жми «Поехали» — проверим',
        route: (d) => (d.crashes > 0 ? 'ouch' : d.finished ? 'win' : null),
        stay: 'Робот не доехал. Проверь мозг и жми ещё раз',
      },
      {
        id: 'ouch',
        card: 'Ой! Доехал, но влетел в шипы. После каждого заезда Бип показывает разбор: время, звёзды и очки. За шипы очки сняли',
        at: 'stats',
        mood: 'oops',
      },
      {
        say: 'А здесь подсказка: что поправить, чтобы стало лучше. Бип уже принёс нужное правило: «впереди шипы — ехать вперёд медленно». У команды «ехать вперёд» есть список: быстро или медленно',
        at: 'hint',
        mood: 'think',
      },
      {
        ask: 'Жми «Добавить правило» — Бип поставит его первым',
        at: 'add',
        check: (c) => hasRule(c.brain, 'spike', 'forward', 'slow'),
        show: brain(SLOW, FORWARD),
      },
      {
        run: 'Теперь перед шипами робот сбавит ход. Жми «Поехали»!',
        route: (d) => (d.finished && d.crashes === 0 ? 'win' : null),
        stay: 'Опять шипы? Правило «впереди шипы — ехать вперёд медленно» должно стоять выше «всегда»',
      },
      {
        id: 'win',
        done: 'Чисто!',
        text: 'Разбор после заезда — твой главный помощник: он говорит, что не так, и приносит правило',
      },
    ],
  },
  {
    id: 'star',
    title: 'Звезда',
    goal: 'Собери звезду и доберись до флажка',
    map: ['##########', '#...*....#', '#S......F#', '#........#', '##########'],
    blocks: ['always', 'forward', 'wall', 'turn', 'star'],
    maxRules: 4,
    start: brain(TURN_R, FORWARD),
    debrief: true,
    steps: [
      {
        run: 'На карте звезда — за неё дают очки. Мозг уже умеет ездить и поворачивать. Жми «Поехали»',
        route: (d) => (d.finished && d.stars > 0 ? 'win' : d.finished ? 'miss' : null),
        stay: 'Не доехал. Посмотри повтор и поправь правила',
      },
      {
        id: 'miss',
        card: 'Доехал, а звезда осталась: робот её не искал. Датчик видит на одну клетку — и не только вперёд, а и по сторонам. Бип подсказывает правило',
        at: 'hint',
        mood: 'think',
      },
      {
        ask: 'Жми «Добавить правило»',
        at: 'add',
        check: (c) => hasRule(c.brain, 'star', 'forward'),
        show: brain(STAR_L, TURN_R, FORWARD),
      },
      {
        say: 'Новое правило встало первым: «слева звезда — повернуть налево, ехать вперёд, повернуть направо». Тот же датчик, что видел стену, только в списке стоит «слева» и «звезда». Робот заедет за звездой и поедет дальше по верхней дорожке',
        at: { kind: 'hat', when: 'star' },
        mood: 'think',
      },
      {
        run: 'Жми «Поехали»!',
        route: (d) => (d.finished && d.stars > 0 ? 'win' : null),
        stay: 'Звезда всё ещё на месте? Правило про звезду должно стоять выше «всегда», а в датчике — «слева»',
      },
      {
        id: 'win',
        done: 'Звезда твоя!',
        text: 'Чем больше звёзд и меньше секунд — тем больше очков. В лиге очки решают, кто выше в таблице',
      },
    ],
  },
  {
    id: 'steps',
    title: 'По шагам',
    goal: 'Проложи маршрут по шагам: две клетки вперёд, направо и ещё две',
    map: ['######', '#S...#', '###..#', '###F.#', '######'],
    blocks: ['start', 'forward', 'turn'],
    maxRules: 1,
    start: EMPTY_BRAIN,
    debrief: true,
    steps: [
      {
        say: 'Правила — не единственный способ. Можно расписать путь по шагам, как маршрут: две клетки вперёд, направо, две вперёд. Для этого есть шапка «при старте»',
        at: 'stage',
        mood: 'think',
      },
      {
        ask: 'Возьми «при старте» и положи на холст',
        at: { kind: 'palette', block: 'start' },
        check: (c) => hasHat(c, 'start'),
        show: brain({ when: { id: 'start' }, do: [{ id: 'forward' }] }),
      },
      {
        ask: 'Положи под неё два «ехать вперёд»: в столбике каждый блок — одна клетка',
        at: { kind: 'palette', block: 'forward' },
        check: (c) => route(c.brain).before >= 2,
        show: brain({ when: { id: 'start' }, do: [{ id: 'forward' }, { id: 'forward' }] }),
      },
      {
        ask: 'Теперь «повернуть» — и выбери в списке «направо»',
        // Поворот уже лежит, но не туда: кольцо на скрипт, а не на палитру.
        at: (c) => (route(c.brain).turn ? { kind: 'hat', when: 'start' } : { kind: 'palette', block: 'turn' }),
        check: (c) => route(c.brain).turn === 'right',
        show: brain({ when: { id: 'start' }, do: [{ id: 'forward' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] }),
      },
      {
        ask: 'И ещё два «ехать вперёд» — до самого флажка',
        at: { kind: 'palette', block: 'forward' },
        check: (c) => route(c.brain).turn === 'right' && route(c.brain).after >= 2,
        show: brain({
          when: { id: 'start' },
          do: [{ id: 'forward' }, { id: 'forward' }, { id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'forward' }],
        }),
      },
      {
        run: 'Маршрут готов. Жми «Поехали»!',
        route: won,
        stay: 'Не дошёл до флажка? Посчитай клетки ещё раз: две вперёд, направо, две вперёд',
      },
      {
        id: 'win',
        done: 'Маршрут проложен!',
        text: 'Шапка «при старте» срабатывает один раз, в самом начале. Такой мозг хорош, когда дорога известна заранее',
      },
    ],
  },
  {
    // Линия сворачивает дважды и в разные стороны: одной боковой стороной
    // её не пройти, и ребёнок сам упирается в необходимость второй.
    id: 'line',
    title: 'Линия',
    goal: 'Проедь по чёрной линии до финиша',
    discipline: 'line',
    map: ['###########', '#S---.....#', '#...-.....#', '#...---F..#', '###########'],
    blocks: ['always', 'forward', 'line', 'turn'],
    maxRules: 4,
    start: GO_ONLY,
    debrief: true,
    steps: [
      {
        run: 'Под роботом чёрная линия — по ней и надо доехать до флажка. Мозг прежний: «всегда — ехать вперёд». Жми «Поехали»',
        route: (d) => (d.finished ? 'win' : 'off'),
        stay: 'Жми «Поехали»',
      },
      {
        id: 'off',
        say: 'Линия свернула, а робот поехал прямо и съехал с неё. У настоящего робота для линии есть датчик цвета: блок «линия» говорит, где она — впереди, слева, справа или прямо под колёсами',
        at: 'stage',
        mood: 'oops',
      },
      {
        ask: 'Возьми шапку «когда впереди линия» и положи на холст',
        at: { kind: 'palette', block: 'when' },
        check: (c) => hasSide(c, 'line', 'ahead'),
        show: brain(LINE_AHEAD, FORWARD),
      },
      {
        ask: 'Под неё — «ехать вперёд»: пока линия впереди, робот едет по ней',
        at: { kind: 'palette', block: 'forward' },
        check: (c) => hasSideRule(c.brain, 'line', 'ahead', 'forward'),
        show: brain(LINE_AHEAD, FORWARD),
      },
      orderStep('line', brain(LINE_AHEAD, FORWARD), 'про линию'),
      {
        run: 'Теперь робот держится линии. Жми «Поехали» и смотри, что будет на повороте',
        route: (d) => (d.finished ? 'win' : 'right'),
        stay: 'Жми «Поехали»',
      },
      {
        id: 'right',
        say: 'На повороте линии впереди нет — она ушла вбок. Тот же датчик умеет смотреть и вбок: «справа линия» значит, что дорога свернула направо',
        at: 'stage',
        mood: 'think',
      },
      {
        ask: 'Положи ещё одну шапку «когда линия» и выбери в её списке «справа»',
        at: { kind: 'palette', block: 'when' },
        check: (c) => hasSide(c, 'line', 'right'),
        show: brain(LINE_AHEAD, LINE_RIGHT, FORWARD),
      },
      {
        ask: 'Под неё — «повернуть», и в списке «направо»',
        // Поворот уже лежит, но не туда: кольцо на саму шапку, а не на палитру.
        at: (c) => (hasSideRule(c.brain, 'line', 'right', 'turn')
          ? { kind: 'hat', when: 'line', arg: 'right' }
          : { kind: 'palette', block: 'turn' }),
        check: (c) => hasSideRule(c.brain, 'line', 'right', 'turn', 'right'),
        show: brain(LINE_AHEAD, LINE_RIGHT, FORWARD),
      },
      {
        run: 'Первый поворот робот пройдёт. Жми «Поехали»',
        route: (d) => (d.finished ? 'win' : 'left'),
        stay: 'Жми «Поехали»',
      },
      {
        id: 'left',
        say: 'Направо повернул — и упёрся: дальше линия уходит налево. Одной стороны мало, нужно такое же правило на вторую',
        at: 'stage',
        mood: 'oops',
      },
      {
        ask: 'Третья шапка «когда линия», в списке «слева», а под ней «повернуть налево»',
        at: { kind: 'palette', block: 'when' },
        check: (c) => hasSideRule(c.brain, 'line', 'left', 'turn', 'left'),
        show: brain(LINE_AHEAD, LINE_RIGHT, LINE_LEFT, FORWARD),
      },
      {
        run: 'Три правила одного датчика — и получился робот по линии. Жми «Поехали»!',
        route: won,
        stay: 'Не доехал? Проверь три правила: впереди линия — вперёд, слева — налево, справа — направо. И все три выше «всегда»',
      },
      {
        id: 'win',
        done: 'Проехал по линии!',
        text: 'Блока «ехать по линии» нет — ты собрал его сам из трёх правил одного датчика. Ровно так ездит настоящий робот на соревнованиях. Клетку, с которой робот только что съехал, датчик сбоку не видит: свой след — не дорога, иначе робот вертелся бы на каждом повороте',
      },
    ],
  },
]

/** Очки как в песочнице, только без штрафа за правила: в автошколе лишнее правило — не ошибка. */
const SCORING = { finished: 100, stars: 10, crashes: -20, ticks: -1 } as const

/** Занятие как задание для ядра: та же гонка, что на арене, на своей карте. */
export function challengeOf(lesson: Lesson): Challenge {
  return {
    id: `school-${lesson.id}`,
    title: lesson.title,
    discipline: lesson.discipline ?? 'race',
    map: lesson.map,
    blocks: lesson.blocks,
    limits: { maxRules: lesson.maxRules },
    scoring: SCORING,
    seed: 7,
    core: CORE_VERSION,
  }
}

export function lessonById(id: string | null | undefined): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null
}

export const isSay = (s: Step): s is SayStep => 'say' in s
export const isAsk = (s: Step): s is AskStep => 'ask' in s
export const isRun = (s: Step): s is RunStep => 'run' in s
export const isCard = (s: Step): s is CardStep => 'card' in s
export const isDone = (s: Step): s is DoneStep => 'done' in s
