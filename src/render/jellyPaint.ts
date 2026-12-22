// SG §4, §5.1–5.3: one painter for a jelly body, at rest or bent by its soft body.
// spec-note: SG §5.2 stacks gradients and strokes and lights the body from the top only. Real gummies (the §2 reference) let light through: a deeper rim, a
// bright core low in the body and a window reflected along the top. That surface comes from jellyTexture.ts; it keeps the §3 flavour roles.
import { FLAVOUR_KEYS, PALETTE } from './palette';
import { largestSquare } from '../core/gloops';
import { withAlpha } from './colour';
import { silhouetteContours } from './silhouette';
import { BLEED, TEXEL, createJellyTexture } from './jellyTexture';
import type { Offset, SoftBody } from './fx/softBody';

const INSET = 0.045; const CONVEX = 0.31; const CONCAVE = 0.15; const EDGE_STEP = 0.14; const CORNER_STEPS = 6;
/** Transparent margin round a cached body, in cells. The glow's blur is half a cell and fades out past that, so a smaller margin cut it off in a straight line. */
export const JELLY_PADDING = 0.7;

type Point = readonly [number, number];
interface Bubble { x: number; y: number; r: number }
/** Everything about a body's shape that does not depend on size or flavour, in cell units. */
export interface JellyShape { loops: Point[][]; bubbles: Bubble[]; left: number; top: number; right: number; bottom: number }

const shapes = new Map<string, JellyShape>();
export function jellyShape(cells: readonly number[]): JellyShape {
  const key = cells.join(','); const known = shapes.get(key); if (known) return known;
  const shape = buildShape(cells); if (shapes.size >= 256) shapes.delete(shapes.keys().next().value!); shapes.set(key, shape); return shape;
}

function buildShape(cells: readonly number[]): JellyShape {
  let left = 8; let top = 8; let right = 0; let bottom = 0;
  for (const cell of cells) { const row = Math.floor(cell / 8); const col = cell % 8; left = Math.min(left, col); top = Math.min(top, row); right = Math.max(right, col + 1); bottom = Math.max(bottom, row + 1); }
  const loops: Point[][] = [];
  for (const contour of silhouetteContours(cells, 1)) {
    const count = contour.length - 1; if (count < 4) continue;
    // Contours run clockwise, so the outside is always on the left of the walking direction.
    const inset = Array.from({ length: count }, (_, i) => { const before = contour[(i + count - 1) % count]!; const here = contour[i]!; const after = contour[i + 1]!; const inX = Math.sign(here[0] - before[0]); const inY = Math.sign(here[1] - before[1]); const outX = Math.sign(after[0] - here[0]); const outY = Math.sign(after[1] - here[1]); return { x: here[0] + (-inY - outY) * INSET, y: here[1] + (inX + outX) * INSET, inX, inY, outX, outY, convex: inX * outY - inY * outX > 0 }; });
    const points: Point[] = [];
    for (let i = 0; i < count; i += 1) {
      const from = inset[i]!; const to = inset[(i + 1) % count]!; const length = Math.hypot(to.x - from.x, to.y - from.y); const dx = from.outX; const dy = from.outY;
      const r0 = Math.min(from.convex ? CONVEX : CONCAVE, length / 2); const r1 = Math.min(to.convex ? CONVEX : CONCAVE, length / 2);
      const steps = Math.max(1, Math.ceil((length - r0 - r1) / EDGE_STEP)); for (let s = 0; s <= steps; s += 1) { const at = r0 + (length - r0 - r1) * s / steps; points.push([from.x + dx * at, from.y + dy * at]); }
      const next = to; const startX = to.x - dx * r1; const startY = to.y - dy * r1; const following = inset[(i + 2) % count]!; const nextLength = Math.hypot(following.x - to.x, following.y - to.y); const rOut = Math.min(r1, nextLength / 2); const endX = to.x + next.outX * rOut; const endY = to.y + next.outY * rOut;
      for (let s = 1; s < CORNER_STEPS; s += 1) { const t = s / CORNER_STEPS; const u = 1 - t; points.push([u * u * startX + 2 * u * t * to.x + t * t * endX, u * u * startY + 2 * u * t * to.y + t * t * endY]); }
    }
    loops.push(points);
  }
  // Tiny air bubbles, always in the same place for the same shape.
  const bubbles: Bubble[] = []; for (const cell of cells) { let seed = (cell * 2654435761 + cells.length * 40503) >>> 0; const next = (): number => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) >>> 0; seed = (seed ^ seed >>> 13) >>> 0; return seed / 4294967296; }; next(); const n = next() < 0.55 ? 2 : 1; for (let i = 0; i < n; i += 1) bubbles.push({ x: cell % 8 + 0.22 + next() * 0.56, y: Math.floor(cell / 8) + 0.42 + next() * 0.38, r: 0.018 + next() * 0.026 }); }
  const face = largestSquare(cells); const faceX = face.col + face.size / 2; const faceY = face.row + face.size / 2; const reach = Math.min(4, face.size) * 0.38;
  return { loops, bubbles: bubbles.filter((bubble) => Math.abs(bubble.x - faceX) > reach || Math.abs(bubble.y - faceY) > reach * 0.8), left, top, right, bottom };
}

