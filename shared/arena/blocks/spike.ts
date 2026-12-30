import { sensor } from './sensor.ts'

/** «Шипы»: срабатывает за тик до въезда, и «ехать вперёд медленно» успевает спасти. */
export const spike = sensor({
  id: 'spike',
  text: 'шипы',
  worksIn: ['race', 'maze', 'line', 'mission'],
  teachesAt: 'lesson-4',
  real: { needs: ['motion'], code: 'robot.isNear()' },
  example: {
    map: ['S.^..F'],
    brain: [[{ id: 'spike', arg: 'ahead' }, [{ id: 'forward', arg: 'slow' }]], ['always', 'forward']],
    expect: { finished: true, crashes: 0, ticksMax: 40 },
  },
})
