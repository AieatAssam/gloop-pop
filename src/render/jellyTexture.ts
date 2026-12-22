// SG §1, §2, §5.2: the lit surface of a jelly body, computed once per shape and flavour and then bent with the soft body.
import { hexToRgba } from './colour';
import { silhouetteContours } from './silhouette';

/** Texture pixels per cell. The shading is soft, so it scales up cleanly on a 3x screen. */
export const TEXEL = 42;
/** Cells of shading painted past the outline, so a bent outline never shows an empty edge. */
export const BLEED = 13 / TEXEL;
const INSET = 0.045; const ROUND = 0.52; const SHARPNESS = 8.5;

export interface JellyColours { light: string; base: string; dark: string; glow: string }
interface Segment { x0: number; y0: number; x1: number; y1: number }

/** Distance in cells from a point to the outline, blended so corners turn smoothly. Negative outside. */
export function outlineDistance(segments: readonly Segment[], inside: boolean, x: number, y: number): number {
  let nearest = Infinity; let sum = 0;
  for (const s of segments) { const cx = x < s.x0 ? s.x0 : x > s.x1 ? s.x1 : x; const cy = y < s.y0 ? s.y0 : y > s.y1 ? s.y1 : y; const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2); if (d < nearest) nearest = d; if (d < 1.1) sum += Math.exp(-SHARPNESS * d); }
  if (!inside) return -nearest;
  return sum > 0 ? Math.min(nearest, -Math.log(sum) / SHARPNESS) : nearest;
}
export function outlineSegments(cells: readonly number[]): Segment[] {
  const result: Segment[] = [];
  for (const contour of silhouetteContours(cells, 1)) for (let i = 0; i + 1 < contour.length; i += 1) { const a = contour[i]!; const b = contour[i + 1]!; const inX = -Math.sign(b[1] - a[1]) * INSET; const inY = Math.sign(b[0] - a[0]) * INSET; result.push({ x0: Math.min(a[0], b[0]) + inX, y0: Math.min(a[1], b[1]) + inY, x1: Math.max(a[0], b[0]) + inX, y1: Math.max(a[1], b[1]) + inY }); }
  return result;
}

const channels = (hex: string): [number, number, number] => { const parts = hexToRgba(hex).match(/[\d.]+/g)!; return [Number(parts[0]), Number(parts[1]), Number(parts[2])]; };
/** Smoothstep from a to b; a may be larger than b for a falling edge. */
const smooth = (a: number, b: number, v: number): number => { const raw = (v - a) / (b - a); const t = raw < 0 ? 0 : raw > 1 ? 1 : raw; return t * t * (3 - 2 * t); };

