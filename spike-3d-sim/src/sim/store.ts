import { create } from 'zustand';
import { compileFixture } from '../compiler/compile';
import type { FixtureProgram, ProgramIR } from '../compiler/ir';
import exampleJson from '../fixtures/example-programs.json';

const exampleProgram = exampleJson as FixtureProgram;
import { SimLoop } from './loop';
import { createPose, type RobotPose } from './robot';
import { SimVm } from './vm';

/**
 * Pose lives here and is updated by the sim loop — not via React setState per frame.
 * // GUARD: see prompt §6.9
 */
export type SimStore = {
  pose: RobotPose;
  status: string;
  error: string | null;
  ir: ProgramIR | null;
  debugIR: boolean;
  loadExample: () => void;
  loadProgram: (ir: ProgramIR) => void;
  play: () => void;
  stop: () => void;
  reset: () => void;
  getPose: () => RobotPose;
};

const vm = new SimVm();
let loop: SimLoop | null = null;

function publish(): void {
  const s = vm.getState();
  useSimStore.setState({
    pose: s.pose,
    status: s.status,
    error: s.error,
  });
}

export const useSimStore = create<SimStore>((set, get) => ({
  pose: createPose(),
  status: 'idle',
  error: null,
  ir: null,
  debugIR: import.meta.env.DEV,
  loadExample: () => {
    const ir = compileFixture(exampleProgram);
    vm.resetPose();
    vm.load(ir);
    set({ ir, pose: createPose(), status: 'idle', error: null });
  },
  loadProgram: (ir) => {
    vm.load(ir);
    set({ ir, status: 'idle', error: null });
  },
  play: () => {
    loop?.stop();
    // GUARD: see prompt §6.8 — use the IR loaded at ▶ press (fixture for Stage 1).
    if (!get().ir) {
      get().loadExample();
    }
    const current = get().ir;
    if (!current) return;
    vm.load(current);
    vm.start();
    loop = new SimLoop(vm, publish);
    loop.start();
    publish();
  },
  stop: () => {
    loop?.stop();
    vm.stop();
    publish();
  },
  reset: () => {
    loop?.stop();
    vm.resetPose();
    const ir = get().ir;
    if (ir) vm.load(ir);
    publish();
    set({ pose: createPose(), status: 'idle', error: null });
  },
  getPose: () => vm.getState().pose,
}));

/** DEV-only debug API for Playwright later (SPEC §8). */
export function installSimDebugApi(): void {
  if (!import.meta.env.DEV) return;
  const api = {
    getPose: () => useSimStore.getState().getPose(),
    loadProgram: (ir: ProgramIR) => useSimStore.getState().loadProgram(ir),
    run: () => useSimStore.getState().play(),
    stop: () => useSimStore.getState().stop(),
    reset: () => useSimStore.getState().reset(),
    loadExample: () => useSimStore.getState().loadExample(),
  };
  (window as unknown as { __sim: typeof api }).__sim = api;
}

export { vm as __vmForTests };
