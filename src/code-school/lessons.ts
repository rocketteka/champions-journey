import {
  NOTE, after, forever, forward, has, ifFar, ifNear, ifTilt, numberOf, off, repeat, runFor, screen,
  sound, speed, waitFar, waitNear, within,
  type Prog, type ProgBlock, type Want,
} from './prog.ts'
import type { Cue, Report, Tilt } from './sim.ts'

/**
 * Школа кода: занятия, на которых Бип учит собирать программу из кубиков на
 * живом динозавре. Каждое занятие — один динозавр из «Мира динозавров»,
 * короткая палитра и сценарий шагов; страница (`src/code-school-main.ts`)
 * только исполняет сценарий, как автошкола арены исполняет свой.
 *
 * Шаги те же четыре рода, что в автошколе:
 *   • `say` — Бип объясняет: затемнение, дырка вокруг нужного места, «Дальше».
 *   • `ask` — Бип просит положить кубик: кольцо на кубике в палитре, картинка
 *     кубика в задании; шаг заканчивается сам, когда `check` увидит его в
 *     программе. «Покажи» кладёт `show` за ребёнка.
 *   • `run` — «Пуск»: динозавр исполняет программу, а сценарий по ходу сам
 *     ставит ладонь или наклоняет (`cues`). По отчёту прогона `route` решает,
 *     куда идти; `null` — остаться, сказать `stay` и дать попробовать снова.
 *   • `done` — занятие пройдено.
 *
 * Девять занятий — по одному приёму на каждое, в том порядке, в каком они
 * встречаются в программах уроков (`lesson/programs.ts`): кубик и пуск,
 * число на кубике, скорость, «повторить», «всегда» и стоп, датчик и два
 * «если», голос и экран, наклон, «ждать пока». Первый прогон почти каждого
 * занятия кончается бедой — не дошёл, упёрся, замолчал, — и ребёнок видит её
 * сам, прежде чем услышит, как чинить. Что беда наступает, а «Покажи» на
 * каждом шаге доводит до победы, проверяет `lessons.test.ts` симулятором.
 *
 * Здесь нет ничего про DOM: места-строки (`'run'`, `'hand'`) разрешает
 * страница, кубики в палитре и на холсте — редактор.
 */

export type Mood = 'idle' | 'happy' | 'cheer' | 'think' | 'oops'

/** Куда показать: место на странице или кубик — в палитре или уже на холсте. */
export type Spot =
  | 'run' | 'stop' | 'stage' | 'hand' | 'tilt' | 'hub' | 'editor' | 'motor' | 'eye'
  | { readonly palette: string }
  | { readonly block: Want }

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
  readonly at: Spot
  /** Сделано ли то, о чём просили: шаг заканчивается сам, как только это правда. */
  readonly check: (prog: Prog) => boolean
  /** Программа, которую кладёт «Покажи». Нет — кнопки нет. */
  readonly show?: Prog
  /** Кубик, который просим, — картинкой в задании. */
  readonly tile?: ProgBlock
  readonly mood?: Mood
}

export interface RunStep {
  readonly id?: string
  readonly run: string
  /** Куда идти после прогона: `id` шага; `null` — остаться и сказать `stay`. */
  readonly route: (r: Report) => string | null
  readonly stay: string
  /** Что сказать, когда программа пошла. */
  readonly watch?: string
  /** Что сценарий делает по ходу прогона: ладонь, наклон, слова. */
  readonly cues?: readonly Cue[]
  /** Через сколько секунд прогон обрывается сам. Нет — только стопом или концом программы. */
  readonly limit?: number
}

export interface DoneStep {
  readonly id?: string
  readonly done: string
  readonly text: string
}

export type Step = SayStep | AskStep | RunStep | DoneStep

/** Что перед носом у динозавра, когда сценарий или ребёнок «ставит ладонь». */
export type Probe = 'hand' | 'fish'

export interface Lesson {
  readonly id: string
  readonly title: string
  /** Одной фразой, что надо сделать: в списке занятий и вслух. */
  readonly goal: string
  /** Модель из `public/models` — тот же динозавр, что в уроке. */
  readonly model: string
  /** Какие кубики лежат в палитре. «Запустить» не кладём: он уже на холсте и всегда один. */
  readonly palette: readonly string[]
  /** С чего начинается холст. */
  readonly start: Prog
  /** Что ребёнок может делать с миром сам: ладонь, наклон. */
  readonly controls: readonly ('hand' | 'tilt')[]
  readonly probe?: Probe
  /** Цель впереди, в длинах динозавра, и что там стоит. */
  readonly goalAt?: { readonly at: number; readonly thing: 'palm' | 'bone' }
  readonly steps: readonly Step[]
}

