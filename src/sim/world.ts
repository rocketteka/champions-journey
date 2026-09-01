import type { ChallengeDef } from './challenges';
import { CM_PER_ROT } from './units';

export type RobotPose = { x: number; y: number; heading: number };

export type WorldState = {
  robot: RobotPose;
  speed: number;
  /** Display form of the driving pair, e.g. «A+B». */
  motorPair: string;
  drivePorts: { left: string; right: string };
  /** Per-port speed in percent, used by the single-motor blocks. */
  motorSpeed: Record<string, number>;
  /** Ports left running by «запустить», sign = direction, 0 = stopped. */
  spinning: Record<string, number>;
  running: boolean;
  won: boolean;
  failed: boolean;
  stopped: boolean;
  message: string;
  path: Array<{ x: number; y: number }>;
  wheelAngle: number;
  starTaken: boolean[];
  starsGot: number;
};

type Anim =
  | { kind: 'drive'; remaining: number; dir: 1 | -1; resolve: () => void }
  | {
      kind: 'arc';
      /** Outer-wheel travel left to cover, cm. */
      remaining: number;
      /** Forward cm per 1 cm of outer-wheel travel. */
      fwdPerCm: number;
      /** Heading degrees per 1 cm of outer-wheel travel. */
      degPerCm: number;
      resolve: () => void;
    }
  | { kind: 'wait'; remaining: number; resolve: () => void };

const ROBOT_R = 14;
/** Touch a pickup when the robot centre is this close, cm. */
const STAR_TAKE_R = 12;
/** Distance between wheel contact points, cm (SPIKE driving base). */
const TRACK_WIDTH_CM = 11.2;
/** SPIKE medium/large motor top speed, deg/s at 100%. */
const MOTOR_DEG_PER_SEC = 1050;

/**
 * Steering → per-wheel travel ratio, EV3/SPIKE convention (SPEC §5).
 * outer = 1, inner = 1 − |s|/50, so ±50 pivots on a wheel and ±100 spins in place.
 * The rotation target is always counted on the outer wheel.
 */
export function steeringWheelRatios(steering: number): { left: number; right: number } {
  const s = Math.max(-100, Math.min(100, Number(steering) || 0));
  const inner = 1 - Math.abs(s) / 50;
  if (s > 0) return { left: 1, right: inner };
  if (s < 0) return { left: inner, right: 1 };
  return { left: 1, right: 1 };
}

export function freshWorldState(challenge: ChallengeDef): WorldState {
  const s = challenge.start;
  const perPort = <T>(value: T): Record<string, T> =>
    Object.fromEntries(PORT_NAMES.map((p) => [p, value]));
  return {
    robot: { x: s.x, y: s.y, heading: s.heading },
    speed: 50,
    motorPair: 'A+B',
    drivePorts: { left: 'A', right: 'B' },
    motorSpeed: perPort(75),
    spinning: perPort(0),
    running: false,
    won: false,
    failed: false,
    stopped: false,
    message: '',
    path: [{ x: s.x, y: s.y }],
    wheelAngle: 0,
    starTaken: (challenge.stars || []).map(() => false),
    starsGot: 0,
  };
}

export class SpikeWorld {
  challenge: ChallengeDef;
  state: WorldState;
  private anim: Anim | null = null;
  private raf = 0;
  private lastTs = 0;
  private keepAlive = false;
  private onChange: (() => void) | null = null;
  private onFrame: ((state: WorldState, dt: number) => void) | null = null;
  private around = { west: false, east: false, north: false, south: false };

  constructor(challenge: ChallengeDef) {
    this.challenge = challenge;
    this.state = this.freshState();
    this.noteAround(this.state.robot.x, this.state.robot.y);
  }

  onUpdate(fn: () => void): void {
    this.onChange = fn;
  }

  onRender(fn: (state: WorldState, dt: number) => void): void {
    this.onFrame = fn;
  }

