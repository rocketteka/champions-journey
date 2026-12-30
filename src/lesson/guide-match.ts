import type * as Blockly from 'blockly/core'
import type { GuideBlock, GuideStep } from '../lesson/programs'

/**
 * Сверка лесенки с программой — без экрана и без DOM, чтобы её можно было
 * гонять и в node (`scripts/check-program.mjs --all`), и в уроке
 * (`player/guide.ts`). Как именно сверяется — см. там.
 */

function fits(block: Blockly.Block, want: GuideBlock): boolean {
  if (block.type !== want.type) return false
  for (const [name, value] of Object.entries(want.fields ?? {})) {
    if (String(block.getFieldValue(name)) !== String(value)) return false
  }
  return true
}

function* chain(start: Blockly.Block | null): Generator<Blockly.Block> {
  for (let block = start; block; block = block.getNextBlock()) yield block
}

/** Сколько ступенек подряд, начиная с первой, уже стоят в программе. */
export function matchedSteps(workspace: Blockly.Workspace, steps: readonly GuideStep[]): number {
  const start = workspace.getBlocksByType('robolab_start', false)[0]
  if (!start) return 0
  let prev: Blockly.Block = start
  let done = 0
  for (const step of steps) {
    let from: Blockly.Block | null
    switch (step.place ?? 'after') {
      case 'inside':
        from = prev.getInputTargetBlock('BODY')
        break
      case 'out': {
        const container = prev.getSurroundParent()
        if (!container) return done
        from = container.getNextBlock()
        break
      }
      default:
        from = prev.getNextBlock()
    }
    let found: Blockly.Block | null = null
    for (const block of chain(from)) {
      if (fits(block, step.block)) { found = block; break }
    }
    if (!found) return done
    prev = found
    done += 1
  }
  return done
}
