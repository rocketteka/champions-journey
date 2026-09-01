import type { ChallengeDef } from './challenges';
import { paintChessCell } from './mat';
import { GRID_CM } from './units';
import type { WorldState } from './world';

/**
 * Part 2 preview: top-down 2D arena (Part 3 upgrades to Three.js SPIKE model).
 * Robot is a simple yellow driving-base silhouette that follows world state.
 */
export class SpikeScene2D {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private challenge: ChallengeDef;
  private disposed = false;
  private host: HTMLElement;

  constructor(host: HTMLElement, challenge: ChallengeDef) {
    this.host = host;
    this.challenge = challenge;
    host.innerHTML = '';
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-label', 'SPIKE arena');
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.borderRadius = '0';
    host.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable');
    this.ctx = ctx;
    this.resize();
    window.addEventListener('resize', this.onResize);
  }

  applyChallenge(challenge: ChallengeDef): void {
    this.challenge = challenge;
  }

  sync(state: WorldState): void {
    if (this.disposed) return;
    this.resize();
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;
    const arena = this.challenge.arena;
    const scale = Math.min(w, h) / (arena * 2 + 40);
    const ox = w / 2;
    const oy = h / 2;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#dceee8';
    ctx.fillRect(0, 0, w, h);

    const g = GRID_CM;
    const n = Math.round(arena / g);
    for (let ix = -n; ix < n; ix++) {
      for (let iy = -n; iy < n; iy++) {
        paintChessCell(
          ctx,
          ox + ix * g * scale,
          oy - (iy + 1) * g * scale,
          g * scale,
          ix,
          iy,
        );
      }
    }

    // Border
    ctx.strokeStyle = '#2f6b00';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      ox - arena * scale,
      oy - arena * scale,
      arena * 2 * scale,
      arena * 2 * scale,
    );

    // Goal
    const goal = this.challenge.goal;
    ctx.beginPath();
    ctx.fillStyle = 'rgba(88,204,2,0.35)';
    ctx.arc(ox + goal.x * scale, oy - goal.y * scale, goal.r * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#46a302';
    ctx.stroke();

    // Walls
    ctx.fillStyle = '#c4a35a';
    ctx.strokeStyle = '#6b4f24';
    ctx.lineWidth = 1.5;
    for (const wall of this.challenge.walls || []) {
      const wx = ox + wall.x * scale;
      const wy = oy - (wall.y + wall.h) * scale;
      ctx.fillRect(wx, wy, wall.w * scale, wall.h * scale);
      ctx.strokeRect(wx, wy, wall.w * scale, wall.h * scale);
    }

    // Path
    if (state.path.length > 1) {
      ctx.beginPath();
      ctx.strokeStyle = '#2d7ff9';
      ctx.lineWidth = 2;
      state.path.forEach((p, i) => {
        const px = ox + p.x * scale;
        const py = oy - p.y * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    for (let i = 0; i < (this.challenge.stars || []).length; i++) {
      if (state.starTaken[i]) continue;
      const s = this.challenge.stars[i];
      paintPickupStar(ctx, ox + s.x * scale, oy - s.y * scale, 6.2 * scale);
    }

    // Robot (yellow base)
    const rx = ox + state.robot.x * scale;
    const ry = oy - state.robot.y * scale;
    const heading = (-state.robot.heading * Math.PI) / 180;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(heading);
    ctx.fillStyle = '#FFD100';
    ctx.strokeStyle = '#1a1d21';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-14 * scale, -10 * scale, 28 * scale, 20 * scale, 3 * scale);
    ctx.fill();
    ctx.stroke();
    // hub
    ctx.fillStyle = '#1a1d21';
    ctx.fillRect(-6 * scale, -6 * scale, 12 * scale, 12 * scale);
    // wheels
    ctx.fillStyle = '#222';
    ctx.fillRect(-8 * scale, -13 * scale, 12 * scale, 4 * scale);
    ctx.fillRect(-8 * scale, 9 * scale, 12 * scale, 4 * scale);
    // nose
    ctx.fillStyle = '#00c2a8';
    ctx.beginPath();
    ctx.arc(12 * scale, 0, 3 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.onResize);
    if (this.canvas.parentElement === this.host) this.host.removeChild(this.canvas);
  }

  private onResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const rect = this.host.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(200, rect.width || 320);
    const h = Math.max(200, rect.height || 320);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
  }
}

function paintPickupStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#FFC800';
  ctx.strokeStyle = '#E5A800';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
