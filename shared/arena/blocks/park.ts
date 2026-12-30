import { sensor } from './sensor.ts'

/**
 * «Парковка» — которую ещё не отстоял. «Подо мной парковка — стоп» держит
 * робота нужное число секунд и сам его отпускает: датчик гаснет, когда
 * парковка засчитана.
 */
export const park = sensor({
  id: 'park',
  text: 'парковка',
  worksIn: ['mission'],
  teachesAt: 'lesson-10',
  real: { needs: ['color'], code: "robot.color() === 'white'" },
  example: {
    discipline: 'mission',
    params: { park: 1 },
    map: ['S.P.F'],
    brain: [[{ id: 'park', arg: 'under' }, [{ id: 'stop' }]], ['always', 'forward']],
    expect: { finished: true, parked: 1, ticksMax: 40 },
  },
})
