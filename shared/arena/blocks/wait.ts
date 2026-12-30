import type { ActionBlock, Primitive } from '../core/types.ts'
import { TICKS_PER_SECOND } from '../core/types.ts'

/**
 * «Ждать секунду». Десять тиков стоянки одним блоком — для скриптов:
 * «при старте: вперёд, вперёд, ждать, ждать, вперёд». Под шапкой
 * в одиночку ведёт себя как «стоп»: держит, пока условие держит.
 */
const SECOND: readonly Primitive[] = new Array<Primitive>(TICKS_PER_SECOND).fill('W')

export const wait: ActionBlock = {
  id: 'wait',
  kind: 'action',
  ui: { icon: 'wait', text: 'ждать секунду', speech: 'ждать секунду', color: 'motor' },
  worksIn: ['race', 'maze', 'line', 'mission'],
  teachesAt: 'lesson-3',
  sim(ctx) {
    if (ctx.inSequence) ctx.maneuver(SECOND)
    else ctx.intent('stop')
  },
  real: { needs: [], code: 'await robot.wait(1);' },
  example: {
    discipline: 'mission',
    params: { park: 1 },
    // Дорога через парковку: две секунды стоянки скриптом, потом домой.
    map: ['S.P.F'],
    brain: [[{ id: 'start' }, [{ id: 'forward' }, { id: 'forward' }, { id: 'wait' }, { id: 'wait' }]], ['always', 'forward']],
    expect: { finished: true, parked: 1, ticksMax: 60 },
  },
}
