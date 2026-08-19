import {
  ACCEL_TIME_S,
  MAX_MOTOR_DEG_PER_SEC,
  SIM_DT,
  TRACK_WIDTH_CM,
  WHEEL_CIRCUMFERENCE_CM,
} from './constants';
import type { DriveUnit, MoveDirection } from '../compiler/ir';

export type RobotPose = {
  x: number;
  y: number;
  headingDeg: number;
  leftWheelDeg: number;
  rightWheelDeg: number;
};

export type MotorCommand = {
  leftDegPerSec: number;
  rightDegPerSec: number;
};

export function createPose(): RobotPose {
  return {
    x: 0,
    y: 0,
    headingDeg: 0,
    leftWheelDeg: 0,
    rightWheelDeg: 0,
  };
}

export function clonePose(p: RobotPose): RobotPose {
  return { ...p };
}

/** Unit → motor degrees (SPEC §5). */
export function amountToMotorDegrees(amount: number, unit: DriveUnit): number {
  switch (unit) {
    case 'rotations':
      return amount * 360;
    case 'degrees':
      return amount;
    case 'cm':
      return (amount / WHEEL_CIRCUMFERENCE_CM) * 360;
    case 'inches':
      return ((amount * 2.54) / WHEEL_CIRCUMFERENCE_CM) * 360;
    case 'seconds':
      throw new Error('seconds are time-based, not degree-based');
    default: {
      const _e: never = unit;
      throw new Error(`Unknown unit: ${_e}`);
    }
  }
}

/**
 * Steering → per-wheel speed % (EV3/SPIKE convention, SPEC §5).
 * Rotation target is counted on the outer (larger |speed|) motor.
 */
export function steeringToWheelPercents(
  steering: number,
  drivePercent: number,
): { left: number; right: number } {
  const s = clamp(steering, -100, 100);
  const p = clamp(drivePercent, 0, 100);
  const outer = p;
  const inner = p * (1 - Math.abs(s) / 50);
  if (s > 0) {
    // вправо: left = outer, right = inner
    return { left: outer, right: inner };
  }
  if (s < 0) {
    // влево: left = inner, right = outer
    return { left: inner, right: outer };
  }
  return { left: p, right: p };
}

export function directionToSteering(direction: MoveDirection): {
  steering: number;
  reverse: boolean;
} {
  switch (direction) {
    case 'forward':
      return { steering: 0, reverse: false };
    case 'backward':
      return { steering: 0, reverse: true };
    case 'right':
      return { steering: 100, reverse: false };
    case 'left':
      return { steering: -100, reverse: false };
    default: {
      const _e: never = direction;
      throw new Error(`Unknown direction: ${_e}`);
    }
  }
}

export function percentToDegPerSec(percent: number): number {
  return (clamp(percent, -100, 100) / 100) * MAX_MOTOR_DEG_PER_SEC;
}

/**
 * Differential-drive integration for one fixed timestep (SPEC §5).
 * Returns updated pose and wheel deltas in degrees this tick.
 */
export function integrateTick(
  pose: RobotPose,
  cmd: MotorCommand,
  dt: number = SIM_DT,
): { pose: RobotPose; leftDeltaDeg: number; rightDeltaDeg: number } {
  const leftDegPerSec = cmd.leftDegPerSec;
  const rightDegPerSec = cmd.rightDegPerSec;

  const vL = (leftDegPerSec / 360) * WHEEL_CIRCUMFERENCE_CM;
  const vR = (rightDegPerSec / 360) * WHEEL_CIRCUMFERENCE_CM;
  const v = (vL + vR) / 2;
  const omega = (vR - vL) / TRACK_WIDTH_CM; // rad/s

  const headingRad = (pose.headingDeg * Math.PI) / 180;
  const newHeadingRad = headingRad + omega * dt;
  const newHeadingDeg = (newHeadingRad * 180) / Math.PI;

  const x = pose.x + v * Math.cos(headingRad) * dt;
  const y = pose.y + v * Math.sin(headingRad) * dt;

  const leftDeltaDeg = leftDegPerSec * dt;
  const rightDeltaDeg = rightDegPerSec * dt;

  return {
    pose: {
      x,
      y,
      headingDeg: newHeadingDeg,
      leftWheelDeg: pose.leftWheelDeg + leftDeltaDeg,
      rightWheelDeg: pose.rightWheelDeg + rightDeltaDeg,
    },
    leftDeltaDeg,
    rightDeltaDeg,
  };
}

