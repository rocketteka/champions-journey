import type { FixtureProgram, Instruction, ProgramIR } from './ir';

/** Compile a fixture / JSON program into flat IR. Stage 1 has no Blockly yet. */
export function compileFixture(program: FixtureProgram): ProgramIR {
  const instructions: Instruction[] = [];

  for (const block of program.blocks) {
    switch (block.type) {
      case 'set_motors':
        instructions.push({ op: 'set_drive_pair', pair: block.pair });
        break;
      case 'set_speed':
        instructions.push({
          op: 'set_drive_speed',
          percent: clamp(block.percent, 0, 100),
        });
        break;
      case 'move':
        instructions.push({
          op: 'move',
          direction: block.direction,
          steering: block.steering,
          amount: block.amount,
          unit: block.unit,
        });
        break;
      case 'start_drive':
        instructions.push({
          op: 'start_drive',
          direction: block.direction,
          steering: block.steering,
        });
        break;
      case 'stop_drive':
        instructions.push({ op: 'stop_drive' });
        break;
      case 'wait':
        instructions.push({ op: 'wait_seconds', seconds: block.seconds });
        break;
      default: {
        const _exhaustive: never = block;
        throw new Error(`Unknown fixture block: ${JSON.stringify(_exhaustive)}`);
      }
    }
  }

  return { id: program.id, instructions };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
