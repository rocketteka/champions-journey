import { sensor } from './sensor.ts'

/** «Синяя площадка» — горит только с кубиком в руке: пора класть. Пара к «положить». */
export const blue = sensor({
  id: 'blue',
  text: 'синяя площадка',
  worksIn: ['mission'],
  teachesAt: 'lesson-10',
  real: { needs: ['color'], code: "robot.color() === 'blue'" },
  example: {
    discipline: 'mission',
    map: ['S.R.BF'],
    brain: [[{ id: 'cube', arg: 'under' }, [{ id: 'take' }]], [{ id: 'blue', arg: 'under' }, [{ id: 'drop' }]], ['always', 'forward']],
    expect: { finished: true, delivered: 1, ticksMax: 60 },
  },
})