  reset(challenge?: ChallengeDef): void {
    if (challenge) this.challenge = challenge;
    if (this.anim) {
      const r = this.anim.resolve;
      this.anim = null;
      r();
    }
    this.state = this.freshState();
    this.around = { west: false, east: false, north: false, south: false };
    this.noteAround(this.state.robot.x, this.state.robot.y);
    this.onFrame?.(this.state, 0);
    this.onChange?.();
  }

  setDrivePorts(left: string, right: string): void {
    const l = normalizePort(left, 'A');
    const r = normalizePort(right, l === 'B' ? 'A' : 'B');
    this.state.drivePorts = { left: l, right: r === l ? otherPort(l) : r };
    this.state.motorPair = `${this.state.drivePorts.left}+${this.state.drivePorts.right}`;
  }

  setMotorSpeed(port: string, pct: number): void {
    const p = normalizePort(port, 'A');
    this.state.motorSpeed[p] = Math.max(10, Math.min(100, Number(pct) || 75));
  }

  /**
   * One motor for a fixed amount. A driving port turns the robot around the other
   * wheel; any other port drives an attachment, which only costs time.
   */
  runMotor(port: string, spin: number, amount: number, unit: string): Promise<void> {
    const p = normalizePort(port, 'A');
    const a = Math.abs(Number(amount) || 0);
    if (!a || this.state.won || this.state.failed || this.state.stopped) {
      return Promise.resolve();
    }
    const sign = Number(spin) < 0 ? -1 : 1;
    const u = String(unit || 'rot');
    const degPerSec = (MOTOR_DEG_PER_SEC * (this.state.motorSpeed[p] ?? 75)) / 100;
    let deg = a * 360;
    if (u === 'deg') deg = a;
    else if (u === 'sec') deg = a * degPerSec;

    const { left, right } = this.state.drivePorts;
    if (p !== left && p !== right) {
      this.state.spinning[p] = sign;
      return this.waitMs((deg / degPerSec) * 1000).then(() => {
        this.state.spinning[p] = 0;
      });
    }

    const wheelCm = (deg / 360) * CM_PER_ROT;
    const l = p === left ? sign : 0;
    const r = p === right ? sign : 0;
    return this.arcByWheels(wheelCm, l, r);
  }

  startMotor(port: string, spin: number): void {
    this.state.spinning[normalizePort(port, 'A')] = Number(spin) < 0 ? -1 : 1;
    this.onChange?.();
  }

  stopMotor(port: string): void {
    this.state.spinning[normalizePort(port, 'A')] = 0;
    this.onChange?.();
  }

  setSpeed(pct: number): void {
    const p = Math.max(10, Math.min(100, pct));
    this.state.speed = 20 + (p / 100) * 60;
  }

  /**
   * SPIKE-style move: dir fwd|back|left|right, amount + unit rot|cm|deg.
   * left/right = steer turn in place (like screenshot «влево: -100»).
   */
  move(dir: string, amount: number, unit: string): Promise<void> {
    const a = Math.abs(Number(amount) || 0);
    if (!a || this.state.won || this.state.failed || this.state.stopped) {
      return Promise.resolve();
    }
    const d = String(dir || 'fwd');
    const u = String(unit || 'rot');

    // Legacy programs saved «влево/вправо» in this block; the SPIKE App moved all
    // turning into the steering block, so run them through the same maths.
    if (d === 'left') return this.moveSteer(-100, a, u);
    if (d === 'right') return this.moveSteer(100, a, u);

    let cm = a;
    if (u === 'rot') cm = a * CM_PER_ROT;
    else if (u === 'deg') cm = (a / 360) * CM_PER_ROT;
    const signed = d === 'back' ? -cm : cm;
    return this.driveCm(signed);
  }

  /**
   * SPIKE steering move: dial value −100…100, amount counted on the outer wheel.
   * Straight line at 0, pivot at ±50, spin in place at ±100.
   */
  moveSteer(steering: number, amount: number, unit: string): Promise<void> {
    const a = Math.abs(Number(amount) || 0);
    if (!a || this.state.won || this.state.failed || this.state.stopped) {
      return Promise.resolve();
    }
    const u = String(unit || 'rot');
    let outerCm = a;
    if (u === 'rot') outerCm = a * CM_PER_ROT;
    else if (u === 'deg') outerCm = (a / 360) * CM_PER_ROT;

    const { left, right } = steeringWheelRatios(steering);
    return this.arcByWheels(outerCm, left, right);
  }

