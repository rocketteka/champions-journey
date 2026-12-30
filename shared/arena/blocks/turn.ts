import type { ActionBlock, Primitive } from '../core/types.ts'
import { EVERY_GAME } from '../core/types.ts'

/**
 * «Повернуть налево / направо / кругом». Поворот занимает тик и делается
 * манёвром из примитивов, «кругом» — два поворота налево: у ядра один
 * способ крутить робота.
 */
const TURNS: Readonly<Record<string, readonly Primitive[]>> = { left: ['L'], right: ['R'], around: ['L', 'L'] }

export const turn: ActionBlock = {
  id: 'turn',
  kind: 'action',
  ui: { icon: 'turn', text: 'повернуть', speech: 'повернуть', color: 'motor' },
  args: ['left', 'right', 'around'],
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-3',
  sim(ctx, arg) {
    ctx.maneuver(TURNS[arg ?? 'left'] ?? TURNS['left'] ?? ['L'])
  },
  real: { needs: ['motor2'], code: 'await robot.turn(90);' },
  example: {
    map: ['S.#', '..#', '.F#'],
    brain: [[{ id: 'wall', arg: 'ahead' }, [{ id: 'turn', arg: 'right' }]], ['always', 'forward']],
    expect: { finished: true, bumps: 0, ticksMax: 20 },
  },
}
