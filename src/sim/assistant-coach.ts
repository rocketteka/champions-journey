/**
 * Hand-holding lessons and ready-made programs for a child who has never
 * seen a block. The chat still talks to the model; these tables are what we
 * show before the first question and what «Поставить блоки» drops onto the canvas
 * without spending the daily six.
 */

import type { ChallengeId } from './challenges';
import type { Step } from './assistant-blocks';

export type CoachLevel = 'zero' | 'hint' | 'solo';

export const COACH_LEVELS: Array<{ id: CoachLevel; label: string }> = [
  { id: 'zero', label: 'с нуля' },
  { id: 'hint', label: 'подскажи' },
  { id: 'solo', label: 'сам' },
];

export interface LessonBeat {
  say: string;
  highlight: string | null;
}

const motors: Step = { block: 'spike_set_motors', fields: { LEFT: 'A', RIGHT: 'B' } };
const speed: Step = { block: 'spike_speed', fields: { PCT: 50 } };
const fwd = (amount: number, unit: 'rot' | 'cm'): Step => ({
  block: 'spike_move',
  fields: { DIR: 'fwd', AMOUNT: amount, UNIT: unit },
});
const steer = (value: number, amount: number): Step => ({
  block: 'spike_move_steer',
  fields: { STEER: value, AMOUNT: amount, UNIT: 'rot' },
});

/**
 * Programs that reach the green zone. Distances are in wheel rotations because
 * one floor square is one rotation. A 90° spin is half a rotation at full steering.
 */
export function challengeProgram(id: ChallengeId): Step[] {
  if (id === 'turn_and_go') {
    return [
      motors,
      speed,
      fwd(3, 'rot'),
      steer(100, 0.5),
      fwd(5, 'rot'),
      steer(100, 0.5),
      fwd(6, 'rot'),
      steer(100, 0.5),
      fwd(5, 'rot'),
      steer(100, 0.5),
      fwd(3, 'rot'),
    ];
  }
  if (id === 'square_path') {
    const side = [fwd(3, 'rot'), steer(-100, 0.5)];
    return [motors, speed, ...side, ...side, ...side, ...side];
  }
  return [motors, speed, fwd(6, 'rot')];
}

const ZERO: Record<ChallengeId, LessonBeat[]> = {
  drive_forward: [
    {
      say: 'Сейчас за ручку. Слева цветные кружки — это ящики с блоками. Нажми фиолетовый «Движение»: я подсветил «установить моторы». Перетащи его под жёлтый блок.',
      highlight: 'spike_set_motors',
    },
    {
      say: 'Моторы стоят. Теперь тот же ящик: подсветил «переместить вперёд». Повесь его под моторы и поставь 6 оборотов — посчитай квадратики до зелёной зоны: один квадратик = один оборот.',
      highlight: 'spike_move',
    },
    {
      say: 'Жёлтая кнопка Play справа внизу запускает программу. Нажми её. Если запутался — «Поставить блоки», и я соберу за тебя.',
      highlight: null,
    },
  ],
  turn_and_go: [
    {
      say: 'Впереди ящик — прямо ехать нельзя, надо объехать. Сначала моторы: фиолетовый кружок «Движение», подсветил «установить моторы» — под жёлтый.',
      highlight: 'spike_set_motors',
    },
    {
      say: 'Посчитай квадратики вокруг ящика: один квадратик = один оборот колеса. Робот уже смотрит вдоль ящика — подсветил «переместить вперёд», поставь 3 оборота.',
      highlight: 'spike_move',
    },
    {
      say: 'Объедь ящик кругом и вернись на старт. Посчитай квадратики: 3, потом 5, потом 6, потом 5, потом 3. Или нажми «Поставить блоки».',
      highlight: 'spike_move',
    },
  ],
  square_path: [
    {
      say: 'Квадрат — это четыре раза одно и то же: кусок вперёд и поворот. Начни с моторов: фиолетовый кружок, подсветил блок — под жёлтый.',
      highlight: 'spike_set_motors',
    },
    {
      say: 'Дальше пара: «переместить вперёд» на 3 оборота (три квадратика) и руль влево на пол-оборота. Эту пару повтори четыре раза. Циклов пока нет — копируй руками.',
      highlight: 'spike_move',
    },
    {
      say: 'Когда четыре стороны собраны — Play. Если долго — «Поставить блоки», я выложу весь квадрат.',
      highlight: null,
    },
  ],
};

const HINT: Record<ChallengeId, LessonBeat[]> = {
  drive_forward: [
    {
      say: 'Посчитай квадратики до зелёной зоны и поставь столько оборотов. Я подсветил моторы.',
      highlight: 'spike_set_motors',
    },
  ],
  turn_and_go: [
    {
      say: 'Робот уже смотрит вдоль ящика. Объедь кругом и вернись на зелёную зону: 3, 5, 6, 5, 3 оборота, поворот после каждой стороны. Подсветил «вперёд».',
      highlight: 'spike_move',
    },
  ],
  square_path: [
    {
      say: 'Четыре стороны по три квадратика: вперёд и поворот, без цикла. Подсветил «вперёд».',
      highlight: 'spike_move',
    },
  ],
};

export function lessonBeats(id: ChallengeId, level: CoachLevel): LessonBeat[] {
  if (level === 'solo') return [];
  if (level === 'hint') return HINT[id];
  return ZERO[id];
}

export function levelPrompt(level: CoachLevel): string {
  if (level === 'solo') {
    return 'Уровень: сам. Отвечай коротко и только если спросили. Не веди за руку.';
  }
  if (level === 'hint') {
    return 'Уровень: подскажи. Один короткий намёк и подсветка одного блока. Не собирай программу, пока не попросят поставить блоки.';
  }
  return [
    'Уровень: с нуля. Ребёнок никогда не программировал.',
    'Веди за руку: назови цветной кружок слева, какой блок перетащить под жёлтый, куда нажать Play.',
    'Один шаг за раз. Говори «перетащи», «под жёлтый», «нажми Play».',
    'Не спрашивай загадками — сначала скажи, что делать, потом можно спросить «сделал?».',
  ].join(' ');
}
