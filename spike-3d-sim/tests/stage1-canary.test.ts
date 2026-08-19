import { describe, expect, it } from 'vitest';
import { compileFixture } from '../src/compiler/compile';
import type { FixtureProgram } from '../src/compiler/ir';
import exampleJson from '../src/fixtures/example-programs.json';

const exampleProgram = exampleJson as FixtureProgram;
import { WHEEL_CIRCUMFERENCE_CM } from '../src/sim/constants';
import { runHeadless } from '../src/sim/loop';
import {
  amountToMotorDegrees,
  createPose,
  integrateTick,
  percentToDegPerSec,
  steeringToWheelPercents,
} from '../src/sim/robot';
import { SimVm } from '../src/sim/vm';

describe('unit conversions', () => {
  it('converts rotations, cm, inches to motor degrees', () => {
    expect(amountToMotorDegrees(1, 'rotations')).toBe(360);
    expect(amountToMotorDegrees(180, 'degrees')).toBe(180);
    expect(amountToMotorDegrees(WHEEL_CIRCUMFERENCE_CM, 'cm')).toBeCloseTo(360, 10);
    expect(amountToMotorDegrees(WHEEL_CIRCUMFERENCE_CM / 2.54, 'inches')).toBeCloseTo(
      360,
      8,
    );
  });
});

describe('steering math', () => {
  it('matches SPIKE outer/inner convention', () => {
    expect(steeringToWheelPercents(0, 50)).toEqual({ left: 50, right: 50 });
    expect(steeringToWheelPercents(50, 50)).toEqual({ left: 50, right: 0 });
    expect(steeringToWheelPercents(100, 50)).toEqual({ left: 50, right: -50 });
    expect(steeringToWheelPercents(-100, 50)).toEqual({ left: -50, right: 50 });
  });
});

describe('kinematics', () => {
  it('drives 1 rotation straight → ≈17.593 cm', () => {
    const vm = new SimVm();
    vm.load(
      compileFixture({
        id: 'one-rot',
        blocks: [
          { type: 'set_motors', pair: 'A+B' },
          { type: 'set_speed', percent: 50 },
          { type: 'move', direction: 'forward', amount: 1, unit: 'rotations' },
        ],
      }),
    );
    runHeadless(vm);
    const pose = vm.getState().pose;
    expect(pose.x).toBeCloseTo(WHEEL_CIRCUMFERENCE_CM, 1); // within 0.1 cm-ish via toBeCloseTo digits
    expect(Math.abs(pose.x - WHEEL_CIRCUMFERENCE_CM)).toBeLessThan(0.1);
    expect(Math.abs(pose.y)).toBeLessThan(0.1);
    expect(Math.abs(pose.headingDeg)).toBeLessThan(0.5);
  });

  it('integrates differential drive one tick', () => {
    const pose = createPose();
    const cmd = {
      leftDegPerSec: percentToDegPerSec(50),
      rightDegPerSec: percentToDegPerSec(50),
    };
    const next = integrateTick(pose, cmd, 1 / 120);
    expect(next.pose.x).toBeGreaterThan(0);
    expect(next.pose.y).toBeCloseTo(0, 10);
  });
});

describe('Stage 1 gate — canary program', () => {
  it('ends ~35.19 cm forward then ~180° in-place spin', () => {
    const vm = new SimVm();
    const ir = compileFixture(exampleProgram);
    expect(ir.instructions).toHaveLength(4);
    vm.load(ir);
    runHeadless(vm);

    const pose = vm.getState().pose;
    const expectedX = 2 * WHEEL_CIRCUMFERENCE_CM; // ≈ 35.186
    expect(Math.abs(pose.x - expectedX)).toBeLessThan(0.1);
    expect(Math.abs(pose.y)).toBeLessThan(0.1);

    // Normalize heading to [-180, 180]
    let h = ((pose.headingDeg + 180) % 360) - 180;
    if (h <= -180) h += 360;
    // Spin in place for 1 outer rotation → ±180°
    const distTo180 = Math.min(Math.abs(h - 180), Math.abs(h + 180), Math.abs(h - -180));
    expect(distTo180).toBeLessThan(0.5);
  });
});
