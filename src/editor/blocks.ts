import * as Blockly from 'blockly/core'
import { blockIcon, type BlockIconName } from './block-icons'

/**
 * Небольшая палитра: столько, сколько нужно на уроки 1-4, и ни блоком больше.
 * Стандартные блоки Blockly не подключены — ребёнку они не нужны, а нам нечего
 * отлаживать.
 *
 * Датчики намеренно разведены по разным блокам: наклон отдельно, расстояние
 * отдельно. Один блок «если» с общим списком выглядел компактно, но врал —
 * в списке вперемешку лежали условия двух разных железок, и ребёнок не видел,
 * какой датчик ему вообще нужен в порту.
 */

const COLOR_MOTOR = '#f2a33c'
const COLOR_FLOW = '#5b8def'
const COLOR_TILT = '#3ec9a7'
const COLOR_DISTANCE = '#2ea3c9'
const COLOR_FORCE = '#e8697d'
const COLOR_LIGHT = '#7cc36a'
const COLOR_OUTPUT = '#b57bee'

/** Положения датчика наклона. Один список на все блоки про наклон. */
const TILT_OPTIONS: [string, string][] = [
  ['вперёд', 'FORWARD'],
  ['назад', 'BACKWARD'],
  ['влево', 'LEFT'],
  ['вправо', 'RIGHT'],
  ['ровно', 'NONE'],
]

/** Датчик движения меряет расстояние, но ребёнку нужны два понятных случая. */
const DISTANCE_OPTIONS: [string, string][] = [
  ['что-то близко', 'NEAR'],
  ['ничего рядом', 'FAR'],
]

/** Датчик силы: для ребёнка это просто кнопка, и называть её надо так. */
const FORCE_OPTIONS: [string, string][] = [
  ['кнопку нажали', 'PRESSED'],
  ['кнопку отпустили', 'RELEASED'],
]

/**
 * Цвета, которые датчик различает уверенно на деталях из набора.
 * Он умеет больше, но бирюзовый от синего и розовый от красного отличает
 * через раз — а ребёнок в этом случае решает, что сломался робот.
 */
const COLOR_OPTIONS: [string, string][] = [
  ['красный', 'красный'],
  ['жёлтый', 'жёлтый'],
  ['зелёный', 'зелёный'],
  ['синий', 'синий'],
  ['белый', 'белый'],
  ['чёрный', 'чёрный'],
]

/**
 * Порт мотора — буквой, как в родном приложении SPIKE.
 *
 * Ради этого списка мы и уходили с WeDo: портов шесть, и в модели их занято
 * бывает три-четыре. Без выбора порта второй мотор в программе не адресуешь
 * вовсе — а «подъёмный кран» и «луноход» из семестра это ровно два мотора.
 *
 * «Любой» стоит первым и потому оказывается значением по умолчанию. Это не
 * лень, а две вещи сразу: на первом уроке мотор один и порт ребёнку не нужен,
 * а мастерские, сохранённые до появления этого поля, открываются как открывались
 * — Blockly подставит в них первый вариант.
 */
const MOTOR_PORT_OPTIONS: [string, string][] = [
  ['любой', 'ANY'],
  ['A', 'A'],
  ['B', 'B'],
  ['C', 'C'],
  ['D', 'D'],
  ['E', 'E'],
  ['F', 'F'],
]

const DIRECTION_OPTIONS: [string, string][] = [
  ['вперёд', 'FORWARD'],
  ['назад', 'BACKWARD'],
]

const STATE_OPTIONS: [string, string][] = [
  ['включить', 'ON'],
  ['выключить', 'OFF'],
]

const NOTE_OPTIONS: [string, string][] = [
  ['до', '262'],
  ['ре', '294'],
  ['ми', '330'],
  ['фа', '349'],
  ['соль', '392'],
  ['ля', '440'],
  ['си', '494'],
]

const SCREEN_OPTIONS: [string, string][] = [
  ['ничего', 'OFF'],
  ['1', '1'],
  ['2', '2'],
  ['3', '3'],
  ['сердце', 'HEART'],
  ['улыбку', 'HAPPY'],
  ['грусть', 'SAD'],
]

/**
 * Как блок выглядит вне холста — картинка и цвет плитки.
 *
 * Нужно лесенке урока (`player/guide.ts`): ребёнок 4–7 лет не читает
 * «скорость мотора», он ищет в палитре такую же картинку на таком же цвете.
 * Поэтому подсказка показывает ровно то, что нарисовано на блоке.
 */