  /**
   * Differential drive: `travel` is measured on the faster wheel, the ratios say
   * how far the left and right wheel go per that centimetre.
   */
  private arcByWheels(travel: number, left: number, right: number): Promise<void> {
    const fwdPerCm = (left + right) / 2;
    const degPerCm = ((right - left) / TRACK_WIDTH_CM) * (180 / Math.PI);
    if (!travel || (!fwdPerCm && !degPerCm)) return Promise.resolve();

    return new Promise((resolve) => {
      this.anim = { kind: 'arc', remaining: travel, fwdPerCm, degPerCm, resolve };
      this.ensureLoop();
    });
  }

  driveCm(cm: number): Promise<void> {
    const dist = Number(cm) || 0;
    if (!dist || this.state.won || this.state.failed || this.state.stopped) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.anim = {
        kind: 'drive',
        remaining: Math.abs(dist),
        dir: dist >= 0 ? 1 : -1,
        resolve,
      };
      this.ensureLoop();
    });
  }

  waitMs(ms: number): Promise<void> {
    const t = Math.max(0, Number(ms) || 0);
    if (!t || this.state.stopped) return Promise.resolve();
    return new Promise((resolve) => {
      this.anim = { kind: 'wait', remaining: t / 1000, resolve };
      this.ensureLoop();
    });
  }

  stopMotors(): void {
    if (this.anim) {
      const r = this.anim.resolve;
      this.anim = null;
      r();
    }
  }

  stopAll(): void {
    this.state.stopped = true;
    this.state.message = 'stop';
    this.stopMotors();
    this.onChange?.();
  }

  stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastTs = 0;
  }

  finalize(): void {
    this.checkGoal();
    this.onFrame?.(this.state, 0);
    this.onChange?.();
  }

  startIdleLoop(): void {
    this.keepAlive = true;
    this.ensureLoop();
  }

  stopIdleLoop(): void {
    this.keepAlive = false;
  }

  private freshState(): WorldState {
    return freshWorldState(this.challenge);
  }

  private ensureLoop(): void {
    if (this.raf) return;
    this.lastTs = 0;
    const tick = (ts: number) => {
      if (!this.lastTs) this.lastTs = ts;
      const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.step(dt);
      this.onFrame?.(this.state, dt);
      if (this.anim || this.state.running || this.keepAlive) {
        this.raf = requestAnimationFrame(tick);
      } else {
        this.raf = 0;
        this.lastTs = 0;
      }
    };
    this.raf = requestAnimationFrame(tick);
  }

  private step(dt: number): void {
    if (!this.anim || this.state.won || this.state.failed || this.state.stopped) return;
    const a = this.anim;
    if (a.kind === 'wait') {
      a.remaining -= dt;
      if (a.remaining <= 0) {
        this.anim = null;
        a.resolve();
      }
      return;
    }
    if (a.kind === 'arc') {
      const rate = this.state.speed * 1.15;
      const step = Math.min(a.remaining, rate * dt);
      this.state.robot.heading = normalizeDeg(
        this.state.robot.heading + step * a.degPerCm,
      );
      const fwd = step * a.fwdPerCm;
      if (fwd) {
        const rad = (this.state.robot.heading * Math.PI) / 180;
        const nx = this.state.robot.x + Math.cos(rad) * fwd;
        const ny = this.state.robot.y + Math.sin(rad) * fwd;
        if (this.hitsWall(nx, ny) || this.outOfBounds(nx, ny)) {
          this.state.failed = true;
          this.state.message = 'crash';
          this.anim = null;
          a.resolve();
          this.onChange?.();
          return;
        }
        this.state.robot.x = nx;
        this.state.robot.y = ny;
        this.noteAround(nx, ny);
        this.collectStars(nx, ny);
        this.state.path.push({ x: nx, y: ny });
        if (this.state.path.length > 500) this.state.path.shift();
      }
      this.state.wheelAngle += step / 5.6;
      a.remaining -= step;
      if (a.remaining <= 0) {
        this.anim = null;
        a.resolve();
        this.checkGoal();
      }
      return;
    }
    const rate = this.state.speed;
    // Slightly faster for classroom feel (SPIKE “обороты” should be visible quickly)
    const step = Math.min(a.remaining, rate * 1.15 * dt);
    const rad = (this.state.robot.heading * Math.PI) / 180;
    const nx = this.state.robot.x + Math.cos(rad) * step * a.dir;
    const ny = this.state.robot.y + Math.sin(rad) * step * a.dir;
    if (this.hitsWall(nx, ny) || this.outOfBounds(nx, ny)) {
      this.state.failed = true;
      this.state.message = 'crash';
      this.anim = null;
      a.resolve();
      this.onChange?.();
      return;
    }
    this.state.robot.x = nx;
    this.state.robot.y = ny;
    this.state.wheelAngle += (step / 5.6) * a.dir;
    this.noteAround(nx, ny);
    this.collectStars(nx, ny);
    this.state.path.push({ x: nx, y: ny });
    if (this.state.path.length > 500) this.state.path.shift();
    a.remaining -= step;
    if (a.remaining <= 0) {
      this.anim = null;
      a.resolve();
      this.checkGoal();
    }
  }

  private collectStars(x: number, y: number): void {
    const list = this.challenge.stars || [];
    let got = false;
    for (let i = 0; i < list.length; i++) {
      if (this.state.starTaken[i]) continue;
      const s = list[i];
      if (Math.hypot(x - s.x, y - s.y) > STAR_TAKE_R) continue;
      this.state.starTaken[i] = true;
      this.state.starsGot += 1;
      got = true;
    }
    if (got) this.onChange?.();
  }

  private checkGoal(): void {
    if (this.state.won || this.state.failed || this.state.stopped) return;
    const g = this.challenge.goal;
    const dx = this.state.robot.x - g.x;
    const dy = this.state.robot.y - g.y;
    if (Math.hypot(dx, dy) > g.r) return;
    if (this.challenge.id === 'square_path' && this.state.path.length < 40) return;
    if (this.challenge.id === 'turn_and_go' && !this.wentAroundWalls()) return;
    this.state.won = true;
    this.state.message = 'win';
    this.onChange?.();
  }

  /** True once the robot has been on all four sides of the box (a full lap). */
  private wentAroundWalls(): boolean {
    if (!this.challenge.walls?.length) return this.state.path.length >= 40;
    const a = this.around;
    return a.west && a.east && a.north && a.south;
  }

  private noteAround(x: number, y: number): void {
    for (const w of this.challenge.walls || []) {
      if (x < w.x) this.around.west = true;
      if (x > w.x + w.w) this.around.east = true;
      if (y < w.y) this.around.south = true;
      if (y > w.y + w.h) this.around.north = true;
    }
  }

  private hitsWall(x: number, y: number): boolean {
    for (const w of this.challenge.walls || []) {
      if (
        x + ROBOT_R > w.x &&
        x - ROBOT_R < w.x + w.w &&
        y + ROBOT_R > w.y &&
        y - ROBOT_R < w.y + w.h
      ) {
        return true;
      }
    }
    return false;
  }

  private outOfBounds(x: number, y: number): boolean {
    const a = this.challenge.arena;
    return Math.abs(x) > a - 4 || Math.abs(y) > a - 4;
  }
}

const PORT_NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];

function normalizePort(port: string, fallback: string): string {
  const p = String(port || '').trim().toUpperCase();
  return PORT_NAMES.includes(p) ? p : fallback;
}

function otherPort(port: string): string {
  return port === 'A' ? 'B' : 'A';
}

function normalizeDeg(d: number): number {
  let x = d % 360;
  if (x < 0) x += 360;
  return x;
}
