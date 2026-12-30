import type { ControlBlock } from '../core/types.ts'
import { EVERY_GAME } from '../core/types.ts'

/**
 * Управление внутри скрипта. Исполняет его симулятор (`simulate.ts`,
 * `nextStep`), а здесь — только то, что нужно палитре, проверке и разбору:
 * подпись, где работает, пример. Четыре блока, как в Scratch: «если»,
 * «если — иначе», «повторить N раз», «пока не».
 */

/** Объезд столбика через соседнюю дорожку: налево, шаг, направо — и дальше едет «всегда — вперёд». */
const DETOUR_LEFT = [{ id: 'turn', arg: 'left' }, { id: 'forward' }, { id: 'turn', arg: 'right' }] as const
const DETOUR_RIGHT = [{ id: 'turn', arg: 'right' }, { id: 'forward' }, { id: 'turn', arg: 'left' }] as const

export const ifBlock: ControlBlock = {
  id: 'if',
  kind: 'control',
  ui: { icon: 'if', text: 'если', speech: 'если', color: 'control' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-8',
  real: { needs: [], code: 'if (…) { … }' },
  example: {
    // Столбик впереди: уйти на верхнюю дорожку, если слева свободно.
    map: ['......F', 'S..#...', '#######'],
    brain: [
      [{ id: 'wall', arg: 'ahead' }, [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR_LEFT] }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, bumps: 0, ticksMax: 40 },
  },
}

export const ifElse: ControlBlock = {
  id: 'if-else',
  kind: 'control',
  ui: { icon: 'if-else', text: 'если — иначе', speech: 'если, иначе', color: 'control' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-8',
  real: { needs: [], code: 'if (…) { … } else { … }' },
  example: {
    // Слева стена, справа свободно: тот же скрипт, а объезжает справа.
    map: ['#######', 'S..#..F', '......F'],
    brain: [
      [{ id: 'wall', arg: 'ahead' }, [{ if: { id: 'free', arg: 'left' }, then: [...DETOUR_LEFT], else: [...DETOUR_RIGHT] }]],
      ['always', 'forward'],
    ],
    expect: { finished: true, bumps: 0, ticksMax: 40 },
  },
}

export const repeat: ControlBlock = {
  id: 'repeat',
  kind: 'control',
  ui: { icon: 'repeat', text: 'повторить', speech: 'повторить', color: 'control' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-9',
  real: { needs: [], code: 'for (let i = 0; i < n; i++) { … }' },
  example: {
    map: ['S...#', '....#', '...F#'],
    brain: [[{ id: 'always' }, [{ repeat: 3, do: [{ id: 'forward' }] }, { id: 'turn', arg: 'right' }, { repeat: 2, do: [{ id: 'forward' }] }, { id: 'stop' }]]],
    expect: { finished: true, bumps: 0 },
  },
}

export const until: ControlBlock = {
  id: 'until',
  kind: 'control',
  ui: { icon: 'until', text: 'пока не', speech: 'пока не', color: 'control' },
  worksIn: EVERY_GAME,
  teachesAt: 'lesson-9',
  real: { needs: [], code: 'while (!…) { … }' },
  example: {
    map: ['S....#', '.....#', '....F#'],
    brain: [[{ id: 'always' }, [
      { until: { id: 'wall', arg: 'ahead' }, do: [{ id: 'forward' }] },
      { id: 'turn', arg: 'right' },
      { until: { id: 'wall', arg: 'ahead' }, do: [{ id: 'forward' }] },
    ]]],
    expect: { finished: true, bumps: 0 },
  },
}
