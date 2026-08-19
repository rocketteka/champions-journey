import * as Blockly from 'blockly';

/**
 * SPIKE steering dial: a circular dial with a draggable handle and −/+ buttons,
 * value −100…100 (SPEC-spike-3d-sim §4.1).
 *
 * Implemented as a FieldNumber subclass whose editor is an SVG dial rendered into
 * Blockly.DropDownDiv. React must never render inside Blockly's DOM.
 */

const MIN = -100;
const MAX = 100;
const STEP = 5;

const DIAL_R = 52;
const HANDLE_R = 11;
const PAD = 14;
/** Value maps to ±90° from straight up: 0 = вверх, ±100 = горизонт. */
const MAX_ANGLE_DEG = 90;
const SVG_NS = 'http://www.w3.org/2000/svg';

export function formatSteering(value: number): string {
  const v = Math.round(value);
  if (v < 0) return `влево: ${v}`;
  if (v > 0) return `вправо: ${v}`;
  return 'прямо: 0';
}

function clamp(n: number): number {
  return Math.max(MIN, Math.min(MAX, n));
}

function valueToAngleRad(value: number): number {
  return ((clamp(value) / MAX) * MAX_ANGLE_DEG * Math.PI) / 180;
}

export class FieldSteering extends Blockly.FieldNumber {
  private dialListeners: Array<() => void> = [];
  private handleEl: SVGCircleElement | null = null;
  private needleEl: SVGLineElement | null = null;
  private readoutEl: HTMLDivElement | null = null;

  constructor(value: string | number = 0) {
    super(value, MIN, MAX, 1);
  }

  static override fromJson(options: Blockly.FieldNumberFromJsonConfig): FieldSteering {
    return new FieldSteering(options.value ?? 0);
  }

  /** Block label: «влево: -100» / «вправо: 100» / «прямо: 0». */
  protected override getText_(): string {
    return formatSteering(Number(this.getValue() ?? 0));
  }

  protected override showEditor_(): void {
    const block = this.getSourceBlock() as Blockly.BlockSvg | null;
    if (!block) return;

    const content = Blockly.DropDownDiv.getContentDiv();
    content.appendChild(this.buildEditor());
    Blockly.DropDownDiv.setColour(
      block.getColour(),
      (block.style?.colourTertiary as string) ?? block.getColour(),
    );
    Blockly.DropDownDiv.showPositionedByField(this, () => this.disposeEditor());
  }

  private buildEditor(): HTMLDivElement {
    const wrap = document.createElement('div');
    wrap.className = 'cjSteering';

    const size = (DIAL_R + PAD) * 2;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.classList.add('cjSteeringDial');

    const cx = size / 2;
    const cy = size / 2;

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('cx', String(cx));
    track.setAttribute('cy', String(cy));
    track.setAttribute('r', String(DIAL_R));
    track.setAttribute('fill', 'rgba(0,0,0,.18)');
    track.setAttribute('stroke', 'rgba(255,255,255,.55)');
    track.setAttribute('stroke-width', '2');
    svg.appendChild(track);

    const needle = document.createElementNS(SVG_NS, 'line');
    needle.setAttribute('x1', String(cx));
    needle.setAttribute('y1', String(cy));
    needle.setAttribute('stroke', '#fff');
    needle.setAttribute('stroke-width', '3');
    needle.setAttribute('stroke-linecap', 'round');
    svg.appendChild(needle);
    this.needleEl = needle;

    const handle = document.createElementNS(SVG_NS, 'circle');
    handle.setAttribute('r', String(HANDLE_R));
    handle.setAttribute('fill', '#fff');
    svg.appendChild(handle);
    this.handleEl = handle;

    const row = document.createElement('div');
    row.className = 'cjSteeringRow';

    const minus = this.stepButton('−', -STEP);
    const readout = document.createElement('div');
    readout.className = 'cjSteeringValue';
    this.readoutEl = readout;
    const plus = this.stepButton('+', STEP);

    row.append(minus, readout, plus);
    wrap.append(svg, row);

    this.bindDial(svg, cx, cy);
    this.paint();
    return wrap;
  }

  private stepButton(label: string, delta: number): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cjSteeringStep';
    btn.textContent = label;
    const onClick = () => {
      this.commit(Number(this.getValue() ?? 0) + delta);
    };
    btn.addEventListener('click', onClick);
    this.dialListeners.push(() => btn.removeEventListener('click', onClick));
    return btn;
  }

  private bindDial(svg: SVGSVGElement, cx: number, cy: number): void {
    let dragging = false;

    const valueAt = (event: PointerEvent): number => {
      const rect = svg.getBoundingClientRect();
      const dx = event.clientX - rect.left - cx;
      const dy = event.clientY - rect.top - cy;
      // Angle from straight up, positive to the right.
      const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      const limited = Math.max(-MAX_ANGLE_DEG, Math.min(MAX_ANGLE_DEG, deg));
      return Math.round((limited / MAX_ANGLE_DEG) * MAX);
    };

    const onDown = (event: PointerEvent) => {
      dragging = true;
      svg.setPointerCapture(event.pointerId);
      this.commit(valueAt(event));
      event.preventDefault();
      event.stopPropagation();
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      this.commit(valueAt(event));
      event.preventDefault();
    };
    const onUp = (event: PointerEvent) => {
      dragging = false;
      if (svg.hasPointerCapture(event.pointerId)) {
        svg.releasePointerCapture(event.pointerId);
      }
    };

    svg.addEventListener('pointerdown', onDown);
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerup', onUp);
    svg.addEventListener('pointercancel', onUp);
    this.dialListeners.push(() => {
      svg.removeEventListener('pointerdown', onDown);
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerup', onUp);
      svg.removeEventListener('pointercancel', onUp);
    });
  }

  private commit(next: number): void {
    const value = clamp(Math.round(next));
    if (value !== Number(this.getValue() ?? 0)) this.setValue(value);
    this.paint();
  }

  private paint(): void {
    const value = Number(this.getValue() ?? 0);
    const size = (DIAL_R + PAD) * 2;
    const cx = size / 2;
    const cy = size / 2;
    const angle = valueToAngleRad(value);
    const hx = cx + Math.sin(angle) * DIAL_R;
    const hy = cy - Math.cos(angle) * DIAL_R;

    this.handleEl?.setAttribute('cx', String(hx));
    this.handleEl?.setAttribute('cy', String(hy));
    this.needleEl?.setAttribute('x2', String(hx));
    this.needleEl?.setAttribute('y2', String(hy));
    if (this.readoutEl) this.readoutEl.textContent = formatSteering(value);
  }

  private disposeEditor(): void {
    this.dialListeners.forEach((off) => off());
    this.dialListeners = [];
    this.handleEl = null;
    this.needleEl = null;
    this.readoutEl = null;
  }
}

export const STEERING_FIELD_TYPE = 'field_steering';

/**
 * Idempotent registration: hot reload re-runs this module while Blockly's
 * registry still holds the old class, and a plain register() would throw.
 * GUARD: see SPEC-spike-3d-sim §6.3
 */
export function registerSteeringField(): void {
  Blockly.fieldRegistry.unregister(STEERING_FIELD_TYPE);
  Blockly.fieldRegistry.register(STEERING_FIELD_TYPE, FieldSteering);
}