/**
 * Ramp current motor speeds toward a target command.
 * Distance/angle targets are still enforced by the VM (clamp at end).
 */
export function rampCommand(
  current: MotorCommand,
  target: MotorCommand,
  dt: number = SIM_DT,
): MotorCommand {
  const maxDelta = (MAX_MOTOR_DEG_PER_SEC / ACCEL_TIME_S) * dt;
  return {
    leftDegPerSec: approach(current.leftDegPerSec, target.leftDegPerSec, maxDelta),
    rightDegPerSec: approach(current.rightDegPerSec, target.rightDegPerSec, maxDelta),
  };
}

export function zeroCommand(): MotorCommand {
  return { leftDegPerSec: 0, rightDegPerSec: 0 };
}

function approach(current: number, target: number, maxDelta: number): number {
  const d = target - current;
  if (Math.abs(d) <= maxDelta) return target;
  return current + Math.sign(d) * maxDelta;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Snap pose to exact values after a move (SPEC: hit target exactly). */
export function applyExactMoveCorrection(
  start: RobotPose,
  _end: RobotPose,
  targetOuterDeg: number,
  leftSign: number,
  rightSign: number,
  leftAbsRatio: number,
  rightAbsRatio: number,
): RobotPose {
  void _end;
  // Reconstruct exact differential-drive displacement from outer motor target.
  // Outer ratio is 1; inner is |inner|/|outer|.
  const outerIsLeft = Math.abs(leftAbsRatio) >= Math.abs(rightAbsRatio);
  const leftTargetDeg = (outerIsLeft ? targetOuterDeg : targetOuterDeg * leftAbsRatio) * leftSign;
  const rightTargetDeg =
    (outerIsLeft ? targetOuterDeg * rightAbsRatio : targetOuterDeg) * rightSign;

  // Integrate analytically for constant wheel speeds over the same duration.
  // Prefer geometric clamp for straight and spin cases (Stage 1 canary).
  const leftCm = (leftTargetDeg / 360) * WHEEL_CIRCUMFERENCE_CM;
  const rightCm = (rightTargetDeg / 360) * WHEEL_CIRCUMFERENCE_CM;

  if (almostEqual(leftCm, rightCm)) {
    // Straight line
    const dist = leftCm;
    const h = (start.headingDeg * Math.PI) / 180;
    return {
      x: start.x + dist * Math.cos(h),
      y: start.y + dist * Math.sin(h),
      headingDeg: start.headingDeg,
      leftWheelDeg: start.leftWheelDeg + leftTargetDeg,
      rightWheelDeg: start.rightWheelDeg + rightTargetDeg,
    };
  }

  if (almostEqual(leftCm, -rightCm)) {
    // Spin in place about center
    const angleRad = (rightCm - leftCm) / TRACK_WIDTH_CM;
    return {
      x: start.x,
      y: start.y,
      headingDeg: start.headingDeg + (angleRad * 180) / Math.PI,
      leftWheelDeg: start.leftWheelDeg + leftTargetDeg,
      rightWheelDeg: start.rightWheelDeg + rightTargetDeg,
    };
  }

  // General arc: ICC method
  const omegaArc = (rightCm - leftCm) / TRACK_WIDTH_CM;
  const vArc = (leftCm + rightCm) / 2;
  const radius = almostEqual(omegaArc, 0) ? 0 : vArc / omegaArc;
  const h0 = (start.headingDeg * Math.PI) / 180;
  const h1 = h0 + omegaArc;
  const iccX = start.x - radius * Math.sin(h0);
  const iccY = start.y + radius * Math.cos(h0);
  return {
    x: iccX + radius * Math.sin(h1),
    y: iccY - radius * Math.cos(h1),
    headingDeg: (h1 * 180) / Math.PI,
    leftWheelDeg: start.leftWheelDeg + leftTargetDeg,
    rightWheelDeg: start.rightWheelDeg + rightTargetDeg,
  };
}

function almostEqual(a: number, b: number, eps = 1e-9): boolean {
  return Math.abs(a - b) < eps;
}