export function createJellyTexture(cells: readonly number[], box: { left: number; top: number; right: number; bottom: number }, colours: JellyColours, muted: boolean): HTMLCanvasElement | undefined {
  const width = Math.ceil((box.right - box.left + BLEED * 2) * TEXEL); const height = Math.ceil((box.bottom - box.top + BLEED * 2) * TEXEL);
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; const ctx = canvas.getContext('2d'); if (!ctx || typeof ctx.createImageData !== 'function') return undefined;
  const image = ctx.createImageData(width, height); const data = image.data; const filled = new Set(cells); const segments = outlineSegments(cells);
  const depth = new Float32Array(width * height);
  for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) {
    const x = box.left - BLEED + (i + 0.5) / TEXEL; const y = box.top - BLEED + (j + 0.5) / TEXEL; const col = Math.floor(x); const row = Math.floor(y);
    depth[j * width + i] = outlineDistance(segments, col >= 0 && col < 8 && filled.has(row * 8 + col), x, y);
  }
  const light = channels(colours.light); const base = channels(colours.base); const dark = channels(colours.dark); const glow = channels(colours.glow);
  const spanY = box.bottom - box.top; const spanX = box.right - box.left; const midX = (box.left + box.right) / 2 + spanX * 0.04; const lowY = box.top + spanY * 0.7;
  const coreX = Math.max(0.62, spanX * 0.52); const coreY = Math.max(0.55, spanY * 0.46); const shine = muted ? 0.3 : 1;
  for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) {
    const at = j * width + i; const d = depth[at]!; const l = depth[i > 0 ? at - 1 : at]!; const r = depth[i < width - 1 ? at + 1 : at]!; const u = depth[j > 0 ? at - width : at]!; const b = depth[j < height - 1 ? at + width : at]!;
    let gx = (r - l) * TEXEL / 2; let gy = (b - u) * TEXEL / 2; const steep = Math.hypot(gx, gy); if (steep > 1) { gx /= steep; gy /= steep; }
    // A pillow: steep at the rim, almost flat on top.
    const t = d <= 0 ? 0 : d >= ROUND ? 1 : d / ROUND; const tilt = (1 - t) ** 1.35 * 0.94; const nx = -gx * tilt; const ny = -gy * tilt; const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    const x = box.left - BLEED + (i + 0.5) / TEXEL; const y = box.top - BLEED + (j + 0.5) / TEXEL; const down = (y - box.top) / spanY;
    // Rim and shadow side: light crosses more jelly there, so the colour deepens.
    const rim = smooth(0.34, 0, d); const deep = Math.min(0.92, 0.6 * rim * (0.72 + 0.4 * Math.max(0, -ny * 0.6 - nx * 0.3)) + 0.2 * smooth(0.15, 0.6, down) * (1 - smooth(0.62, 1, down)));
    // Light that came in at the top leaves through the lower slopes and the core.
    const core = Math.exp(-(((x - midX) / coreX) ** 2) - ((y - lowY) / coreY) ** 2); const leave = Math.max(0, ny * 0.95 + nx * 0.28) * smooth(0, 0.13, d) * smooth(0.52, 0.2, d); const lit = Math.min(1, (0.46 * core * smooth(0.04, 0.4, d) + 0.98 * leave) * (muted ? 0.35 : 1));
    // A window reflected in the wet surface: it bends round the corners because the normals do.
    const mx = 2 * nz * nx; const my = 2 * nz * ny; const pane = smooth(-0.99, -0.9, my) * smooth(-0.5, -0.66, my) * smooth(0.42, 0.06, Math.abs(mx)) * smooth(0.05, 0.1, d);
    // The reflection is strongest on the left, thins out along the edge and ends in a separate small glint.
    const along = (x - box.left) / spanX; const run = smooth(0.02, 0.2, along) * smooth(0.8, 0.5, along); const glint = smooth(0.09, 0.03, Math.abs((along - 0.865) * Math.min(spanX, 1.8))); const shape = (0.13 + 0.87 * Math.max(run, glint * 0.9)) * (0.3 + 0.7 * smooth(-0.55, -0.9, my));
    // The tray's cells show faintly through the jelly.
    const seam = Math.max(smooth(0.09, 0.02, Math.abs(x - Math.round(x))), smooth(0.09, 0.02, Math.abs(y - Math.round(y)))) * smooth(0.3, 0.48, d) * 0.085;
    const sheen = smooth(-0.05, -0.75, my) * 0.24 * smooth(0.02, 0.12, d); const kick = smooth(0.7, 0.86, mx) * smooth(0.1, 0.35, my) * smooth(0.06, 0.12, d) * 0.4; const wet = Math.min(1, (pane * 0.95 * shape + sheen + kick) * shine);
    for (let c = 0; c < 3; c += 1) { let v = base[c]! + (dark[c]! - base[c]!) * Math.min(0.95, deep + seam); const out = core > leave ? light[c]! : light[c]! * 0.8 + glow[c]! * 0.2; v += (out - v) * lit; v += (255 - v) * wet; data[at * 4 + c] = v; }
    data[at * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0); return canvas;
}
