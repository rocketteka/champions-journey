import type { CondBlock } from '../core/types.ts'
import { EVERY_GAME } from '../core/types.ts'

/**
 * «При старте». Шапка, которая срабатывает один раз — в первый тик заезда,
 * раньше всех остальных правил, где бы она ни лежала на холсте. Под ней
 * ребёнок пишет линейный алгоритм: «вперёд, вперёд, повернуть направо,
 * повторить три раза: вперёд». Скрипт идёт до конца, потом слово получают
 * обычные правила; если их нет — робот встал, заезд окончен.
 *
 * Внутри «если» и «пока не» этой проверке делать нечего: там она всегда
 * ложь после первого тика. Проверка мозга такой скрипт не пропускает.
 */
export const start: CondBlock = {
  id: 'start',
  kind: 'cond',
  ui: { icon: 'start', text: 'при старте', speech: 'при старте', color: 'always' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-1',
  sim: (ctx) => !ctx.robot.started,
  real: { needs: [], code: 'onStart(() => { … })' },
  example: {
    // Угол без датчиков: два шага, поворот, два шага — и финиш.
    map: ['S..#', '#..#', '#.F#'],
    brain: [[{ id: 'start' }, [{ id: 'forward' }, { id: 'forward' }, { id: 'turn', arg: 'right' }, { repeat: 2, do: [{ id: 'forward' }] }]]],
    expect: { finished: true, bumps: 0, ticksMax: 20 },
  },
}
