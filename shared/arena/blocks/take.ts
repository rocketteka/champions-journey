import type { ActionBlock } from '../core/types.ts'

/**
 * «Взять» — то, что под роботом: звезду в счёт, кубик в руку. Рука одна.
 * Занимает тик; если брать нечего — просто стоит тик, рука хватает пустоту.
 *
 * Есть на неделе — звёзды больше не берутся сами при въезде: робот должен
 * встать на звезду и взять её («подо мной звезда — взять»). В наборе гонки
 * по умолчанию этого блока нет, организатор ставит галочку сам.
 */
export const take: ActionBlock = {
  id: 'take',
  kind: 'action',
  ui: { icon: 'take', text: 'взять', speech: 'взять', color: 'motor' },
  worksIn: ['race', 'clean', 'mission'],
  teachesAt: 'lesson-6',
  sim(ctx) {
    if (ctx.inSequence) ctx.maneuver(['P'])
    else ctx.intent('take')
  },
  real: { needs: ['claw'], code: 'await robot.grab();' },
  example: {
    map: ['S*.*F'],
    brain: [[{ id: 'star', arg: 'under' }, [{ id: 'take' }, { id: 'forward' }]], ['always', 'forward']],
    expect: { finished: true, stars: 2 },
    manualPick: true,
  },
}
