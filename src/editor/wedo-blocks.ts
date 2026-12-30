import * as Blockly from 'blockly/core'
import { blockIcon } from './block-icons'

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

const DIRECTION_OPTIONS: [string, string][] = [
  ['вперёд', 'FORWARD'],
  ['назад', 'BACKWARD'],
]

export function registerWedoBlocks(): void {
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
    message0: '%1 мотор %2',
    args0: [
      blockIcon('motor-on', 'мотор'),
      {
        type: 'field_dropdown',
        name: 'STATE',
        options: [
          ['включить', 'ON'],
          ['выключить', 'OFF'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'Мотор крутится с заданной скоростью в заданную сторону.',
  },
  {
    type: 'robolab_motor_speed',
    message0: '%1 скорость мотора %2',
    args0: [
      blockIcon('motor-speed', 'скорость'),
      { type: 'field_number', name: 'SPEED', value: 60, min: 0, max: 100 },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'От 0 до 100. Ниже 15 мотор не проворачивается. Если он уже крутится, скорость меняется сразу.',
  },
  {
    type: 'robolab_motor_direction',
    message0: '%1 крутить %2',
    args0: [
      blockIcon('motor-direction', 'сторона вращения'),
      { type: 'field_dropdown', name: 'DIRECTION', options: DIRECTION_OPTIONS },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_MOTOR,
    tooltip: 'Мотор начинает крутиться в эту сторону прямо сейчас и не останавливается сам.',
  },
  {
    type: 'robolab_motor_for',
    message0: '%1 крутить %2 %3 секунд',
    args0: [
      blockIcon('motor-for', 'крутить столько-то'),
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
    tooltip: 'Проверяет датчик наклона один раз. Чтобы следить всё время, положи внутрь блока «всегда».',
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
    tooltip: 'Программа стоит здесь, пока датчик не наклонят как надо.',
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

  // ---------------------------------------------------------- звук и свет
  {
    type: 'robolab_sound',
    message0: '%1 сыграть %2 %3 секунд',
    args0: [
      blockIcon('sound', 'звук'),
      {
        type: 'field_dropdown',
        name: 'NOTE',
        options: [
          ['до', '262'],
          ['ре', '294'],
          ['ми', '330'],
          ['фа', '349'],
          ['соль', '392'],
          ['ля', '440'],
          ['си', '494'],
        ],
      },
      { type: 'field_number', name: 'SECONDS', value: 0.5, min: 0.1, max: 10, precision: 0.1 },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_OUTPUT,
    tooltip: 'Пищит встроенный динамик хаба.',
  },
  {
    type: 'robolab_led',
    message0: '%1 цвет лампочки %2',
    args0: [
      blockIcon('led', 'лампочка'),
      {
        type: 'field_dropdown',
        name: 'COLOR',
        options: [
          ['выключить', '0'],
          ['розовый', '1'],
          ['фиолетовый', '2'],
          ['синий', '3'],
          ['голубой', '4'],
          ['бирюзовый', '5'],
          ['зелёный', '6'],
          ['жёлтый', '7'],
          ['оранжевый', '8'],
          ['красный', '9'],
          ['белый', '10'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    colour: COLOR_OUTPUT,
    tooltip: 'Светодиод на самом хабе.',
  },
])
}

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
    { kind: 'block', type: 'robolab_sound' },
    { kind: 'block', type: 'robolab_led' },
  ],
}

/** Стартовая программа в новой мастерской: один блок «запустить». */
export const STARTER_WORKSPACE = {
  blocks: {
    languageVersion: 0,
    blocks: [{ type: 'robolab_start', x: 40, y: 40 }],
  },
}
