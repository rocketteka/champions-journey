import { sensor } from './sensor.ts'

/**
 * «Кубик» — красный кубик этого робота, ещё не доставленный, а рука пуста.
 * Кубик, уже лежащий на синей площадке, датчик не видит. Пара к «взять».
 */
export const cube = sensor({
  id: 'cube',
  text: 'кубик',
  worksIn: ['mission'],
  teachesAt: 'lesson-10',
  real: { needs: ['color'], code: "robot.color() === 'red'" },
  example: {
    discipline: 'mission',
    // К кубику подъезжает медленно, берёт, везёт на синюю площадку и едет домой.
    map: ['S.R.BF'],
    brain: [
      [{ id: 'cube', arg: 'ahead' }, [{ id: 'forward', arg: 'slow' }]],
      [{ id: 'cube', arg: 'under' }, [{ id: 'take' }]],
      [{ id: 'blue', arg: 'under' }, [{ id: 'drop' }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, delivered: 1, ticksMax: 60 },
  },
})