// ─── чего ищем в программе ───────────────────────────────────────────────────

const MOTOR_FOR: Want = { type: 'robolab_motor_for' }
const FOR_FWD: Want = { type: 'robolab_motor_for', fields: { DIRECTION: 'FORWARD' } }
const FOR_BACK: Want = { type: 'robolab_motor_for', fields: { DIRECTION: 'BACKWARD' } }
const SPEED: Want = { type: 'robolab_motor_speed' }
const FWD: Want = { type: 'robolab_motor_direction', fields: { DIRECTION: 'FORWARD' } }
const OFF: Want = { type: 'robolab_motor_on', fields: { STATE: 'OFF' } }
const FOREVER: Want = { type: 'robolab_forever' }
const IF_NEAR: Want = { type: 'robolab_if_distance', fields: { DISTANCE: 'NEAR' } }
const IF_FAR: Want = { type: 'robolab_if_distance', fields: { DISTANCE: 'FAR' } }
const WAIT_NEAR: Want = { type: 'robolab_wait_distance', fields: { DISTANCE: 'NEAR' } }
const WAIT_FAR: Want = { type: 'robolab_wait_distance', fields: { DISTANCE: 'FAR' } }
const SOUND: Want = { type: 'robolab_sound' }
const SCREEN: Want = { type: 'robolab_screen' }
const TILT_FWD: Want = { type: 'robolab_if_tilt', fields: { TILT: 'FORWARD' } }
const TILT_NONE: Want = { type: 'robolab_if_tilt', fields: { TILT: 'NONE' } }

const P = {
  on: 'robolab_motor_on',
  speed: 'robolab_motor_speed',
  dir: 'robolab_motor_direction',
  for: 'robolab_motor_for',
  wait: 'robolab_wait',
  repeat: 'robolab_repeat',
  forever: 'robolab_forever',
  ifTilt: 'robolab_if_tilt',
  waitTilt: 'robolab_wait_tilt',
  ifDist: 'robolab_if_distance',
  waitDist: 'robolab_wait_distance',
  sound: 'robolab_sound',
  screen: 'robolab_screen',
} as const

/** Программа кончилась сама — не стопом и не по времени. */
const ended = (r: Report): boolean => r.outcome === 'ended'

// ─── занятия ─────────────────────────────────────────────────────────────────

