import type { DrivePair, DriveUnit, Instruction, ProgramIR } from '../compiler/ir';
import {
  amountToMotorDegrees,
  applyExactMoveCorrection,
  clonePose,
  createPose,
  directionToSteering,
  integrateTick,
  percentToDegPerSec,
  rampCommand,
  steeringToWheelPercents,
  zeroCommand,
  type MotorCommand,
  type RobotPose,
} from './robot';
import { SIM_DT } from './constants';

export type VmStatus = 'idle' | 'running' | 'stopped' | 'done' | 'error';

export type VmState = {
  status: VmStatus;
  pose: RobotPose;
  error: string | null;
  drivePair: DrivePair | null;
  driveSpeedPercent: number;
  motorCommand: MotorCommand;
};

type TickYield = {
  command: MotorCommand;
  pose: RobotPose;
};

/**
 * Generator-based VM (SPEC §3). Each blocking instruction yields once per tick
 * until its condition is met. Stop/reset interrupts by abandoning the generator.
 */
export class SimVm {
  private program: ProgramIR | null = null;
  private gen: Generator<TickYield, void, void> | null = null;
  private status: VmStatus = 'idle';
  private pose: RobotPose = createPose();
  private error: string | null = null;
  private drivePair: DrivePair | null = null;
  private driveSpeedPercent = 50;
  private currentCmd: MotorCommand = zeroCommand();
  /** Continuous drive target when using start_drive. */
  private continuousTarget: MotorCommand | null = null;

  getState(): VmState {
    return {
      status: this.status,
      pose: clonePose(this.pose),
      error: this.error,
      drivePair: this.drivePair,
      driveSpeedPercent: this.driveSpeedPercent,
      motorCommand: { ...this.currentCmd },
    };
  }

  load(program: ProgramIR): void {
    this.stop();
    this.program = program;
    this.error = null;
    this.status = 'idle';
  }

  resetPose(): void {
    this.stop();
    this.pose = createPose();
    this.currentCmd = zeroCommand();
    this.continuousTarget = null;
    this.drivePair = null;
    this.driveSpeedPercent = 50;
    this.error = null;
    this.status = 'idle';
  }

  start(): void {
    if (!this.program) {
      this.error = 'Нет программы';
      this.status = 'error';
      return;
    }
    this.error = null;
    this.currentCmd = zeroCommand();
    this.continuousTarget = null;
    this.gen = this.runProgram(this.program);
    this.status = 'running';
  }

  stop(): void {
    this.gen = null;
    this.continuousTarget = null;
    this.currentCmd = zeroCommand();
    if (this.status === 'running') {
      this.status = 'stopped';
    }
  }

  /** Advance one fixed timestep. Returns false when finished / idle. */
  tick(dt: number = SIM_DT): boolean {
    void dt; // fixed SIM_DT is used inside generators / integrateTick
    if (this.status !== 'running' || !this.gen) {
      this.currentCmd = zeroCommand();
      return false;
    }

    const result = this.gen.next();
    if (result.done) {
      this.gen = null;
      this.currentCmd = zeroCommand();
      this.continuousTarget = null;
      this.status = 'done';
      return false;
    }

    this.currentCmd = result.value.command;
    this.pose = result.value.pose;
    return true;
  }

  private *runProgram(program: ProgramIR): Generator<TickYield, void, void> {
    for (const instr of program.instructions) {
      yield* this.exec(instr);
      if (this.status !== 'running') return;
    }
  }

  private *exec(instr: Instruction): Generator<TickYield, void, void> {
    switch (instr.op) {
      case 'set_drive_pair':
        this.drivePair = instr.pair;
        return;
      case 'set_drive_speed':
        this.driveSpeedPercent = instr.percent;
        return;
      case 'stop_drive':
        this.continuousTarget = null;
        yield* this.coastToStop();
        return;
      case 'halt':
        this.continuousTarget = null;
        this.currentCmd = zeroCommand();
        return;
      case 'wait_seconds':
        yield* this.waitSeconds(instr.seconds);
        return;
      case 'start_drive': {
        if (!this.drivePair) {
          this.error = 'Не установлены моторы для движения';
          this.status = 'error';
          return;
        }
        this.continuousTarget = this.resolveDriveCommand(
          instr.steering,
          instr.direction,
        );
        // Non-blocking: set target and return; loop will keep applying via idle drive.
        // Stage 1 uses blocking moves; keep generator pumping while continuous.
        while (this.continuousTarget && this.status === 'running') {
          this.currentCmd = rampCommand(this.currentCmd, this.continuousTarget);
          const stepped = this.stepKinematics(this.currentCmd);
          yield { command: this.currentCmd, pose: stepped };
        }
        return;
      }
      case 'move': {
        if (!this.drivePair) {
          this.error = 'Не установлены моторы для движения';
          this.status = 'error';
          return;
        }
        yield* this.moveBlocking(instr);
        return;
      }
      default: {
        const _e: never = instr;
        throw new Error(`Unknown instruction: ${JSON.stringify(_e)}`);
      }
    }
  }