export interface BlockLook {
  readonly icon: BlockIconName
  readonly colour: string
}

export const BLOCK_LOOK: Readonly<Record<string, BlockLook>> = {
  robolab_start: { icon: 'start', colour: COLOR_FLOW },
  robolab_motor_on: { icon: 'motor-on', colour: COLOR_MOTOR },
  robolab_motor_speed: { icon: 'motor-speed', colour: COLOR_MOTOR },
  robolab_motor_direction: { icon: 'motor-direction', colour: COLOR_MOTOR },
  robolab_motor_for: { icon: 'motor-for', colour: COLOR_MOTOR },
  robolab_wait: { icon: 'wait', colour: COLOR_FLOW },
  robolab_repeat: { icon: 'repeat', colour: COLOR_FLOW },
  robolab_forever: { icon: 'forever', colour: COLOR_FLOW },
  robolab_if_tilt: { icon: 'if-tilt', colour: COLOR_TILT },
  robolab_wait_tilt: { icon: 'wait-tilt', colour: COLOR_TILT },
  robolab_if_distance: { icon: 'if-distance', colour: COLOR_DISTANCE },
  robolab_wait_distance: { icon: 'wait-distance', colour: COLOR_DISTANCE },
  robolab_if_force: { icon: 'if-force', colour: COLOR_FORCE },
  robolab_wait_force: { icon: 'wait-force', colour: COLOR_FORCE },
  robolab_if_color: { icon: 'if-color', colour: COLOR_LIGHT },
  robolab_sound: { icon: 'sound', colour: COLOR_OUTPUT },
  robolab_screen: { icon: 'led', colour: COLOR_OUTPUT },
}

const OPTION_LISTS: Readonly<Record<string, readonly [string, string][]>> = {
  TILT: TILT_OPTIONS,
  DISTANCE: DISTANCE_OPTIONS,
  FORCE: FORCE_OPTIONS,
  COLOR: COLOR_OPTIONS,
  DIRECTION: DIRECTION_OPTIONS,
  STATE: STATE_OPTIONS,
  NOTE: NOTE_OPTIONS,
  WHAT: SCREEN_OPTIONS,
}

/** Значение поля так, как оно написано на самом блоке: «вперёд», «60», «2 сек». */
export function fieldLabel(name: string, value: string | number): string {
  const options = OPTION_LISTS[name]
  if (options) return options.find(([, v]) => v === String(value))?.[0] ?? String(value)
  if (name === 'SECONDS') return `${value} сек`
  if (name === 'TIMES') return `${value} раз`
  return String(value)
}

