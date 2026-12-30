import type { CondBlock } from '../core/types.ts'
import { EVERY_GAME } from '../core/types.ts'

/**
 * «Всегда». Обычно последняя строка мозга: всё, что ниже неё, не сработает
 * никогда — разбор после заезда так и скажет.
 */
export const always: CondBlock = {
  id: 'always',
  kind: 'cond',
  ui: { icon: 'always', text: 'всегда', speech: 'всегда', color: 'always' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-1',
  sim: () => true,
  real: { needs: [], code: 'true' },
  example: {
    map: ['S..F'],
    brain: [['always', 'forward']],
    expect: { finished: true, dist: 3 },
  },
}
