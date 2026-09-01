/** Spike Prime movement challenges for practice. */

import { ARENA_CM, GRID_CM, sq } from './units';

export type ChallengeId = 'drive_forward' | 'turn_and_go' | 'square_path';

export type ChallengeDef = {
  id: ChallengeId;
  title: { ru: string; en: string; kk: string };
  hint: { ru: string; en: string; kk: string };
  start: { x: number; y: number; heading: number };
  goal: { x: number; y: number; r: number };
  walls?: Array<{ x: number; y: number; w: number; h: number }>;
  /** Pickup stars on the intended path, every other square. */
  stars: Array<{ x: number; y: number }>;
  arena: number;
  timeLimitMs: number;
};

const GOAL_R = 0.7 * GRID_CM;

export const CHALLENGES: ChallengeDef[] = [
  {
    id: 'drive_forward',
    title: {
      ru: 'Движение вперёд',
      en: 'Drive forward',
      kk: 'Алға қозғалу',
    },
    hint: {
      ru: 'Один квадратик поля — один оборот колеса. Посчитай квадратики до зелёной зоны.',
      en: 'One floor square is one wheel rotation. Count the squares to the green zone.',
      kk: 'Бір шаршы — бір дөңгелек айналымы. Жасыл аймаққа дейін шаршыларды сана.',
    },
    // Centres of squares: six squares east from −3.5 to +2.5.
    start: { x: sq(-3.5), y: sq(0.5), heading: 0 },
    goal: { x: sq(2.5), y: sq(0.5), r: GOAL_R },
    // Every other cell on the 6-square run: 1st, 3rd, 5th.
    stars: [
      { x: sq(-2.5), y: sq(0.5) },
      { x: sq(-0.5), y: sq(0.5) },
      { x: sq(1.5), y: sq(0.5) },
    ],
    arena: ARENA_CM,
    timeLimitMs: 30000,
  },
  {
    id: 'turn_and_go',
    title: {
      ru: 'Вокруг прямоугольника',
      en: 'Around the rectangle',
      kk: 'Тіктөртбұрышты айналу',
    },
    hint: {
      ru: 'Зелёная зона там же, где старт. Один квадратик = один оборот. Объедь ящик кругом и вернись.',
      en: 'The green zone is the start. One square = one rotation. Drive all the way around the box and come back.',
      kk: 'Жасыл аймақ стартпен бір жерде. Бір шаршы = бір айналым. Жәшікті айналып, қайтып кел.',
    },
    // South of a 3×2 box, already facing west. Loop: 3 west, 5 north, 6 east, 5 south, 3 west.
    start: { x: sq(0.5), y: sq(-2.5), heading: 180 },
    goal: { x: sq(0.5), y: sq(-2.5), r: GRID_CM },
    walls: [{ x: sq(-1), y: sq(-1), w: sq(3), h: sq(2) }],
    // Every other cell around the box (south, west, north).
    stars: [
      { x: sq(-1.5), y: sq(-2.5) },
      { x: sq(-2.5), y: sq(0.5) },
      { x: sq(0.5), y: sq(2.5) },
    ],
    arena: ARENA_CM,
    timeLimitMs: 60000,
  },
  {
    id: 'square_path',
    title: {
      ru: 'Квадратный маршрут',
      en: 'Square path',
      kk: 'Шаршы маршрут',
    },
    hint: {
      ru: 'Один квадратик = один оборот. Четыре стороны по 3 квадратика, после каждой — поворот. Циклов нет.',
      en: 'One square = one rotation. Four sides of 3 squares, turn after each. No loops.',
      kk: 'Бір шаршы = бір айналым. Әр қабырға 3 шаршы, әр жолы бұрылыс. Цикл жоқ.',
    },
    start: { x: sq(-1.5), y: sq(-1.5), heading: 0 },
    goal: { x: sq(-1.5), y: sq(-1.5), r: 1.2 * GRID_CM },
    stars: [
      { x: sq(-0.5), y: sq(-1.5) },
      { x: sq(1.5), y: sq(-0.5) },
      { x: sq(0.5), y: sq(1.5) },
    ],
    arena: ARENA_CM,
    timeLimitMs: 60000,
  },
];

export function challengeById(id: string | null | undefined): ChallengeDef {
  return CHALLENGES.find((c) => c.id === id) || CHALLENGES[0];
}

export function localized(
  map: { ru: string; en: string; kk: string },
  lang: string,
): string {
  if (lang === 'kk') return map.kk;
  if (lang === 'en') return map.en;
  return map.ru;
}
