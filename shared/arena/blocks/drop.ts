import type { ActionBlock } from '../core/types.ts'

/** «Положить» — кубик из руки под робота: на синей площадке это доставка, где угодно ещё — просто положил. */
export const drop: ActionBlock = {
  id: 'drop',
  kind: 'action',
  ui: { icon: 'drop', text: 'положить', speech: 'положить', color: 'motor' },
  worksIn: ['mission'],
  teachesAt: 'lesson-10',
  sim(ctx) {
    if (ctx.inSequence) ctx.maneuver(['D'])
    else ctx.intent('drop')
  },
  real: { needs: ['claw'], code: 'await robot.release();' },
  example: {
    discipline: 'mission',
    map: ['S.R.BF'],
    brain: [[{ id: 'cube', arg: 'under' }, [{ id: 'take' }]], [{ id: 'blue', arg: 'under' }, [{ id: 'drop' }]], ['always', 'forward']],
    expect: { finished: true, delivered: 1, ticksMax: 60 },
  },
}
