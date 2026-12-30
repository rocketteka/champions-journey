import { sensor } from './sensor.ts'

/**
 * «Линия» — датчик цвета на одну клетку. Под роботом — только сама линия;
 * впереди и сбоку — и старт, финиш, станции миссии, чтобы дорога сквозь
 * них не обрывалась. Из трёх правил («впереди линия — вперёд», «слева
 * линия — налево», «справа линия — направо») ребёнок собирает робота по
 * линии сам; готового блока нет нарочно.
 */
export const line = sensor({
  id: 'line',
  text: 'линия',
  worksIn: ['race', 'maze', 'line', 'mission'],
  teachesAt: 'lesson-7',
  real: { needs: ['color'], code: "robot.color() === 'black'" },
  example: {
    discipline: 'line',
    // Линия уходит вниз, потом снова направо: два поворота, один датчик с двумя сторонами.
    map: ['S--.', '..-.', '..-F'],
    brain: [
      [{ id: 'line', arg: 'ahead' }, [{ id: 'forward' }]],
      [{ id: 'line', arg: 'left' }, [{ id: 'turn', arg: 'left' }]],
      [{ id: 'line', arg: 'right' }, [{ id: 'turn', arg: 'right' }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, off: 0, bumps: 0, ticksMax: 30 },
  },
})
