import type { ActionBlock } from '../core/types.ts'
import { EVERY_GAME, PACE_SLOW } from '../core/types.ts'

/**
 * «Ехать вперёд» — быстро или медленно. Блок только ставит намерение:
 * свободна ли клетка впереди, решает ядро в `resolve`. Так ни один блок не
 * может протащить робота сквозь стену, и вся физика лежит в одном месте.
 *
 * Темп сбрасывается на быстрый в начале каждого тика, поэтому медленно
 * робот едет ровно пока правило срабатывает. Робот въезжает в клетку с тем
 * темпом, что стоял в этот тик, и «впереди шипы — ехать вперёд медленно»
 * успевает его замедлить за тик до въезда.
 *
 * Внутри скрипта из нескольких действий — это одна клетка (манёвр `F` или
 * `f`): иначе следующее действие не настало бы никогда.
 */
export const forward: ActionBlock = {
  id: 'forward',
  kind: 'action',
  ui: { icon: 'forward', text: 'ехать вперёд', speech: 'ехать вперёд', color: 'motor' },
  args: ['fast', 'slow'],
  defaultArg: 'fast',
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-1',
  sim(ctx, arg) {
    const slow = arg === 'slow'
    if (ctx.inSequence) {
      ctx.maneuver([slow ? 'f' : 'F'])
      return
    }
    if (slow) ctx.robot.pace = PACE_SLOW
    ctx.intent('forward')
  },
  real: { needs: ['motor'], code: 'await robot.speed(80); await robot.forward();' },
  example: {
    map: ['S.^..F'],
    brain: [[{ id: 'spike', arg: 'ahead' }, [{ id: 'forward', arg: 'slow' }]], ['always', 'forward']],
    expect: { finished: true, crashes: 0, bumps: 0, ticksMax: 40 },
  },
}
