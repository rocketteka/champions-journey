/** Spike Prime movement challenges for practice. */

export type ChallengeId = 'drive_forward' | 'turn_and_go' | 'square_path';

export type ChallengeDef = {
  id: ChallengeId;
  title: { ru: string; en: string; kk: string };
  hint: { ru: string; en: string; kk: string };
  start: { x: number; y: number; heading: number };
  goal: { x: number; y: number; r: number };
  walls?: Array<{ x: number; y: number; w: number; h: number }>;
  arena: number;
  timeLimitMs: number;
};

export const CHALLENGES: ChallengeDef[] = [
  {
    id: 'drive_forward',
    title: {
      ru: 'Движение вперёд',
      en: 'Drive forward',
      kk: 'Алға қозғалу',
    },
    hint: {
      ru: 'Установи моторы, затем «переместить ↑ на … обороты» до зелёной зоны.',
      en: 'Set motors, then move forward by rotations to the green zone.',
      kk: 'Моторларды орнатып, ↑ бойынша айналыммен жасыл аймаққа жет.',
    },
    start: { x: -60, y: 0, heading: 0 },
    goal: { x: 70, y: 0, r: 22 },
    arena: 120,
    timeLimitMs: 30000,
  },
  {
    id: 'turn_and_go',
    title: {
      ru: 'Поворот и путь',
      en: 'Turn and go',
      kk: 'Бұрылу және жол',
    },
    hint: {
      ru: 'Сначала поверни (влево/вправо в блоке переместить), потом едь вперёд.',
      en: 'Steer left/right in the move block, then go forward.',
      kk: 'Алдымен бұрыл, содан кейін алға жүр.',
    },
    start: { x: 0, y: -70, heading: 90 },
    goal: { x: -70, y: 0, r: 22 },
    walls: [{ x: -20, y: -40, w: 40, h: 16 }],
    arena: 120,
    timeLimitMs: 40000,
  },
  {
    id: 'square_path',
    title: {
      ru: 'Квадратный маршрут',
      en: 'Square path',
      kk: 'Шаршы маршрут',
    },
    hint: {
      ru: 'Чередуй вперёд и поворот (без циклов — повтори блоки вручную).',
      en: 'Alternate forward and turn (no loops — repeat blocks by hand).',
      kk: 'Алға және бұрылысты кезектестір (циклсіз).',
    },
    start: { x: -40, y: -40, heading: 0 },
    goal: { x: -40, y: -40, r: 28 },
    arena: 120,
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
