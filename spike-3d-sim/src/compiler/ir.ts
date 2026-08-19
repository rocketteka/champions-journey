/** Flat, serializable intermediate representation (SPEC §3). */

export type DriveUnit = 'rotations' | 'degrees' | 'seconds' | 'cm' | 'inches';

export type DrivePair =
  | 'A+B'
  | 'A+C'
  | 'A+D'
  | 'A+E'
  | 'B+C'
  | 'B+D'
  | 'B+E'
  | 'C+D'
  | 'C+E'
  | 'D+E';

export type MoveDirection = 'forward' | 'backward' | 'right' | 'left';

export type Instruction =
  | { op: 'set_drive_pair'; pair: DrivePair }
  | { op: 'set_drive_speed'; percent: number }
  | {
      op: 'move';
      /** −100…100 steering; if set, overrides direction arrows. */
      steering?: number;
      direction?: MoveDirection;
      amount: number;
      unit: DriveUnit;
    }
  | { op: 'start_drive'; direction?: MoveDirection; steering?: number }
  | { op: 'stop_drive' }
  | { op: 'wait_seconds'; seconds: number }
  | { op: 'halt' };

export type ProgramIR = {
  id: string;
  instructions: Instruction[];
};

/** Fixture / JSON program before compile. */
export type FixtureBlock =
  | { type: 'set_motors'; pair: DrivePair }
  | { type: 'set_speed'; percent: number }
  | {
      type: 'move';
      direction?: MoveDirection;
      steering?: number;
      amount: number;
      unit: DriveUnit;
    }
  | { type: 'start_drive'; direction?: MoveDirection; steering?: number }
  | { type: 'stop_drive' }
  | { type: 'wait'; seconds: number };

export type FixtureProgram = {
  id: string;
  blocks: FixtureBlock[];
};