  private resolveDriveCommand(
    steering: number | undefined,
    direction: import('../compiler/ir').MoveDirection | undefined,
  ): MotorCommand {
    let s = 0;
    let reverse = false;
    if (steering !== undefined) {
      s = steering;
    } else if (direction) {
      const d = directionToSteering(direction);
      s = d.steering;
      reverse = d.reverse;
    }
    const wheels = steeringToWheelPercents(s, this.driveSpeedPercent);
    let left = percentToDegPerSec(wheels.left);
    let right = percentToDegPerSec(wheels.right);
    if (reverse) {
      left = -left;
      right = -right;
    }
    return { leftDegPerSec: left, rightDegPerSec: right };
  }

  private *moveBlocking(instr: Extract<Instruction, { op: 'move' }>): Generator<
    TickYield,
    void,
    void
  > {
    this.continuousTarget = null;
    const startPose = clonePose(this.pose);

    if (instr.unit === 'seconds') {
      const target = this.resolveDriveCommand(instr.steering, instr.direction);
      yield* this.driveForSeconds(target, instr.amount);
      return;
    }

    const targetOuterDeg = amountToMotorDegrees(instr.amount, instr.unit as DriveUnit);
    if (targetOuterDeg === 0) return;

    const target = this.resolveDriveCommand(instr.steering, instr.direction);
    const leftAbs = Math.abs(target.leftDegPerSec);
    const rightAbs = Math.abs(target.rightDegPerSec);
    const outerAbs = Math.max(leftAbs, rightAbs);
    if (outerAbs < 1e-9) return;

    const leftRatio = leftAbs / outerAbs;
    const rightRatio = rightAbs / outerAbs;
    const leftSign = Math.sign(target.leftDegPerSec) || 1;
    const rightSign = Math.sign(target.rightDegPerSec) || 1;

    let outerTraveled = 0;
    // Deceleration distance in outer-motor degrees (~ accel time worth of motion).
    const cruise = outerAbs;
    const decelDeg = cruise * 0.15; // ~0.15 s at cruise

    while (outerTraveled < Math.abs(targetOuterDeg) - 1e-6 && this.status === 'running') {
      const remaining = Math.abs(targetOuterDeg) - outerTraveled;
      let scale = 1;
      if (remaining < decelDeg && decelDeg > 0) {
        scale = Math.max(0.15, remaining / decelDeg);
      }
      const scaled: MotorCommand = {
        leftDegPerSec: target.leftDegPerSec * scale,
        rightDegPerSec: target.rightDegPerSec * scale,
      };
      this.currentCmd = rampCommand(this.currentCmd, scaled);
      const beforeL = this.pose.leftWheelDeg;
      const beforeR = this.pose.rightWheelDeg;
      const stepped = this.stepKinematics(this.currentCmd);
      const dL = Math.abs(stepped.leftWheelDeg - beforeL);
      const dR = Math.abs(stepped.rightWheelDeg - beforeR);
      outerTraveled += Math.max(dL, dR);
      yield { command: this.currentCmd, pose: stepped };

      if (outerTraveled >= Math.abs(targetOuterDeg)) break;
    }

    // Exact clamp (SPEC §5)
    this.pose = applyExactMoveCorrection(
      startPose,
      this.pose,
      Math.abs(targetOuterDeg),
      leftSign,
      rightSign,
      leftRatio,
      rightRatio,
    );
    this.currentCmd = zeroCommand();
    yield { command: this.currentCmd, pose: clonePose(this.pose) };
  }

  private *driveForSeconds(
    target: MotorCommand,
    seconds: number,
  ): Generator<TickYield, void, void> {
    let t = 0;
    while (t < seconds && this.status === 'running') {
      this.currentCmd = rampCommand(this.currentCmd, target);
      const stepped = this.stepKinematics(this.currentCmd);
      t += SIM_DT;
      yield { command: this.currentCmd, pose: stepped };
    }
    this.currentCmd = zeroCommand();
    yield { command: this.currentCmd, pose: clonePose(this.pose) };
  }

  private *waitSeconds(seconds: number): Generator<TickYield, void, void> {
    let t = 0;
    this.currentCmd = zeroCommand();
    while (t < seconds && this.status === 'running') {
      t += SIM_DT;
      yield { command: this.currentCmd, pose: clonePose(this.pose) };
    }
  }

  private *coastToStop(): Generator<TickYield, void, void> {
    const target = zeroCommand();
    for (let i = 0; i < 30; i++) {
      this.currentCmd = rampCommand(this.currentCmd, target);
      if (
        Math.abs(this.currentCmd.leftDegPerSec) < 1e-3 &&
        Math.abs(this.currentCmd.rightDegPerSec) < 1e-3
      ) {
        break;
      }
      const stepped = this.stepKinematics(this.currentCmd);
      yield { command: this.currentCmd, pose: stepped };
    }
    this.currentCmd = zeroCommand();
    yield { command: this.currentCmd, pose: clonePose(this.pose) };
  }

  private stepKinematics(cmd: MotorCommand): RobotPose {
    const { pose } = integrateTick(this.pose, cmd, SIM_DT);
    this.pose = pose;
    return clonePose(this.pose);
  }
}
