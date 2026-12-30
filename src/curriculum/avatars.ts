/**
 * Чемпион — герой ребёнка на карте пути.
 *
 * Смысл всей затеи: путь — это подъём, и герой меняется вместе с тем, кто им
 * играет. Ребёнок не читает подпись «пройдено 5 из 12», он видит, что его
 * чемпион надел очки, потом плащ, а на вершине корону. Это же и есть причина
 * открыть следующий урок.
 *
 * Пять ступеней на двенадцать уроков: реже — незаметно, чаще — обесценивается.
 *
 * Герои нарисованы пластилином, как и всё остальное в интерфейсе:
 * `public/art/hero-<id>-<ступень>.png`, рисует `scripts/gen-heroes.mjs` —
 * первую ступень с нуля, остальные по ней как по образцу, чтобы ребёнок
 * узнавал своего героя. Картинка одна на обе темы: персонаж — не хром.
 *
 * Снаружи от аватара нужен только `avatarSvg(id, stage)`; имя осталось
 * прежним, чтобы не трогать два десятка мест. Векторный герой
 * (`avatarVector`) живёт рядом как запасной: он рисуется кодом и годится там,
 * где картинок нет, например в нативном приложении.
 */

import data from '../../shared/champions.json'

export type ChampionKind = 'robot' | 'cat' | 'fox' | 'bear' | 'dino'

export interface Champion {
  readonly id: string
  readonly name: string
  readonly kind: ChampionKind
  /** Основной цвет героя и его тёмный оттенок для деталей. */
  readonly color: string
  readonly dark: string
  /** Цвет комбинезона. */
  readonly suit: string
}

/**
 * Сами герои лежат в `shared/champions.json`: тот же файл читает нативное
 * приложение. Рисуют его платформы по-своему — здесь SVG, на iOS фигуры
 * SwiftUI, — но кто есть кто и какого он цвета, решается в одном месте.
 */
const LIST = data.champions as readonly Champion[]

const FIRST: Champion = LIST[0]!

export const CHAMPIONS: readonly Champion[] = LIST

export const DEFAULT_CHAMPION = FIRST.id

export function champion(id: string): Champion {
  return CHAMPIONS.find((c) => c.id === id) ?? FIRST
}

/** Ступень роста: 1…5. */
export type Stage = 1 | 2 | 3 | 4 | 5

export const STAGE_NAMES: Record<Stage, string> = {
  1: 'Новичок',
  2: 'Ученик',
  3: 'Мастер',
  4: 'Герой',
  5: 'Чемпион',
}

/**
 * Сколько уроков нужно на каждую ступень. Первая ступень — стартовая, вторая
 * даётся быстро (после второго урока), дальше шаг ровный, корона — на вершине.
 */
const THRESHOLDS: readonly number[] = [0, 2, 5, 8, 12]

export function stageFor(done: number): Stage {
  let stage: Stage = 1
  for (const [i, need] of THRESHOLDS.entries()) if (done >= need) stage = (i + 1) as Stage
  return stage
}

/** Сколько уроков осталось до следующей ступени. 0 — уже на вершине. */
export function toNextStage(done: number): number {
  const next = THRESHOLDS.find((need) => need > done)
  return next === undefined ? 0 : next - done
}

// ─── рисование ───────────────────────────────────────────────────────────────

/** Уши, рожки и антенны — то, чем герои отличаются друг от друга. */
function ears(kind: ChampionKind, c: Champion): string {
  switch (kind) {
    case 'cat':
      return `<path d="M30 24 L26 6 L44 16 Z" fill="${c.color}" /><path d="M70 24 L74 6 L56 16 Z" fill="${c.color}" />`
    case 'fox':
      return `<path d="M28 26 L20 4 L46 15 Z" fill="${c.color}" /><path d="M72 26 L80 4 L54 15 Z" fill="${c.color}" />
              <path d="M29 22 L25 11 L38 16 Z" fill="${c.dark}" opacity="0.5" />`
    case 'bear':
      return `<circle cx="28" cy="19" r="11" fill="${c.color}" /><circle cx="72" cy="19" r="11" fill="${c.color}" />`
    case 'dino':
      return `<path d="M38 14 l6 -10 6 10 z" fill="${c.dark}" /><path d="M52 12 l6 -11 6 11 z" fill="${c.dark}" />`
    case 'robot':
    default:
      return `<rect x="47" y="4" width="6" height="12" rx="3" fill="${c.dark}" /><circle cx="50" cy="4" r="5" fill="${c.dark}" />
              <rect x="16" y="38" width="8" height="16" rx="4" fill="${c.dark}" /><rect x="76" y="38" width="8" height="16" rx="4" fill="${c.dark}" />`
  }
}

/**
 * Снаряжение по ступеням. Каждая ступень добавляет предмет и ничего не
 * убирает: ребёнок должен узнавать своего героя, а не получать нового.
 */
function gear(stage: Stage, c: Champion): string {
  let out = ''
  if (stage >= 2) {
    // Очки: первое, что получает ученик, и первое, что заметно издалека.
    out += `<rect x="30" y="33" width="40" height="14" rx="7" fill="${c.dark}" opacity="0.92" />
            <circle cx="41" cy="40" r="5" fill="#e0f2fe" /><circle cx="59" cy="40" r="5" fill="#e0f2fe" />`
  }
  if (stage >= 3) {
    out += `<path d="M30 66 q20 10 40 0 v7 q-20 10 -40 0 z" fill="var(--accent)" />` // шарф
  }
  if (stage >= 4) {
    // Плащ виден из-за спины: его дорисовывает вызывающий код перед корпусом.
    out += `<path d="M50 74 l9 5 -9 6 -9 -6 z" fill="#fde68a" stroke="${c.dark}" stroke-width="1.5" />` // значок
  }
  if (stage >= 5) {
    out += `<path d="M32 14 l7 9 11 -13 11 13 7 -9 -4 15 h-28 z" fill="#fbbf24" stroke="#b45309" stroke-width="2" stroke-linejoin="round" />`
  }
  return out
}

/** Герой целиком: пластилиновая картинка нужной ступени. */
export function avatarSvg(championId: string, stage: Stage, className = ''): string {
  const c = champion(championId)
  return `<img class="avatar ${className}" src="/art/hero-${c.id}-${stage}.png" alt="" draggable="false" />`
}

/**
 * Векторный герой — запасной. Всё внутри рисуется в 100x100, поэтому
 * вызывающему коду достаточно указать размер один раз.
 */
export function avatarVector(championId: string, stage: Stage, className = ''): string {
  const c = champion(championId)
  const cape = stage >= 4
    ? `<path d="M26 62 q24 -8 48 0 l6 38 q-30 8 -60 0 z" fill="#ef4444" opacity="0.95" />`
    : ''
  const aura = stage >= 5
    ? `<circle cx="50" cy="52" r="49" fill="none" stroke="#fbbf24" stroke-width="3" opacity="0.55" />`
    : ''
  return `
  <svg class="avatar ${className}" viewBox="0 0 100 104" aria-hidden="true">
    ${aura}
    ${cape}
    ${ears(c.kind, c)}
    <rect x="30" y="62" width="40" height="40" rx="16" fill="${c.suit}" />
    <circle cx="50" cy="42" r="27" fill="${c.color}" />
    <circle cx="41" cy="40" r="4.4" fill="#10231a" />
    <circle cx="59" cy="40" r="4.4" fill="#10231a" />
    <path d="M42 52 q8 7 16 0" fill="none" stroke="#10231a" stroke-width="3" stroke-linecap="round" />
    ${gear(stage, c)}
  </svg>`
}
