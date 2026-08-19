/**
 * The vocabulary the assistant is allowed to use.
 *
 * One table drives three things: the block list we send to the model, the
 * validation of whatever it answers, and the wording we show the child. Keeping
 * them together is what stops the model from inventing blocks the editor cannot
 * build. Field names and ranges mirror `blocks.ts` — change both together.
 */

import { PORTS } from './blocks';

type FieldSpec =
  | { kind: 'enum'; values: readonly string[]; fallback: string }
  | { kind: 'number'; min: number; max: number; fallback: number };

interface BlockSpec {
  /** Category rail id the block lives in, so we can open it before pointing. */
  category: 'motion' | 'motors' | 'events';
  /** Human wording with [FIELD] placeholders — used for the spoken program recap. */
  words: string;
  fields: Record<string, FieldSpec>;
}

const port = (fallback: string): FieldSpec => ({
  kind: 'enum',
  values: PORTS,
  fallback,
});

export const ASSISTANT_BLOCKS: Record<string, BlockSpec> = {
  spike_start: { category: 'events', words: 'когда запускается программа', fields: {} },
  spike_set_motors: {
    category: 'motion',
    words: 'установить моторы движения [LEFT] и [RIGHT]',
    fields: { LEFT: port('A'), RIGHT: port('B') },
  },
  spike_move: {
    category: 'motion',
    words: 'переместить [DIR] на [AMOUNT] [UNIT]',
    fields: {
      DIR: { kind: 'enum', values: ['fwd', 'back'], fallback: 'fwd' },
      AMOUNT: { kind: 'number', min: 0.1, max: 50, fallback: 2 },
      UNIT: { kind: 'enum', values: ['rot', 'cm', 'deg'], fallback: 'rot' },
    },
  },
  spike_move_steer: {
    category: 'motion',
    words: 'повернуть рулём [STEER] на [AMOUNT] [UNIT]',
    fields: {
      STEER: { kind: 'number', min: -100, max: 100, fallback: 100 },
      AMOUNT: { kind: 'number', min: 0.1, max: 50, fallback: 1 },
      UNIT: { kind: 'enum', values: ['rot', 'cm', 'deg'], fallback: 'rot' },
    },
  },
  spike_speed: {
    category: 'motion',
    words: 'установить скорость движения на [PCT]%',
    fields: { PCT: { kind: 'number', min: 10, max: 100, fallback: 50 } },
  },
  spike_stop: { category: 'motion', words: 'остановить движение', fields: {} },
  spike_motor_run: {
    category: 'motors',
    words: 'мотор [PORT] запустить [SPIN] на [AMOUNT] [UNIT]',
    fields: {
      PORT: port('A'),
      SPIN: { kind: 'enum', values: ['cw', 'ccw'], fallback: 'cw' },
      AMOUNT: { kind: 'number', min: 0.1, max: 100, fallback: 1 },
      UNIT: { kind: 'enum', values: ['rot', 'deg', 'sec'], fallback: 'rot' },
    },
  },
  spike_motor_start: {
    category: 'motors',
    words: 'мотор [PORT] запустить [SPIN]',
    fields: {
      PORT: port('A'),
      SPIN: { kind: 'enum', values: ['cw', 'ccw'], fallback: 'cw' },
    },
  },
  spike_motor_stop: {
    category: 'motors',
    words: 'мотор [PORT] остановить',
    fields: { PORT: port('A') },
  },
  spike_motor_speed: {
    category: 'motors',
    words: 'мотор [PORT] скорость [PCT]%',
    fields: { PORT: port('A'), PCT: { kind: 'number', min: 10, max: 100, fallback: 75 } },
  },
};

/** Words for field values, so the recap reads like Russian and not like code. */
const VALUE_WORDS: Record<string, string> = {
  fwd: 'вперёд',
  back: 'назад',
  cw: 'по часовой',
  ccw: 'против часовой',
};

/** «1 оборот», «2 оборота», «5 оборотов», «0.5 оборота» — kids read this aloud. */
const UNIT_FORMS: Record<string, [string, string, string]> = {
  rot: ['оборот', 'оборота', 'оборотов'],
  deg: ['градус', 'градуса', 'градусов'],
  sec: ['секунду', 'секунды', 'секунд'],
  cm: ['см', 'см', 'см'],
};

function unitWord(unit: string, amount: unknown): string {
  const forms = UNIT_FORMS[unit];
  if (!forms) return VALUE_WORDS[unit] ?? unit;
  const n = typeof amount === 'number' ? amount : Number.parseFloat(String(amount));
  if (!Number.isFinite(n) || !Number.isInteger(n)) return forms[1];
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

export type StepFields = Record<string, string | number>;

export interface Step {
  block: string;
  fields: StepFields;
}

/** Blocks the assistant may put into a program — the hat is added by us. */
export const PROGRAM_BLOCKS = Object.keys(ASSISTANT_BLOCKS).filter(
  (type) => type !== 'spike_start',
);

function describeField(name: string, spec: FieldSpec): string {
  if (spec.kind === 'enum') return `${name}: ${spec.values.join('|')}`;
  return `${name}: число ${spec.min}..${spec.max}`;
}

/** The block list sent with every question — short on purpose, it is billed. */
export function describeVocabulary(): string {
  return PROGRAM_BLOCKS.map((type) => {
    const spec = ASSISTANT_BLOCKS[type]!;
    const fields = Object.entries(spec.fields)
      .map(([name, field]) => describeField(name, field))
      .join(', ');
    return `- ${type} — ${spec.words}${fields ? ` (${fields})` : ''}`;
  }).join('\n');
}

function coerce(spec: FieldSpec, raw: unknown): string | number {
  if (spec.kind === 'enum') {
    const value = String(raw);
    return spec.values.includes(value) ? value : spec.fallback;
  }
  const num = typeof raw === 'number' ? raw : Number.parseFloat(String(raw));
  if (!Number.isFinite(num)) return spec.fallback;
  return Math.min(spec.max, Math.max(spec.min, Math.round(num * 10) / 10));
}

/**
 * Turns one model-proposed step into something the editor can build, or null.
 * Unknown fields are dropped and missing ones filled, so a sloppy answer still
 * produces a valid block instead of a broken workspace.
 */
export function parseStep(raw: unknown): Step | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as { block?: unknown; type?: unknown; fields?: unknown };
  const block = String(candidate.block ?? candidate.type ?? '');
  const spec = ASSISTANT_BLOCKS[block];
  if (!spec || block === 'spike_start') return null;

  const given = (candidate.fields ?? {}) as Record<string, unknown>;
  const fields: StepFields = {};
  for (const [name, field] of Object.entries(spec.fields)) {
    fields[name] = coerce(field, given[name]);
  }

  // A driving base needs two different ports.
  if (block === 'spike_set_motors' && fields.LEFT === fields.RIGHT) {
    fields.RIGHT = fields.LEFT === 'A' ? 'B' : 'A';
  }
  return { block, fields };
}

/** One step in words, e.g. «переместить вперёд на 2 оборотов». */
export function stepToWords(step: Step): string {
  const spec = ASSISTANT_BLOCKS[step.block];
  if (!spec) return step.block;
  return spec.words.replace(/\[(\w+)\]/g, (_, name: string) => {
    const value = step.fields[name];
    if (value === undefined) return '';
    if (name === 'UNIT') return unitWord(String(value), step.fields.AMOUNT);
    return VALUE_WORDS[String(value)] ?? String(value);
  });
}

export function categoryOfBlock(type: string): 'motion' | 'motors' | 'events' {
  return ASSISTANT_BLOCKS[type]?.category ?? 'motion';
}
