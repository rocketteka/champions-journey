/** Chess-style floor: high-contrast squares so kids can see orientation. */

export const MAT_LIGHT = '#f3e6c4';
export const MAT_DARK = '#5e8a3a';
export const MAT_LINE = '#3d5c24';

export function paintChessCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  ix: number,
  iy: number,
): void {
  const light = (ix + iy) % 2 === 0;
  ctx.fillStyle = light ? MAT_LIGHT : MAT_DARK;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = MAT_LINE;
  ctx.lineWidth = Math.max(1, size * 0.03);
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

/** Full-board canvas used as the 3D floor texture. */
export function makeChessboardCanvas(squares: number, cell = 128): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = squares * cell;
  canvas.height = squares * cell;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  for (let iy = 0; iy < squares; iy++) {
    for (let ix = 0; ix < squares; ix++) {
      paintChessCell(ctx, ix * cell, iy * cell, cell, ix, iy);
    }
  }
  return canvas;
}