Blockly.defineBlocksWithJsonArray([
  {
    type: 'robolab_start',
    message0: '%1 запустить программу',
    args0: [blockIcon('start', 'запустить')],
    nextStatement: null,
    colour: COLOR_FLOW,
    tooltip: 'С этого блока начинается программа. Он должен быть один.',
  },

  // ------------------------------------------------------------------ мотор
  {
    type: 'robolab_motor_on',
    message0: '%1 %2 мотор %3',
    args0: [
      blockIcon('motor-on', 'мотор'),
      { type: 'field_dropdown', name: 'PORT', options: MOTOR_PORT_OPTIONS },
      {
        type: 'field_dropdown',
        name: 'STATE',
        options: STATE_OPTIONS,
      },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'Мотор крутится с заданной скоростью в заданную сторону. «Любой» — первый мотор, который хаб найдёт сам.',
  },
  {
    type: 'robolab_motor_speed',
    message0: '%1 %2 скорость мотора %3',
    args0: [
      blockIcon('motor-speed', 'скорость'),
      { type: 'field_dropdown', name: 'PORT', options: MOTOR_PORT_OPTIONS },
      { type: 'field_number', name: 'SPEED', value: 60, min: 0, max: 100 },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'От 0 до 100. Ниже 15 мотор не проворачивается. Если он уже крутится, скорость меняется сразу.',
  },
  {
    type: 'robolab_motor_direction',
    message0: '%1 %2 крутить %3',
    args0: [
      blockIcon('motor-direction', 'сторона вращения'),
      { type: 'field_dropdown', name: 'PORT', options: MOTOR_PORT_OPTIONS },
      { type: 'field_dropdown', name: 'DIRECTION', options: DIRECTION_OPTIONS },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'Мотор начинает крутиться в эту сторону прямо сейчас и не останавливается сам.',
  },
  {
    type: 'robolab_motor_for',
    message0: '%1 %2 крутить %3 %4 секунд',
    args0: [
      blockIcon('motor-for', 'крутить столько-то'),
      { type: 'field_dropdown', name: 'PORT', options: MOTOR_PORT_OPTIONS },
      { type: 'field_dropdown', name: 'DIRECTION', options: DIRECTION_OPTIONS },
      { type: 'field_number', name: 'SECONDS', value: 2, min: 0.1, max: 300, precision: 0.1 },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'Покрутить и остановиться. Самая частая тройка «включить — подождать — выключить» одним блоком.',
  },

  // ----------------------------------------------------------- ход программы
  {
    type: 'robolab_wait',
    message0: '%1 ждать %2 секунд',
    args0: [
      blockIcon('wait', 'ждать'),
      { type: 'field_number', name: 'SECONDS', value: 1, min: 0, max: 300 },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_FLOW,
    tooltip: 'Пауза. Мотор при этом продолжает крутиться.',
  },
  {
    type: 'robolab_repeat',
    message0: '%1 повторить %2 раз',
    args0: [
      blockIcon('repeat', 'повторить'),
      { type: 'field_number', name: 'TIMES', value: 4, min: 1, max: 1000 },
    ],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'BODY' }],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_FLOW,
    tooltip: 'Повторяет вложенные блоки заданное число раз.',
  },
  {
    type: 'robolab_forever',
    message0: '%1 всегда',
    args0: [blockIcon('forever', 'всегда')],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'BODY' }],
    previousStatement: null,
    colour: COLOR_FLOW,
    tooltip: 'Повторяет бесконечно. Останавливается кнопкой «Стоп».',
  },

  // --------------------------------------------------------- датчик наклона
  {
    type: 'robolab_if_tilt',
    message0: '%1 если наклон %2',
    args0: [
      blockIcon('if-tilt', 'если наклон'),
      { type: 'field_dropdown', name: 'TILT', options: TILT_OPTIONS },
    ],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'BODY' }],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_TILT,
    tooltip: 'Проверяет, как наклонён сам хаб — датчик для этого не нужен. Чтобы следить всё время, положи внутрь блока «всегда».',
  },
  {
    type: 'robolab_wait_tilt',
    message0: '%1 ждать наклона %2',
    args0: [
      blockIcon('wait-tilt', 'ждать наклона'),
      { type: 'field_dropdown', name: 'TILT', options: TILT_OPTIONS },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_TILT,
    tooltip: 'Программа стоит здесь, пока хаб не наклонят как надо.',
  },

  // -------------------------------------------------------- датчик движения
  {
    type: 'robolab_if_distance',
    message0: '%1 если %2',
    args0: [
      blockIcon('if-distance', 'если датчик видит'),
      { type: 'field_dropdown', name: 'DISTANCE', options: DISTANCE_OPTIONS },
    ],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'BODY' }],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_DISTANCE,
    tooltip: 'Проверяет датчик движения один раз. Чтобы следить всё время, положи внутрь блока «всегда».',
  },
  {
    type: 'robolab_wait_distance',
    message0: '%1 ждать пока %2',
    args0: [
      blockIcon('wait-distance', 'ждать датчик'),
      { type: 'field_dropdown', name: 'DISTANCE', options: DISTANCE_OPTIONS },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_DISTANCE,
    tooltip: 'Программа стоит здесь, пока перед датчиком не появится (или не уедет) препятствие.',
  },

  // ------------------------------------------------------------ датчик силы
  //
  // Кнопка — самая понятная железка во всём наборе: ребёнок жмёт и сразу видит
  // ответ. У WeDo её не было, и первый урок приходилось строить на наклоне,
  // который надо ещё объяснить.
  {
    type: 'robolab_if_force',
    message0: '%1 если %2',
    args0: [
      blockIcon('if-force', 'если кнопка'),
      { type: 'field_dropdown', name: 'FORCE', options: FORCE_OPTIONS },
    ],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'BODY' }],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_FORCE,
    tooltip: 'Проверяет датчик силы один раз. Чтобы следить всё время, положи внутрь блока «всегда».',
  },
  {
    type: 'robolab_wait_force',
    message0: '%1 ждать пока %2',
    args0: [
      blockIcon('wait-force', 'ждать кнопку'),
      { type: 'field_dropdown', name: 'FORCE', options: FORCE_OPTIONS },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_FORCE,
    tooltip: 'Программа стоит здесь, пока кнопку не нажмут (или не отпустят).',
  },

  // ----------------------------------------------------------- датчик цвета
  {
    type: 'robolab_if_color',
    message0: '%1 если видит %2',
    args0: [
      blockIcon('if-color', 'если цвет'),
      { type: 'field_dropdown', name: 'COLOR', options: COLOR_OPTIONS },
    ],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'BODY' }],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_LIGHT,
    tooltip: 'Датчик цвета смотрит вниз, на деталь под ним. Держи его близко — с трёх сантиметров он уже не уверен.',
  },

  // ---------------------------------------------------------- звук и свет
  {
    type: 'robolab_sound',
    message0: '%1 сыграть %2 %3 секунд',
    args0: [
      blockIcon('sound', 'звук'),
      {
        type: 'field_dropdown',
        name: 'NOTE',
        options: NOTE_OPTIONS,
      },
      { type: 'field_number', name: 'SECONDS', value: 0.5, min: 0.1, max: 10, precision: 0.1 },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_OUTPUT,
    tooltip: 'Играет встроенный динамик хаба.',
  },
  {
    // У WeDo была цветная лампочка на хабе, у Prime её нет — зато есть экран
    // пять на пять. Обмен выгодный: лампочка умела десять цветов, экран умеет
    // показать цифру, букву и рожицу, и его видно с другого конца стола.
    type: 'robolab_screen',
    message0: '%1 показать %2',
    args0: [
      blockIcon('led', 'экран хаба'),
      {
        type: 'field_dropdown',
        name: 'WHAT',
        options: SCREEN_OPTIONS,
      },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_OUTPUT,
    tooltip: 'Экран из двадцати пяти лампочек на самом хабе.',
  },
])

