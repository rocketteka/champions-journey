import type { CondBlock } from '../core/types.ts'

/** «Везу кубик» — память робота, а не клетка мира: кубик в руке. */
export const carrying: CondBlock = {
  id: 'carrying',
  kind: 'cond',
  ui: { icon: 'carrying', text: 'везу кубик', speech: 'везу кубик', color: 'sense' },
  worksIn: ['mission'],
  teachesAt: 'lesson-10',
  sim: (ctx) => ctx.sense.carrying,
  real: { needs: ['claw'], code: 'robot.holding()' },
  example: {
    discipline: 'mission',
    map: ['S.R.BF'],
    brain: [
      [{ id: 'cube', arg: 'under' }, [{ id: 'take' }]],
      [{ id: 'blue', arg: 'under' }, [{ id: 'drop' }]],
      [{ id: 'carrying' }, [{ id: 'forward', arg: 'slow' }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, delivered: 1, ticksMax: 60 },
  },
}