const moved: Offset = { x: 0, y: 0 };
function trace(path: Path2D, points: readonly Point[], cell: number, body: SoftBody | undefined, closed: boolean): void {
  const count = points.length; let firstX = 0; let firstY = 0; let lastX = 0; let lastY = 0;
  for (let i = 0; i <= count; i += 1) {
    if (i === count && !closed) { path.lineTo(lastX, lastY); break; }
    const point = points[i % count]!; let x = point[0]; let y = point[1]; if (body) { body.sample(x, y, moved); x += moved.x; y += moved.y; } x *= cell; y *= cell;
    // Curves through the midpoints hide the individual samples of a bent outline.
    if (i === 0) { firstX = x; firstY = y; if (!closed) path.moveTo(x, y); } else { const midX = (lastX + x) / 2; const midY = (lastY + y) / 2; if (i === 1 && closed) { path.moveTo(midX, midY); firstX = midX; firstY = midY; } else path.quadraticCurveTo(lastX, lastY, midX, midY); }
    lastX = x; lastY = y;
    if (i === count) path.quadraticCurveTo(lastX, lastY, firstX, firstY);
  }
  if (closed) path.closePath();
}

export function jellyPath(shape: JellyShape, cell: number, body?: SoftBody): Path2D { const path = new Path2D(); for (const loop of shape.loops) trace(path, loop, cell, body, true); return path; }
interface Inks { light: string; base: string; dark: string; outline: string; glow: string }
export function jellyInks(flavour: number, muted: boolean): Inks {
  const midnight = PALETTE.theme.midnight; if (muted) return { light: PALETTE.ui.disabledText, base: PALETTE.ui.disabled, dark: midnight.well, outline: midnight.well, glow: PALETTE.ui.disabled };
  return PALETTE.flavour[FLAVOUR_KEYS[flavour - 1]!];
}

/** Contact shadow plus the coloured light a gummy throws on the tray. Blurred, so it is only ever drawn into a cache. */
export function paintJellyShadow(ctx: CanvasRenderingContext2D, shape: JellyShape, flavour: number, cell: number, muted: boolean): void {
  const path = jellyPath(shape, cell); const inks = jellyInks(flavour, muted);
  // Only the shadow is wanted, so the shape itself is drawn outside the canvas. Shadow offsets ignore the transform.
  const away = 4096; const unit = ctx.getTransform().a; ctx.save(); ctx.translate(-away / unit, 0); ctx.fillStyle = inks.dark;
  ctx.shadowOffsetX = away; ctx.shadowColor = withAlpha(inks.glow, muted ? 0 : 0.42); ctx.shadowBlur = cell * unit * 0.5; ctx.fill(path, 'evenodd');
  ctx.shadowColor = PALETTE.light.shadowDeep; ctx.shadowBlur = cell * unit * 0.16; ctx.shadowOffsetY = cell * unit * 0.075; ctx.fill(path, 'evenodd'); ctx.restore();
}

const textures = new Map<string, HTMLCanvasElement>();
function textureFor(shape: JellyShape, cells: readonly number[], flavour: number, muted: boolean): HTMLCanvasElement | undefined {
  const key = `${muted ? 0 : flavour}|${cells.join(',')}`; const known = textures.get(key); if (known) { textures.delete(key); textures.set(key, known); return known; }
  const made = createJellyTexture(cells, shape, jellyInks(flavour, muted), muted); if (!made) return undefined;
  if (textures.size >= 96) textures.delete(textures.keys().next().value!); textures.set(key, made); return made;
}

