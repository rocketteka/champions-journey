/**
 * Точка входа для `check-program.mjs`: собирает мастерскую без экрана.
 *
 * Blockly умеет работать без DOM, если не создавать `WorkspaceSvg`: обычный
 * `Workspace` держит блоки, сериализацию и генераторы, а рисовать ему нечего.
 * Именно на таком и гоняется проверка.
 */
import * as Blockly from 'blockly/core'
import { STARTER_WORKSPACE } from '../src/editor/blocks'
import { toHubProgram } from '../src/editor/python'
import { buildProgram } from '../src/hub/prime-runtime'
import { programFor, programIds } from '../src/lesson/programs'
import { matchedSteps } from '../src/lesson/guide-match'

function build(state: Record<string, unknown>): string {
  const workspace = new Blockly.Workspace()
  Blockly.serialization.workspaces.load(state, workspace)
  return buildProgram(toHubProgram(workspace))
}

/** Все уроки, у которых есть программа. */
export const lessonIds = (): readonly string[] => programIds()

/** Программа урока — та, что открывается по кнопке «покажи, как можно». */
export function buildLessonProgram(id = 'mine-railway'): string {
  const lesson = programFor(id)
  if (!lesson) throw new Error(`у урока ${id} нет программы`)
  return build(lesson.workspace as Record<string, unknown>)
}

/**
 * Лесенка урока обязана сходиться с его программой: загружаем программу и
 * проверяем, что все ступеньки зачитываются. Иначе ребёнок, собравший ровно
 * то, что просил Бип, увидит незакрытую ступеньку.
 */
export function checkGuide(id: string): { steps: number; matched: number } {
  const lesson = programFor(id)
  if (!lesson) throw new Error(`у урока ${id} нет программы`)
  const steps = lesson.guide ?? []
  const workspace = new Blockly.Workspace()
  Blockly.serialization.workspaces.load(lesson.workspace as Record<string, unknown>, workspace)
  return { steps: steps.length, matched: matchedSteps(workspace, steps) }
}

/** Пустая мастерская: один блок «запустить». */
export function buildStarterProgram(): string {
  return build(STARTER_WORKSPACE as unknown as Record<string, unknown>)
}

/**
 * Два мотора на разных портах — то, ради чего мы ушли с WeDo.
 * Проверяет, что буква порта доезжает из блока до вызова на хабе.
 */
export function buildTwoMotorProgram(): string {
  return build({
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'robolab_start',
          x: 40,
          y: 40,
          next: {
            block: {
              type: 'robolab_motor_speed',
              fields: { PORT: 'A', SPEED: 80 },
              next: {
                block: {
                  type: 'robolab_motor_direction',
                  fields: { PORT: 'A', DIRECTION: 'FORWARD' },
                  next: {
                    block: {
                      type: 'robolab_motor_for',
                      fields: { PORT: 'D', DIRECTION: 'BACKWARD', SECONDS: 1.5 },
                      next: { block: { type: 'robolab_motor_on', fields: { PORT: 'ANY', STATE: 'OFF' } } },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    },
  })
}
