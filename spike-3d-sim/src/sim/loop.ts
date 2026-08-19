import { SIM_DT } from './constants';
import type { SimVm } from './vm';

/**
 * Fixed-timestep accumulator (SPEC §3).
 * Simulation loop is independent of the render loop.
 */
export class SimLoop {
  private raf = 0;
  private lastMs = 0;
  private acc = 0;
  private running = false;
  private readonly onTick: () => void;

  constructor(
    private readonly vm: SimVm,
    onTick: () => void = () => undefined,
  ) {
    this.onTick = onTick;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastMs = performance.now();
    this.acc = 0;
    const frame = (now: number) => {
      if (!this.running) return;
      const elapsed = Math.min(0.05, (now - this.lastMs) / 1000);
      this.lastMs = now;
      this.acc += elapsed;
      let stepped = false;
      while (this.acc >= SIM_DT) {
        this.acc -= SIM_DT;
        const alive = this.vm.tick(SIM_DT);
        stepped = true;
        if (!alive) {
          this.running = false;
          this.onTick();
          return;
        }
      }
      if (stepped) this.onTick();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.acc = 0;
  }

  isRunning(): boolean {
    return this.running;
  }
}

/** Headless run to completion (tests). Caps steps to avoid infinite loops. */
export function runHeadless(vm: SimVm, maxSteps = 120 * 60): void {
  vm.start();
  for (let i = 0; i < maxSteps; i++) {
    if (!vm.tick(SIM_DT)) break;
  }
}
