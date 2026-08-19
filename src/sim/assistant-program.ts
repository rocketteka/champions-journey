/**
 * Bridge between the assistant and the Blockly workspace: builds programs it
 * proposes, reads back what is already on the canvas, and points at a block in
 * the palette when the child should drag it themselves.
 */

import * as Blockly from 'blockly';
import { ASSISTANT_BLOCKS, stepToWords, type Step, type StepFields } from './assistant-blocks';

interface SerializedBlock {
  type: string;
  fields?: StepFields;
  next?: { block: SerializedBlock };
}

const HIGHLIGHT_CLASS = 'cj-ai-point';
const HIGHLIGHT_MS = 6000;
const HIGHLIGHT_KEEP_MS = 200;

let pointedType: string | null = null;
let pointedUntil = 0;
let keeper: number | null = null;

function chain(steps: Step[]): SerializedBlock | undefined {
  const [head, ...rest] = steps;
  if (!head) return undefined;
  const next = chain(rest);
  return {
    type: head.block,
    ...(Object.keys(head.fields).length ? { fields: head.fields } : {}),
    ...(next ? { next: { block: next } } : {}),
  };
}

/**
 * Replaces the program with the proposed one, under the start hat. Recorded as
 * undoable, so Ctrl+Z brings the child's own version back.
 */
export function applyProgram(workspace: Blockly.WorkspaceSvg, steps: Step[]): number {
  if (!steps.length) return 0;
  const body = chain(steps);
  const state = {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'spike_start',
          x: 48,
          y: 48,
          ...(body ? { next: { block: body } } : {}),
        },
      ],
    },
  };
  Blockly.serialization.workspaces.load(state, workspace, { recordUndo: true });
  return steps.length;
}

/** The program that is on the canvas right now, in words, for the AI context. */
export function describeWorkspace(workspace: Blockly.WorkspaceSvg): string[] {
  const hat = workspace.getTopBlocks(true).find((b) => b.type === 'spike_start');
  const lines: string[] = [];
  let block = hat?.getNextBlock() ?? null;
  while (block) {
    const spec = ASSISTANT_BLOCKS[block.type];
    if (spec) {
      const fields: StepFields = {};
      for (const name of Object.keys(spec.fields)) {
        fields[name] = block.getFieldValue(name) as string | number;
      }
      lines.push(stepToWords({ block: block.type, fields }));
    } else {
      lines.push(block.type);
    }
    block = block.getNextBlock();
  }
  if (!hat) lines.unshift('блока «когда запускается программа» ещё нет');
  return lines;
}

function stripClass(): void {
  document
    .querySelectorAll(`.${HIGHLIGHT_CLASS}`)
    .forEach((el) => el.classList.remove(HIGHLIGHT_CLASS));
}

function markPointedBlock(workspace: Blockly.WorkspaceSvg): boolean {
  if (!pointedType || Date.now() > pointedUntil) {
    clearPaletteHighlight();
    return false;
  }
  const flyoutWs = workspace.getFlyout()?.getWorkspace();
  const root = flyoutWs
    ?.getTopBlocks(false)
    .find((b) => b.type === pointedType)
    ?.getSvgRoot();
  if (!root) return false;
  if (!root.classList.contains(HIGHLIGHT_CLASS)) {
    stripClass();
    root.classList.add(HIGHLIGHT_CLASS);
  }
  return true;
}

/**
 * Pulses a block in the palette. A category switch or a palette re-scale makes
 * Blockly rebuild the flyout and drop our class, so the mark is re-applied on a
 * timer until it expires — that also covers blocks that are not rendered yet.
 */
export function pointAtPaletteBlock(workspace: Blockly.WorkspaceSvg, type: string): boolean {
  pointedType = type;
  pointedUntil = Date.now() + HIGHLIGHT_MS;
  if (keeper === null) {
    keeper = window.setInterval(() => markPointedBlock(workspace), HIGHLIGHT_KEEP_MS);
  }
  return markPointedBlock(workspace);
}

export function clearPaletteHighlight(): void {
  if (keeper !== null) {
    window.clearInterval(keeper);
    keeper = null;
  }
  pointedType = null;
  pointedUntil = 0;
  stripClass();
}