/**
 * Плоский тулбокс: все блоки видно сразу, без категорий и раскрытий.
 * Разделители группируют их так же, как они лежат выше, — по железке.
 */
export const TOOLBOX: Blockly.utils.toolbox.ToolboxDefinition = {
  kind: 'flyoutToolbox',
  contents: [
    { kind: 'block', type: 'robolab_start' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_motor_on' },
    { kind: 'block', type: 'robolab_motor_speed' },
    { kind: 'block', type: 'robolab_motor_direction' },
    { kind: 'block', type: 'robolab_motor_for' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_wait' },
    { kind: 'block', type: 'robolab_repeat' },
    { kind: 'block', type: 'robolab_forever' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_if_tilt' },
    { kind: 'block', type: 'robolab_wait_tilt' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_if_distance' },
    { kind: 'block', type: 'robolab_wait_distance' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_if_force' },
    { kind: 'block', type: 'robolab_wait_force' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_if_color' },
    { kind: 'sep', gap: '16' },
    { kind: 'block', type: 'robolab_sound' },
    { kind: 'block', type: 'robolab_screen' },
  ],
}

/**
 * Палитра под урок: только перечисленные блоки, в том же порядке и с теми же
 * разделителями. Ребёнку, у которого в модели нет ни кнопки, ни датчика
 * цвета, эти блоки — лишние картинки, среди которых надо искать нужную.
 */
export function toolboxFor(
  types: readonly string[],
  source: Blockly.utils.toolbox.ToolboxDefinition = TOOLBOX,
): Blockly.utils.toolbox.ToolboxDefinition {
  const wanted = new Set(types)
  const contents: Blockly.utils.toolbox.ToolboxItemInfo[] = []
  const all = (source as Blockly.utils.toolbox.ToolboxInfo).contents
  for (const item of all) {
    if (item.kind === 'sep') {
      if (contents.length > 0 && contents[contents.length - 1]!.kind !== 'sep') contents.push(item)
      continue
    }
    if ('type' in item && typeof item.type === 'string' && wanted.has(item.type)) contents.push(item)
  }
  if (contents.length > 0 && contents[contents.length - 1]!.kind === 'sep') contents.pop()
  return { kind: 'flyoutToolbox', contents }
}

/** Стартовая программа в новой мастерской: один блок «запустить». */
export const STARTER_WORKSPACE = {
  blocks: {
    languageVersion: 0,
    blocks: [{ type: 'robolab_start', x: 40, y: 40 }],
  },
}
