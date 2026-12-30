import type { ActionBlock } from '../core/types.ts'
import { EVERY_GAME } from '../core/types.ts'

/**
 * «Стоп». Робот стоит этот тик; на следующем правила читаются заново, и если
 * условие всё ещё держит — стоит дальше. Остановка навсегда — это правило
 * «всегда — стоп», а не особое состояние робота.
 */
export const stop: ActionBlock = {
  id: 'stop',
  kind: 'action',
  ui: { icon: 'stop', text: 'стоп', speech: 'стоп', color: 'motor' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-1',
  sim(ctx) {
    // В скрипте «стоп» — постоять один тик и идти дальше по списку.
    if (ctx.inSequence) ctx.maneuver(['W'])
    else ctx.intent('stop')
  },
  real: { needs: ['motor'], code: 'await robot.stop();' },
  example: {
    map: ['S.-.F'],
    brain: [[{ id: 'line', arg: 'under' }, [{ id: 'stop' }]], ['always', 'forward']],
    expect: { finished: false, stoppedAt: 2, dist: 2 },
  },
}
