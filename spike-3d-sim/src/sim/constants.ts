/** SPIKE Prime driving-base kinematics constants (SPEC §5). */

export const WHEEL_DIAMETER_CM = 5.6;
export const WHEEL_CIRCUMFERENCE_CM = Math.PI * WHEEL_DIAMETER_CM; // ≈ 17.593
export const TRACK_WIDTH_CM = 11.2;
export const MAX_MOTOR_DEG_PER_SEC = 1050; // ~175 rpm at 100%
export const SIM_DT = 1 / 120; // fixed timestep, seconds

/** Time to ramp from 0 → commanded speed (visual realism). */
export const ACCEL_TIME_S = 0.15;
