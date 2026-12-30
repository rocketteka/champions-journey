import type * as Blockly from 'blockly/core'
import { javascriptGenerator } from 'blockly/javascript'

/**
 * Генерируем обычный async/await JavaScript, а не код для интерпретатора.
 * Исполняется он через AsyncFunction, см. runner.ts.
 *
 * `__step` вставляется перед каждым блоком через STATEMENT_PREFIX: он
 * подсвечивает блок и проверяет флаг остановки. `__loop` дежурит в циклах,
 * чтобы пустой «всегда» не подвесил вкладку и чтобы «Стоп» ловился и там.
 * `robot` — рантайм с железом.
 */

javascriptGenerator.STATEMENT_PREFIX = 'await __step(%1);\n'
javascriptGenerator.addReservedWords('__step,__loop,robot')

type Gen = typeof javascriptGenerator

javascriptGenerator.forBlock['robolab_start'] = () => ''

javascriptGenerator.forBlock['robolab_motor_on'] = (block: Blockly.Block) =>
  block.getFieldValue('STATE') === 'ON' ? 'await robot.on();\n' : 'await robot.off();\n'

javascriptGenerator.forBlock['robolab_motor_speed'] = (block: Blockly.Block) =>
  `await robot.speed(${Number(block.getFieldValue('SPEED'))});\n`

javascriptGenerator.forBlock['robolab_motor_direction'] = (block: Blockly.Block) =>
  block.getFieldValue('DIRECTION') === 'BACKWARD'
    ? 'await robot.backward();\n'
    : 'await robot.forward();\n'

javascriptGenerator.forBlock['robolab_wait'] = (block: Blockly.Block) =>
  `await robot.wait(${Number(block.getFieldValue('SECONDS'))});\n`

javascriptGenerator.forBlock['robolab_repeat'] = (block: Blockly.Block, generator: Gen) => {
  const times = Number(block.getFieldValue('TIMES'))
  const body = generator.statementToCode(block, 'BODY')
  const i = generator.nameDB_?.getDistinctName('i', 'VARIABLE') ?? 'i'
  return `for (let ${i} = 0; ${i} < ${times}; ${i}++) {\n${body}await __loop();\n}\n`
}

javascriptGenerator.forBlock['robolab_forever'] = (block: Blockly.Block, generator: Gen) => {
  const body = generator.statementToCode(block, 'BODY')
  return `while (true) {\n${body}await __loop();\n}\n`
}

/** Условия датчиков — те же методы, что ребёнок напишет руками в коде. */
const TILT_CALLS: Record<string, string> = {
  FORWARD: 'robot.tiltForward()',
  BACKWARD: 'robot.tiltBackward()',
  LEFT: 'robot.tiltLeft()',
  RIGHT: 'robot.tiltRight()',
  NONE: 'robot.tiltNone()',
}

const TILT_NAMES: Record<string, string> = {
  FORWARD: 'вперёд',
  BACKWARD: 'назад',
  LEFT: 'влево',
  RIGHT: 'вправо',
  NONE: 'ровно',
}

const DISTANCE_CALLS: Record<string, string> = {
  NEAR: 'robot.isNear()',
  FAR: 'robot.isFar()',
}

javascriptGenerator.forBlock['robolab_if_tilt'] = (block: Blockly.Block, generator: Gen) => {
  const call = TILT_CALLS[block.getFieldValue('TILT')] ?? 'false'
  return `if (${call}) {\n${generator.statementToCode(block, 'BODY')}}\n`
}

javascriptGenerator.forBlock['robolab_if_distance'] = (block: Blockly.Block, generator: Gen) => {
  const call = DISTANCE_CALLS[block.getFieldValue('DISTANCE')] ?? 'false'
  return `if (${call}) {\n${generator.statementToCode(block, 'BODY')}}\n`
}

javascriptGenerator.forBlock['robolab_wait_tilt'] = (block: Blockly.Block) => {
  const name = TILT_NAMES[block.getFieldValue('TILT')] ?? 'ровно'
  return `await robot.waitTilt('${name}');\n`
}

javascriptGenerator.forBlock['robolab_wait_distance'] = (block: Blockly.Block) =>
  block.getFieldValue('DISTANCE') === 'NEAR' ? 'await robot.waitNear();\n' : 'await robot.waitFar();\n'

/**
 * «Крутить N секунд» разворачивается в три обычных вызова, а не в отдельный
 * метод рантайма. Так ребёнок во вкладке «Код» видит, из чего блок сложен,
 * и может собрать то же самое руками.
 */
javascriptGenerator.forBlock['robolab_motor_for'] = (block: Blockly.Block) => {
  const go = block.getFieldValue('DIRECTION') === 'BACKWARD' ? 'backward' : 'forward'
  const seconds = Number(block.getFieldValue('SECONDS'))
  return `await robot.${go}();\nawait robot.wait(${seconds});\nawait robot.off();\n`
}

javascriptGenerator.forBlock['robolab_sound'] = (block: Blockly.Block) => {
  const frequency = Number(block.getFieldValue('NOTE'))
  const seconds = Number(block.getFieldValue('SECONDS'))
  return `await robot.sound(${frequency}, ${seconds});\n`
}

javascriptGenerator.forBlock['robolab_led'] = (block: Blockly.Block) =>
  `await robot.led(${Number(block.getFieldValue('COLOR'))});\n`

export { javascriptGenerator }

/**
 * Собирает программу от блока «запустить». Отдельно лежащие стопки
 * не исполняются: они не должны втихую влиять на робота.
 *
 * `withStepHooks` выключается для показа кода человеку — тогда получается
 * ровно та же программа, только без служебной подсветки и проверок останова.
 */
export function generateProgram(
  workspace: Blockly.Workspace,
  { withStepHooks = true }: { withStepHooks?: boolean } = {},
): string {
  const start = workspace.getBlocksByType('robolab_start', false)[0]
  if (!start) throw new Error('Нет блока «запустить программу». Перетащи его из палитры.')
  if (!start.getNextBlock()) throw new Error('К блоку «запустить программу» ничего не прицеплено.')

  const prefix = javascriptGenerator.STATEMENT_PREFIX
  if (!withStepHooks) javascriptGenerator.STATEMENT_PREFIX = ''
  try {
    javascriptGenerator.init(workspace)
    const body = javascriptGenerator.blockToCode(start)
    const code = javascriptGenerator.finish(typeof body === 'string' ? body : body[0])
    return withStepHooks ? code : code.replace(/^[ \t]*await __loop\(\);[ \t]*\r?\n/gm, '').trim() + '\n'
  } finally {
    javascriptGenerator.STATEMENT_PREFIX = prefix
  }
}
