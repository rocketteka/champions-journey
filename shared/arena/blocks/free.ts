import { CELL_GAMES, sensor } from './sensor.ts'

/**
 * «Свободно» — впереди, слева или справа: там нет стены (шипы и звезда —
 * тоже «свободно»). Вместе со скриптом «повернуть налево, ехать вперёд»
 * это правило левой руки, которое проходит любой лабиринт без петель, — и
 * первое место, где ребёнку по-настоящему нужен скрипт из двух действий.
 */
export const free = sensor({
  id: 'free',
  text: 'свободно',
  sides: ['ahead', 'left', 'right'],
  read: (seen) => !seen.wall,
  worksIn: CELL_GAMES,
  teachesAt: 'lesson-8',
  real: { needs: ['motion'], code: '!robot.isNear()' },
  example: {
    // Правило левой руки: свободно слева — туда; стена впереди — направо; иначе прямо.
    map: ['#######', '#S..#F#', '##.##.#', '##....#', '#######'],
    brain: [
      [{ id: 'free', arg: 'left' }, [{ id: 'turn', arg: 'left' }, { id: 'forward' }]],
      [{ id: 'wall', arg: 'ahead' }, [{ id: 'turn', arg: 'right' }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, bumps: 0, ticksMax: 120 },
  },
})
