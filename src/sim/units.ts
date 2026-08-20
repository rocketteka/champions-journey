/** SPIKE large wheel circumference, cm. One rotation of the wheel. */
export const CM_PER_ROT = 17.6;

/** Floor grid: one square is one wheel rotation, so a child can count. */
export const GRID_CM = CM_PER_ROT;

/** Squares from the origin to each arena edge. */
export const GRID_SQUARES = 7;

export const ARENA_CM = GRID_SQUARES * GRID_CM;

/** Convert a count of floor squares into world centimetres. */
export function sq(n: number): number {
  return n * GRID_CM;
}