export const LESSONS: readonly Lesson[] = [
  {
    id: 'go',
    title: 'Пуск',
    goal: 'Положи первый кубик и заставь диметродона идти',
    model: 'dimetrodon',
    palette: [P.for],
    start: [],
    controls: [],
    steps: [
      {
        say: 'Привет! Это диметродон. Сзади у него мотор, а мотор крутит ноги. Сам он не пойдёт: ему нужна программа. Напишем?',
        at: 'stage',
        mood: 'cheer',
        ok: 'Напишем!',
      },
      {
        say: 'Программа — это кубики столбиком. Кубик берёшь слева и кладёшь под «запустить». Робот читает их сверху вниз',
        at: 'editor',
        mood: 'think',
      },
      {
        ask: 'Возьми оранжевый кубик «крутить вперёд» и положи под «запустить»',
        at: { palette: P.for },
        check: (p) => has(p, MOTOR_FOR),
        show: [runFor('FORWARD', 3)],
        tile: runFor('FORWARD', 3),
        mood: 'happy',
      },
      {
        run: 'Есть программа! Жми зелёную кнопку и смотри на диметродона',
        watch: 'Мотор крутится, ноги пошли! Кубик, который работает сейчас, горит жёлтым',
        route: (r) => (r.forwardSec >= 0.8 ? 'win' : null),
        stay: 'Диметродон не пошёл. Кубик должен стоять прямо под «запустить». Поправь и жми ещё раз',
      },
      {
        id: 'win',
        done: 'Пошёл!',
        text: 'Один кубик — и диметродон идёт. Мотор крутился столько секунд, сколько написано на кубике, и встал',
      },
    ],
  },
  {
    id: 'far',
    title: 'Дальше',
    goal: 'Доведи зауропода до пальмы — поменяй число на кубике',
    model: 'sauropod',
    palette: [P.for],
    start: [runFor('FORWARD', 2)],
    controls: [],
    goalAt: { at: 1.6, thing: 'palm' },
    steps: [
      {
        say: 'Зауропод хочет к пальме, а она далеко. Программа уже есть: «крутить вперёд две секунды». Проверим, дойдёт ли',
        at: 'stage',
        mood: 'happy',
      },
      {
        run: 'Жми зелёную кнопку',
        route: (r) => (r.reached ? 'win' : 'short'),
        stay: 'Жми зелёную кнопку',
      },
      {
        id: 'short',
        say: 'Не дошёл! Две секунды кончились раньше пальмы. Число на кубике можно поменять: нажми на цифру и напиши больше',
        at: { block: MOTOR_FOR },
        mood: 'think',
      },
      {
        ask: 'Нажми на цифру 2 и напиши 4',
        at: { block: MOTOR_FOR },
        check: (p) => (numberOf(p, FOR_FWD, 'SECONDS') ?? 0) >= 3,
        show: [runFor('FORWARD', 4)],
        tile: runFor('FORWARD', 4),
      },
      {
        run: 'Четыре секунды. Жми зелёную!',
        route: (r) => (r.reached ? 'win' : null),
        stay: 'Всё ещё не дошёл? Секунд должно быть три или больше, а на кубике — «вперёд»',
      },
      {
        id: 'win',
        done: 'Дошёл до пальмы!',
        text: 'Числа на кубиках — это ручки. Больше секунд — дальше путь. Крути ручки и смотри, что меняется',
      },
    ],
  },
  {
    id: 'speed',
    title: 'Скорость',
    goal: 'Разгони тираннозавра до косточки кубиком «скорость»',
    model: 't-rex',
    palette: [P.speed, P.for],
    start: [speed(30), runFor('FORWARD', 3)],
    controls: [],
    goalAt: { at: 1.6, thing: 'bone' },
    steps: [
      {
        say: 'Тираннозавр крадётся: скорость тридцать. А косточка далеко. Посмотрим, добежит ли за три секунды',
        at: 'stage',
        mood: 'think',
      },
      {
        run: 'Жми зелёную кнопку',
        route: (r) => (r.reached ? 'win' : 'slow'),
        stay: 'Жми зелёную кнопку',
      },
      {
        id: 'slow',
        say: 'Медленно! Тридцать — это шаг. Кубик «скорость мотора» ставят перед «крутить»: число больше — робот быстрее. Самое большое — сто',
        at: { block: SPEED },
        mood: 'think',
      },
      {
        ask: 'Нажми на цифру 30 и напиши 100',
        at: { block: SPEED },
        check: (p) => (numberOf(p, SPEED, 'SPEED') ?? 0) >= 60,
        show: [speed(100), runFor('FORWARD', 3)],
        tile: speed(100),
      },
      {
        run: 'Сто! Жми зелёную',
        route: (r) => (r.reached ? 'win' : null),
        stay: 'Не добежал? Скорость нужна шестьдесят или больше, и «скорость» должна стоять выше «крутить»',
      },
      {
        id: 'win',
        done: 'Догнал!',
        text: 'Скорость — от нуля до ста. Маленькая — ползёт, большая — бежит. Мотор слушается кубика, который стоит выше',
      },
    ],
  },
  {
    id: 'dance',
    title: 'Танец',
    goal: 'Научи Дино-X танцевать: вперёд, назад — и так три раза',
    model: 'dino-x',
    palette: [P.for, P.repeat],
    start: [],
    controls: [],
    steps: [
      {
        say: 'Дино-X — робот-загадка без головы. Научим его танцевать: шаг вперёд, шаг назад',
        at: 'stage',
        mood: 'cheer',
      },
      {
        ask: 'Положи под «запустить» кубик «крутить вперёд» и напиши одну секунду',
        at: { palette: P.for },
        check: (p) => has(p, FOR_FWD),
        show: [runFor('FORWARD', 1)],
        tile: runFor('FORWARD', 1),
      },
      {
        ask: 'Теперь ещё один «крутить» — и выбери в списке «назад»',
        at: { palette: P.for },
        check: (p) => has(p, FOR_FWD) && has(p, FOR_BACK),
        show: [runFor('FORWARD', 1), runFor('BACKWARD', 1)],
        tile: runFor('BACKWARD', 1),
      },
      {
        run: 'Шаг вперёд, шаг назад. Жми зелёную!',
        route: (r) => (r.forwardSec >= 0.5 && r.backwardSec >= 0.5 ? 'once' : null),
        stay: 'Танца не вышло. Проверь: в первом кубике «вперёд», во втором — «назад»',
      },
      {
        id: 'once',
        say: 'Станцевал один раз и встал. А хочется три! Шесть кубиков не нужно: есть синий кубик «повторить». Всё, что внутри него, повторяется столько раз, сколько написано',
        at: { palette: P.repeat },
        mood: 'think',
      },
      {
        ask: 'Возьми «повторить», напиши 3 и положи оба шага внутрь',
        at: { palette: P.repeat },
        check: (p) => {
          const r = { type: P.repeat }
          return (numberOf(p, r, 'TIMES') ?? 0) >= 3 && within(p, r, FOR_FWD) && within(p, r, FOR_BACK)
        },
        show: [repeat(3, [runFor('FORWARD', 1), runFor('BACKWARD', 1)])],
        tile: repeat(3, []),
      },
      {
        run: 'Три раза! Жми зелёную',
        route: (r) => (r.forwardSec >= 2.5 && r.backwardSec >= 2.5 ? 'win' : null),
        stay: 'Оба шага должны лежать внутри «повторить», а на нём — три',
      },
      {
        id: 'win',
        done: 'Станцевал!',
        text: '«Повторить» — кубик-коробка: положил внутрь два шага, написал три — робот сделал шесть',
      },
    ],
  },
  {
    id: 'forever',
    title: 'Всегда',
    goal: 'Пусть плезиозавр плывёт без конца — и останови его сам',
    model: 'plesiosaurus',
    palette: [P.dir, P.for, P.forever],
    start: [runFor('FORWARD', 3)],
    controls: [],
    steps: [
      {
        say: 'Плезиозавр плывёт, машет ластами. Программа: «крутить три секунды». Три секунды — и ласты встанут. А море большое!',
        at: 'stage',
        mood: 'think',
      },
      {
        run: 'Жми зелёную кнопку',
        route: (r) => (ended(r) ? 'short' : r.forwardSec >= 2 ? 'win' : null),
        stay: 'Жми зелёную кнопку',
      },
      {
        id: 'short',
        say: 'Встал. Чтобы плыл без конца, есть синий кубик «всегда»: всё, что внутри, повторяется снова и снова, пока не нажмёшь стоп',
        at: { palette: P.forever },
        mood: 'think',
      },
      {
        ask: 'Положи «всегда» под «запустить», а внутрь — «крутить вперёд»',
        at: { palette: P.forever },
        check: (p) => within(p, FOREVER, FWD),
        show: [forever([forward])],
        tile: forever([]),
      },
      {
        run: 'Жми зелёную — и смотри, когда он остановится',
        cues: [{ at: 4, point: 'stop', say: 'Плывёт и плывёт! Остановить его можешь только ты: жми красную кнопку' }],
        limit: 40,
        route: (r) => (!ended(r) && r.forwardSec >= 2 ? 'win' : null),
        stay: 'Программа кончилась сама? «Крутить вперёд» должен лежать внутри «всегда»',
      },
      {
        id: 'win',
        done: 'Стоп!',
        text: '«Всегда» крутится, пока не нажмёшь стоп. Так живут почти все программы роботов: смотрят вокруг снова и снова',
      },
    ],
  },
  {
    id: 'eyes',
    title: 'Глаза',
    goal: 'Научи стегозавра видеть ладонь и останавливаться',
    model: 'stegosaurus',
    palette: [P.dir, P.on, P.forever, P.ifDist],
    start: [forever([forward])],
    controls: ['hand'],
    probe: 'hand',
    steps: [
      {
        say: 'Стегозавр идёт всегда. А впереди — ладонь. Вот кнопка: нажми — и ладонь встанет перед носом. Во время прогона я поставлю её сам',
        at: 'hand',
        mood: 'think',
      },
      {
        run: 'Жми зелёную и смотри, что будет',
        cues: [{ at: 2.5, hand: true, say: 'Ладонь!' }],
        limit: 6,
        route: (r) => (r.bumps > 0 ? 'bump' : r.stopsAtHand > 0 ? 'win' : null),
        stay: 'Жми зелёную, а ладонь я поставлю',
      },
      {
        id: 'bump',
        say: 'Бум! Упёрся в ладонь и всё равно идёт: он же не видит. Глаза робота — голубой кубик «если». Датчик в голове смотрит вперёд: что-то близко или ничего рядом',
        at: 'eye',
        mood: 'oops',
      },
      {
        ask: 'Положи в «всегда» кубик «если ничего рядом», а «крутить вперёд» — внутрь него',
        at: { palette: P.ifDist },
        check: (p) => within(p, IF_FAR, FWD),
        show: [forever([ifFar([forward])])],
        tile: ifFar([]),
      },
      {
        ask: 'Теперь под него — «если что-то близко», а внутрь — «мотор выключить»',
        at: { palette: P.ifDist },
        check: (p) => within(p, IF_FAR, FWD) && within(p, IF_NEAR, OFF),
        show: [forever([ifFar([forward]), ifNear([off])])],
        tile: ifNear([]),
      },
      {
        run: 'Жми зелёную — ладонь снова будет',
        cues: [{ at: 2.5, hand: true, say: 'Ладонь!' }, { at: 5, hand: false, say: 'Убираю' }],
        limit: 7,
        route: (r) => (r.stopsAtHand > 0 && r.bumps === 0 ? 'win' : null),
        stay: 'Опять бум? «Мотор выключить» — внутри «если что-то близко», а оба «если» — внутри «всегда»',
      },
      {
        id: 'win',
        done: 'Увидел!',
        text: 'Два «если» на один датчик: пусто — иди, близко — стой. «Всегда» проверяет их много раз в секунду',
      },
    ],
  },
  {
    id: 'voice',
    title: 'Голос',
    goal: 'Пусть птеранодон кричит и улыбается, когда видит рыбу',
    model: 'pteranodon',
    palette: [P.dir, P.on, P.forever, P.ifDist, P.sound, P.screen],
    start: [forever([ifFar([forward]), ifNear([off])])],
    controls: ['hand'],
    probe: 'fish',
    steps: [
      {
        say: 'Птеранодон машет крыльями и уже умеет видеть: рыба близко — стоп. Но он молчит. Фиолетовые кубики — голос и экран',
        at: 'stage',
        mood: 'happy',
      },
      {
        ask: 'Положи «сыграть» внутрь «если что-то близко», под «мотор выключить»',
        at: { palette: P.sound },
        check: (p) => within(p, IF_NEAR, SOUND),
        show: [forever([ifFar([forward]), ifNear([off, sound(NOTE.si, 0.3)])])],
        tile: sound(NOTE.si, 0.3),
      },
      {
        ask: 'И «показать улыбку» — туда же',
        at: { palette: P.screen },
        check: (p) => within(p, IF_NEAR, SOUND) && within(p, IF_NEAR, SCREEN),
        show: [forever([ifFar([forward]), ifNear([off, sound(NOTE.si, 0.3), screen('HAPPY')])])],
        tile: screen('HAPPY'),
      },
      {
        run: 'Жми зелёную — я покажу рыбу',
        cues: [{ at: 2.5, hand: true, say: 'Рыба!' }, { at: 5.5, hand: false, say: 'Уплыла' }],
        limit: 7,
        route: (r) => (r.sounds > 0 && r.faces.length > 0 ? 'win' : null),
        stay: 'Молчит? «Сыграть» и «показать» должны лежать внутри «если что-то близко»',
      },
      {
        id: 'win',
        done: 'Крикнул!',
        text: '«Сыграть» — голос робота, «показать» — рожица на экране. Клади их туда, где робот что-то заметил',
      },
    ],
  },
  {
    id: 'tilt',
    title: 'Наклон',
    goal: 'Стрекоза в руках: наклонил — машет, выровнял — замерла',
    model: 'meganeura',
    palette: [P.dir, P.on, P.forever, P.ifTilt],
    start: [],
    controls: ['tilt'],
    steps: [
      {
        say: 'Меганевру держат в руках. Наклон хаб чувствует сам, датчик не нужен. Вот кнопки: наклони её носом вниз и выровняй',
        at: 'tilt',
        mood: 'think',
      },
      {
        ask: 'Под «запустить» — «всегда», внутрь — «если наклон вперёд», а в него — «крутить вперёд»',
        at: { palette: P.forever },
        check: (p) => has(p, FOREVER) && within(p, TILT_FWD, FWD),
        show: [forever([ifTilt('FORWARD', [forward])])],
        tile: ifTilt('FORWARD', []),
      },
      {
        ask: 'Под первое «если» — «если наклон ровно», а внутрь — «мотор выключить»',
        at: { palette: P.ifTilt },
        check: (p) => within(p, TILT_FWD, FWD) && within(p, TILT_NONE, OFF),
        show: [forever([ifTilt('FORWARD', [forward]), ifTilt('NONE', [off])])],
        tile: ifTilt('NONE', []),
      },
      {
        run: 'Жми зелёную — я буду наклонять',
        cues: [
          { at: 1.5, tilt: 'вперёд', say: 'Наклоняю!' },
          { at: 4, tilt: 'ровно', say: 'Ровно' },
          { at: 5.5, tilt: 'вперёд', say: 'И снова' },
        ],
        limit: 7.5,
        route: (r) => (r.tiltMotorSec['вперёд'] >= 1 && r.tiltMotorSec['ровно'] < 0.5 ? 'win' : null),
        stay: 'Крылья не слушаются? «Крутить вперёд» — внутри «если наклон вперёд», «мотор выключить» — внутри «если наклон ровно»',
      },
      {
        id: 'win',
        done: 'Слушается!',
        text: 'Наклон — ещё одни глаза робота, и датчик для него не нужен: хаб чувствует сам',
      },
    ],
  },
  {
    id: 'wait',
    title: 'Ждать',
    goal: 'Черепаха замирает и ползёт дальше — без единого «если»',
    model: 'meiolania',
    palette: [P.dir, P.on, P.forever, P.waitDist],
    start: [],
    controls: ['hand'],
    probe: 'hand',
    steps: [
      {
        say: 'Черепаха ползёт. Увидит опасность — замрёт, опасность уйдёт — поползёт дальше. Соберём это без «если»: как рассказ сверху вниз',
        at: 'stage',
        mood: 'think',
      },
      {
        ask: 'Под «запустить» — «всегда», а внутрь — «крутить вперёд»',
        at: { palette: P.forever },
        check: (p) => within(p, FOREVER, FWD),
        show: [forever([forward])],
        tile: forward,
      },
      {
        ask: 'Под ним — «ждать пока что-то близко». Черепаха ползёт, пока пусто',
        at: { palette: P.waitDist },
        check: (p) => within(p, FOREVER, FWD) && after(p, FWD, WAIT_NEAR),
        show: [forever([forward, waitNear])],
        tile: waitNear,
      },
      {
        ask: 'Под ним — «мотор выключить»: увидела — замерла',
        at: { palette: P.on },
        check: (p) => after(p, FWD, WAIT_NEAR) && after(p, WAIT_NEAR, OFF),
        show: [forever([forward, waitNear, off])],
        tile: off,
      },
      {
        ask: 'И последний — «ждать пока ничего рядом»: стоим, пока опасность не уйдёт',
        at: { palette: P.waitDist },
        check: (p) => after(p, WAIT_NEAR, OFF) && after(p, OFF, WAIT_FAR),
        show: [forever([forward, waitNear, off, waitFar])],
        tile: waitFar,
      },
      {
        run: 'Жми зелёную — опасность будет',
        cues: [{ at: 2, hand: true, say: 'Опасность!' }, { at: 4.5, hand: false, say: 'Ушла' }],
        limit: 7,
        route: (r) => (r.stopsAtHand > 0 && r.resumes > 0 && r.bumps === 0 ? 'win' : null),
        stay: 'Черепаха не замерла или не поползла снова? Порядок такой: вперёд, ждать близко, выключить, ждать пусто',
      },
      {
        id: 'win',
        done: 'Рассказ готов!',
        text: '«Ждать пока» держит программу на месте. Без «если» вышел рассказ сверху вниз, а «всегда» начинает его заново',
      },
    ],
  },
]

export function lessonById(id: string | null | undefined): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null
}

export const isSay = (s: Step): s is SayStep => 'say' in s
export const isAsk = (s: Step): s is AskStep => 'ask' in s
export const isRun = (s: Step): s is RunStep => 'run' in s
export const isDone = (s: Step): s is DoneStep => 'done' in s

/** Все реплики занятия по порядку — для записи голоса (`scripts/gen-voice.mjs`). */
export function linesOf(lesson: Lesson): readonly string[] {
  const out: string[] = []
  for (const s of lesson.steps) {
    if (isSay(s)) out.push(s.say)
    else if (isAsk(s)) out.push(s.ask)
    else if (isRun(s)) {
      out.push(s.run, s.stay)
      if (s.watch) out.push(s.watch)
      for (const c of s.cues ?? []) if (c.say) out.push(c.say)
    } else out.push(`${s.done} ${s.text}`)
  }
  return out
}

export type { Tilt }
