import { CELL_GAMES, sensor } from './sensor.ts'

/** «Стена» — впереди, слева или справа: клетка там — стена или край карты. */
export const wall = sensor({
  id: 'wall',
  text: 'стена',
  sides: ['ahead', 'left', 'right'],
  worksIn: CELL_GAMES,
  teachesAt: 'lesson-2',
  real: { needs: ['motion'], code: 'robot.isNear()' },
  example: {
    map: ['S..#'],
    brain: [[{ id: 'wall', arg: 'ahead' }, [{ id: 'stop' }]], ['always', 'forward']],
    expect: { finished: false, bumps: 0, stoppedAt: 2 },
  },
})