const cutTextures = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
/**
 * The same skin cut out along the outline, for bent bodies.
 * spec-note: WebKit pays for a clip path on every draw inside it: 120 clipped tiles take 20 to 40 times as long as free ones (iPhone simulator, December 2026). So nothing in the per-frame path clips to a gloop.
 */
function cutTextureFor(texture: HTMLCanvasElement, shape: JellyShape): HTMLCanvasElement {
  const known = cutTextures.get(texture); if (known) return known;
  const cut = document.createElement('canvas'); cut.width = texture.width; cut.height = texture.height; const ctx = cut.getContext('2d');
  if (ctx) { ctx.translate((BLEED - shape.left) * TEXEL, (BLEED - shape.top) * TEXEL); ctx.save(); ctx.clip(jellyPath(shape, TEXEL), 'evenodd'); ctx.drawImage(texture, (shape.left - BLEED) * TEXEL, (shape.top - BLEED) * TEXEL); ctx.restore(); }
  cutTextures.set(texture, cut); return cut;
}

const TILES = 3;
const corner: Offset = { x: 0, y: 0 }; const across: Offset = { x: 0, y: 0 }; const along: Offset = { x: 0, y: 0 };
/** Draws the lit surface bent by the soft body: small tiles, each placed by the displacement of its corners. The skin is already cut to the outline. */
function drawBentTexture(ctx: CanvasRenderingContext2D, texture: HTMLCanvasElement, shape: JellyShape, cells: readonly number[], cell: number, body: SoftBody): void {
  const step = 1 / TILES; const lap = 2 / TEXEL; /* Tiles start and end on whole texels: WebKit is many times slower with fractional source rectangles. */ const from = -1; const last = TILES;
  for (const index of cells) {
    const row = Math.floor(index / 8); const col = index % 8;
    // Tiles reach one step past the cell where there is no neighbour, so the bleed follows the bent rim.
    const up = cells.includes(index - 8) ? 0 : from; const down = cells.includes(index + 8) ? last - 1 : last; const west = col > 0 && cells.includes(index - 1) ? 0 : from; const east = col < 7 && cells.includes(index + 1) ? last - 1 : last;
    for (let j = up; j <= down; j += 1) for (let i = west; i <= east; i += 1) {
      const x = col + i * step; const y = row + j * step; body.sample(x, y, corner); body.sample(x + step, y, across); body.sample(x, y + step, along);
      const a = 1 + (across.x - corner.x) * TILES; const b = (across.y - corner.y) * TILES; const c = (along.x - corner.x) * TILES; const d = 1 + (along.y - corner.y) * TILES;
      const x0 = Math.max(shape.left - BLEED, x - lap); const y0 = Math.max(shape.top - BLEED, y - lap); const x1 = Math.min(shape.right + BLEED, x + step + lap); const y1 = Math.min(shape.bottom + BLEED, y + step + lap); if (x1 <= x0 || y1 <= y0) continue;
      ctx.save(); ctx.transform(a, b, c, d, (x + corner.x) * cell, (y + corner.y) * cell);
      ctx.drawImage(texture, Math.round((x0 - shape.left + BLEED) * TEXEL), Math.round((y0 - shape.top + BLEED) * TEXEL), Math.round((x1 - x0) * TEXEL), Math.round((y1 - y0) * TEXEL), (x0 - x) * cell, (y0 - y) * cell, (x1 - x0) * cell, (y1 - y0) * cell); ctx.restore();
    }
  }
}

