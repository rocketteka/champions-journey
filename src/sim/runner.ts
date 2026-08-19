import * as Blockly from 'blockly';
import { javascriptGenerator } from 'blockly/javascript';
import Interpreter from 'js-interpreter';
import type { SpikeWorld } from './world';

export type RunResult = 'done' | 'win' | 'fail' | 'empty' | 'error' | 'stop';

const RESERVED = [
  'spike_highlight',
  'spike_set_motors',
  'spike_move',
  'spike_move_steer',
  'spike_speed',
  'spike_stop_motors',
  'spike_stop_all',
  'spike_motor_run',
  'spike_motor_start',
  'spike_motor_stop',
  'spike_motor_speed',
].join(',');

/** A program that touches none of these does nothing the robot could show. */
const ACTION_RE =
  /\bspike_(set_motors|move|move_steer|speed|stop_motors|stop_all|motor_run|motor_start|motor_stop|motor_speed)\b/;

export async function runSpikeProgram(
  workspace: Blockly.WorkspaceSvg,
  world: SpikeWorld,
  opts: { timeLimitMs: number; onHighlight?: (id: string | null) => void },
): Promise<RunResult> {
  javascriptGenerator.STATEMENT_PREFIX = 'spike_highlight(%1);\n';
  javascriptGenerator.addReservedWords(RESERVED);
  const code = javascriptGenerator.workspaceToCode(workspace);
  javascriptGenerator.STATEMENT_PREFIX = null;

  if (!ACTION_RE.test(String(code || ''))) return 'empty';

  let finished = false;
  let errorMsg = '';

  const interpreter = new Interpreter(code, (interp, globalObject) => {
    interp.setProperty(
      globalObject,
      'spike_highlight',
      interp.createNativeFunction((id: string) => {
        opts.onHighlight?.(id != null ? String(id) : null);
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_set_motors',
      interp.createNativeFunction((left: string, right: string) => {
        world.setDrivePorts(String(left || 'A'), String(right || 'B'));
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_motor_run',
      interp.createAsyncFunction(
        (
          port: string,
          spin: number,
          amount: number,
          unit: string,
          callback: () => void,
        ) => {
          void world
            .runMotor(String(port), Number(spin) || 1, Number(amount) || 0, String(unit))
            .then(() => callback());
        },
      ),
    );

    interp.setProperty(
      globalObject,
      'spike_motor_start',
      interp.createNativeFunction((port: string, spin: number) => {
        world.startMotor(String(port), Number(spin) || 1);
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_motor_stop',
      interp.createNativeFunction((port: string) => {
        world.stopMotor(String(port));
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_motor_speed',
      interp.createNativeFunction((port: string, pct: number) => {
        world.setMotorSpeed(String(port), Number(pct) || 75);
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_move',
      interp.createAsyncFunction(
        (dir: string, amount: number, unit: string, callback: () => void) => {
          void world.move(String(dir), Number(amount) || 0, String(unit)).then(() => callback());
        },
      ),
    );

    interp.setProperty(
      globalObject,
      'spike_move_steer',
      interp.createAsyncFunction(
        (steering: number, amount: number, unit: string, callback: () => void) => {
          void world
            .moveSteer(Number(steering) || 0, Number(amount) || 0, String(unit))
            .then(() => callback());
        },
      ),
    );

    interp.setProperty(
      globalObject,
      'spike_speed',
      interp.createNativeFunction((pct: number) => {
        world.setSpeed(Number(pct) || 50);
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_stop_motors',
      interp.createNativeFunction(() => {
        world.stopMotors();
      }),
    );

    interp.setProperty(
      globalObject,
      'spike_stop_all',
      interp.createNativeFunction(() => {
        world.stopAll();
      }),
    );
  });

  world.state.running = true;
  const started = Date.now();

  await new Promise<void>((resolve) => {
    const step = () => {
      if (world.state.won || world.state.failed || world.state.stopped) {
        finished = true;
        resolve();
        return;
      }
      if (Date.now() - started > opts.timeLimitMs) {
        world.state.failed = true;
        world.state.message = 'timeout';
        finished = true;
        resolve();
        return;
      }
      try {
        let more = true;
        for (let i = 0; i < 8 && more; i++) more = interpreter.step();
        if (more) setTimeout(step, 0);
        else {
          finished = true;
          resolve();
        }
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'error';
        finished = true;
        resolve();
      }
    };
    step();
  });

  world.state.running = false;
  world.finalize();
  opts.onHighlight?.(null);

  if (errorMsg) return 'error';
  if (world.state.won) return 'win';
  if (world.state.stopped) return 'stop';
  if (world.state.failed) return 'fail';
  return finished ? 'done' : 'done';
}
