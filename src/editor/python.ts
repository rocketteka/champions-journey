import type * as Blockly from 'blockly/core'
import { pythonGenerator } from 'blockly/python'
import { HIGHLIGHT_MARK } from '../hub/prime-runtime'

/**
 * Питон из блоков. Он же витрина, он же то, что реально исполняется.
 *
 * Раньше генераторов было два: JavaScript, который исполнялся в браузере, и
 * Python, который просто показывали ребёнку — «смотри, твои блоки словами».
 * Витрина никогда не запускалась.
 *
 * С переездом на SPIKE Prime они схлопнулись в один. У Prime нет команды
 * «крути мотор»: программа уезжает на хаб файлом и исполняется там, а хаб
 * понимает MicroPython. То есть витрина и есть настоящая программа — а
 * JavaScript-генератор стал не нужен и удалён.
 *
 * Отсюда два режима на одном наборе блоков:
 *
 * - `toPython` — то, что видит ребёнок в режиме кода. Читаемо, без служебного.
 * - `toHubProgram` — то, что уезжает на хаб. То же самое плюс метки подсветки.
 */

pythonGenerator.INDENT = '    '
pythonGenerator.addReservedWords('robot,_mark,_finish,_Robot,_API')

const NOTE_NAMES: Record<string, string> = {
  '262': 'до', '294': 'ре', '330': 'ми', '349': 'фа',
  '392': 'соль', '440': 'ля', '494': 'си',
}

const TILT_CALLS: Record<string, string> = {
  FORWARD: 'robot.tilt_forward()',
  BACKWARD: 'robot.tilt_backward()',
  LEFT: 'robot.tilt_left()',
  RIGHT: 'robot.tilt_right()',
  NONE: 'robot.tilt_none()',
}

const TILT_NAMES: Record<string, string> = {
  FORWARD: 'вперёд',
  BACKWARD: 'назад',
  LEFT: 'влево',
  RIGHT: 'вправо',
  NONE: 'ровно',
}

const DISTANCE_CALLS: Record<string, string> = {
  NEAR: 'robot.is_near()',
  FAR: 'robot.is_far()',
}

const FORCE_CALLS: Record<string, string> = {
  PRESSED: 'robot.pressed()',
  RELEASED: 'not robot.pressed()',
}

type Gen = typeof pythonGenerator

/**
 * Порт мотора как аргумент вызова. «Любой» не пишем вовсе: `robot.forward()`
 * читается лучше, чем `robot.forward(None)`, а значит по умолчанию то же самое.
 */
const port = (block: Blockly.Block): string => {
  const value = block.getFieldValue('PORT')
  return value && value !== 'ANY' ? `'${value}'` : ''
}

/** Пустое тело цикла в Python — синтаксическая ошибка, нужен pass. */
const body = (generator: Gen, block: Blockly.Block): string =>
  generator.statementToCode(block, 'BODY') || generator.INDENT + 'pass\n'

pythonGenerator.forBlock['robolab_start'] = () => ''

pythonGenerator.forBlock['robolab_motor_on'] = (block: Blockly.Block) =>
  `robot.${block.getFieldValue('STATE') === 'ON' ? 'on' : 'off'}(${port(block)})\n`

pythonGenerator.forBlock['robolab_motor_speed'] = (block: Blockly.Block) => {
  const where = port(block)
  return `robot.speed(${Number(block.getFieldValue('SPEED'))}${where ? `, ${where}` : ''})\n`
}

pythonGenerator.forBlock['robolab_motor_direction'] = (block: Blockly.Block) =>
  `robot.${block.getFieldValue('DIRECTION') === 'BACKWARD' ? 'backward' : 'forward'}(${port(block)})\n`

pythonGenerator.forBlock['robolab_wait'] = (block: Blockly.Block) =>
  `robot.wait(${Number(block.getFieldValue('SECONDS'))})\n`

pythonGenerator.forBlock['robolab_repeat'] = (block: Blockly.Block, generator: Gen) =>
  `for _ in range(${Number(block.getFieldValue('TIMES'))}):\n${body(generator, block)}`

/**
 * «Всегда» с паузой в хвосте.
 *
 * Пауза не косметическая. Без неё цикл, внутри которого только проверка
 * датчика, крутится с полной скоростью процессора: хаб перестаёт успевать
 * отвечать по BLE, и «Стоп» доходит через раз. Десять миллисекунд ребёнку
 * незаметны, а хабу возвращают дыхание. На WeDo ту же роль играл `__loop`.
 */
pythonGenerator.forBlock['robolab_forever'] = (block: Blockly.Block, generator: Gen) =>
  `while True:\n${body(generator, block)}${generator.INDENT}robot.wait(0.01)\n`