export function paintJelly(ctx: CanvasRenderingContext2D, shape: JellyShape, cells: readonly number[], flavour: number, cell: number, muted: boolean, body?: SoftBody, pattern?: (path: Path2D) => void): void {
  const { light, base, dark, outline } = jellyInks(flavour, muted); const path = jellyPath(shape, cell, body); const texture = textureFor(shape, cells, flavour, muted);
  ctx.fillStyle = base; ctx.fill(path, 'evenodd');
  if (texture && body) drawBentTexture(ctx, cutTextureFor(texture, shape), shape, cells, cell, body);
  else if (texture) { ctx.save(); ctx.clip(path, 'evenodd'); ctx.drawImage(texture, (shape.left - BLEED) * cell, (shape.top - BLEED) * cell, texture.width / TEXEL * cell, texture.height / TEXEL * cell); ctx.restore(); }
  if (body?.dent) paintPress(ctx, path, body, cell, light, dark);
  if (!muted) paintBubbles(ctx, shape, cell, light, dark, body);
  pattern?.(path);
  ctx.lineJoin = 'round'; ctx.lineWidth = cell * 0.045; ctx.strokeStyle = outline; ctx.stroke(path);
}
function paintBubbles(ctx: CanvasRenderingContext2D, shape: JellyShape, cell: number, light: string, dark: string, body: SoftBody | undefined): void {
  for (const bubble of shape.bubbles) {
    // Bubbles sit deeper than the surface, so they lag a little when it moves.
    let x = bubble.x; let y = bubble.y; if (body) { body.sample(x, y, moved); x += moved.x * 0.7; y += moved.y * 0.7; } const r = Math.max(0.7, bubble.r * cell);
    ctx.fillStyle = withAlpha(dark, 0.22); ctx.beginPath(); ctx.arc(x * cell, y * cell, r * 1.12, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = withAlpha(light, 0.62); ctx.beginPath(); ctx.arc(x * cell + r * 0.12, y * cell + r * 0.18, r * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = withAlpha(PALETTE.light.specular, 0.8); ctx.beginPath(); ctx.arc(x * cell - r * 0.34, y * cell - r * 0.36, r * 0.3, 0, Math.PI * 2); ctx.fill();
  }
}

/** What is left of a body that is being eaten away: the outline of the cells that remain, filled with the surface of the whole body. */
export function paintJellyRemains(ctx: CanvasRenderingContext2D, whole: JellyShape, wholeCells: readonly number[], left: readonly number[], flavour: number, cell: number, body: SoftBody): void {
  const { base, dark, outline } = jellyInks(flavour, false); const path = jellyPath(jellyShape(left), cell, body); const texture = textureFor(whole, wholeCells, flavour, false);
  ctx.fillStyle = base; ctx.fill(path, 'evenodd');
  // The skin fills the outline as a pattern: it moves with the middle of the body, and the rim around it bends.
  const pattern = texture ? ctx.createPattern(texture, 'no-repeat') : null;
  if (pattern) { body.sample((whole.left + whole.right) / 2, (whole.top + whole.bottom) / 2, moved); const scale = cell / TEXEL; pattern.setTransform({ a: scale, b: 0, c: 0, d: scale, e: (whole.left - BLEED + moved.x) * cell, f: (whole.top - BLEED + moved.y) * cell }); ctx.fillStyle = pattern; ctx.fill(path, 'evenodd'); }
  // A fresh cut has a deep edge too. The stroke is narrow enough to stay under the outline on the outside.
  ctx.lineJoin = 'round'; ctx.strokeStyle = withAlpha(dark, 0.45); ctx.lineWidth = cell * 0.11; ctx.stroke(path);
  ctx.lineJoin = 'round'; ctx.lineWidth = cell * 0.045; ctx.strokeStyle = outline; ctx.stroke(path);
}

/** A bell curve, so the dent has no visible edge. */
const DENT = [[0, 0.72], [0.2, 0.62], [0.4, 0.4], [0.6, 0.18], [0.8, 0.05], [1, 0]] as const;
/** The dent under a finger: shaded where the jelly dips, bright where it wells up round it. */
function paintPress(ctx: CanvasRenderingContext2D, path: Path2D, body: SoftBody, cell: number, light: string, dark: string): void {
  const hold = body.dent; if (!hold) return; const x = (hold.x + hold.pullX) * cell; const y = (hold.y + hold.pullY) * cell; const r = cell * 0.95; const k = hold.strength;
  // The jelly wells up round the finger, brightest on the lower lip where the slope faces the light coming out.
  const lipY = y + cell * 0.2; const lip = ctx.createRadialGradient(x, lipY, cell * 0.3, x, lipY, r); lip.addColorStop(0, withAlpha(light, 0)); lip.addColorStop(0.32, withAlpha(light, 0.42 * k)); lip.addColorStop(0.62, withAlpha(light, 0.14 * k)); lip.addColorStop(1, withAlpha(light, 0)); ctx.fillStyle = lip; ctx.fill(path, 'evenodd');
  const dent = ctx.createRadialGradient(x, y - cell * 0.12, 0, x, y, cell * 0.66); for (const [at, alpha] of DENT) dent.addColorStop(at, withAlpha(dark, alpha * k)); ctx.fillStyle = dent; ctx.fill(path, 'evenodd');
}
