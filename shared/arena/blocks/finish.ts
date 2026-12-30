import { sensor } from './sensor.ts'

/**
 * «Финиш» — флажок в соседней клетке. Не поиск пути: на одну клетку, как и
 * всё остальное. Пригождается, когда финиш сбоку от дороги.
 */
export const finish = sensor({
  id: 'finish',
  text: 'финиш',
  worksIn: ['race', 'maze', 'line'],
  teachesAt: 'lesson-9',
  real: null,
  example: {
    map: ['..F', 'S..'],
    brain: [[{ id: 'finish', arg: 'left' }, [{ id: 'turn', arg: 'left' }, { id: 'forward' }]], ['always', 'forward']],
    expect: { finished: true, bumps: 0, ticksMax: 20 },
  },
})
