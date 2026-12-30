import { sensor } from './sensor.ts'

/**
 * «Звезда» — в клетке впереди, сбоку или под роботом, и только та, которую
 * этот робот ещё не брал. Датчик видит на одну клетку: звезду за углом
 * ребёнок ищет сам — сбоку, поворотом.
 */
export const star = sensor({
  id: 'star',
  text: 'звезда',
  worksIn: ['race', 'clean'],
  teachesAt: 'lesson-6',
  real: null,
  example: {
    // Звезда на верхней дорожке: увидел слева — заехал за ней и поехал дальше по той дорожке.
    map: ['....*...', 'S......F'],
    brain: [
      [{ id: 'star', arg: 'left' }, [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }]],
      [{ id: 'wall', arg: 'ahead' }, [{ id: 'turn', arg: 'right' }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, stars: 1, bumps: 0, ticksMax: 40 },
  },
})