pythonGenerator.forBlock['robolab_if_tilt'] = (block: Blockly.Block, generator: Gen) => {
  const call = TILT_CALLS[block.getFieldValue('TILT')] ?? 'False'
  return `if ${call}:\n${body(generator, block)}`
}

pythonGenerator.forBlock['robolab_if_distance'] = (block: Blockly.Block, generator: Gen) => {
  const call = DISTANCE_CALLS[block.getFieldValue('DISTANCE')] ?? 'False'
  return `if ${call}:\n${body(generator, block)}`
}

pythonGenerator.forBlock['robolab_wait_tilt'] = (block: Blockly.Block) =>
  `robot.wait_tilt('${TILT_NAMES[block.getFieldValue('TILT')] ?? 'ровно'}')\n`

pythonGenerator.forBlock['robolab_wait_distance'] = (block: Blockly.Block) =>
  block.getFieldValue('DISTANCE') === 'NEAR' ? 'robot.wait_near()\n' : 'robot.wait_far()\n'

pythonGenerator.forBlock['robolab_if_force'] = (block: Blockly.Block, generator: Gen) => {
  const call = FORCE_CALLS[block.getFieldValue('FORCE')] ?? 'False'
  return `if ${call}:\n${body(generator, block)}`
}

pythonGenerator.forBlock['robolab_wait_force'] = (block: Blockly.Block) =>
  block.getFieldValue('FORCE') === 'PRESSED' ? 'robot.wait_pressed()\n' : 'robot.wait_released()\n'

pythonGenerator.forBlock['robolab_if_color'] = (block: Blockly.Block, generator: Gen) => {
  const name = block.getFieldValue('COLOR')
  return `if robot.is_color('${name}'):\n${body(generator, block)}`
}

pythonGenerator.forBlock['robolab_motor_for'] = (block: Blockly.Block) => {
  const go = block.getFieldValue('DIRECTION') === 'BACKWARD' ? 'backward' : 'forward'
  const seconds = Number(block.getFieldValue('SECONDS'))
  const where = port(block)
  return `robot.${go}(${where})\nrobot.wait(${seconds})\nrobot.off(${where})\n`
}

pythonGenerator.forBlock['robolab_sound'] = (block: Blockly.Block) => {
  const note = block.getFieldValue('NOTE')
  const seconds = Number(block.getFieldValue('SECONDS'))
  return `robot.sound(${note}, ${seconds})  # ${NOTE_NAMES[note] ?? ''}\n`
}

pythonGenerator.forBlock['robolab_screen'] = (block: Blockly.Block) => {
  const what = block.getFieldValue('WHAT')
  return what === 'OFF' ? 'robot.screen(None)\n' : `robot.screen('${what}')\n`
}

/** Общая часть обоих режимов: пройтись по блокам от «запустить». */
function generate(workspace: Blockly.Workspace, prefix: string): string {
  const start = workspace.getBlocksByType('robolab_start', false)[0]
  if (!start || !start.getNextBlock()) return ''

  // Генератор Blockly — синглтон, префикс у него глобальный. Ставим на время
  // и снимаем сразу: иначе метки подсветки протекут в режим кода для ребёнка.
  const before = pythonGenerator.STATEMENT_PREFIX
  pythonGenerator.STATEMENT_PREFIX = prefix
  try {
    pythonGenerator.init(workspace)
    const code = pythonGenerator.blockToCode(start)
    return pythonGenerator.finish(typeof code === 'string' ? code : code[0]).trim()
  } finally {
    pythonGenerator.STATEMENT_PREFIX = before
  }
}

/** Программа на Python для показа ребёнку. Пустая мастерская — пустая строка. */
export function toPython(workspace: Blockly.Workspace): string {
  const program = generate(workspace, '')
  if (!program) return ''
  return `# Эта программа поедет на хаб и будет работать уже там.\n\n${program}\n`
}

/**
 * Программа для хаба: то же самое плюс метка перед каждым блоком.
 *
 * Метка — это `print`, который уезжает обратно в браузер обычным сообщением
 * консоли, и по нему редактор подсвечивает текущий блок. На WeDo это делал
 * `__step` прямо в цикле исполнения; здесь исполнение уехало на хаб, и
 * единственный обратный канал — то, что программа печатает.
 */
export function toHubProgram(workspace: Blockly.Workspace): string {
  // Кавычек вокруг %1 быть не должно: Blockly подставляет идентификатор уже
  // закавыченным. Со своими получалось `_mark(''id'')` — питон видит две
  // пустые строки подряд и падает на «invalid syntax», не сказав, где именно.
  return generate(workspace, '_mark(%1)\n')
}

export { HIGHLIGHT_MARK }
