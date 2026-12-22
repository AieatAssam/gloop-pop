// SG §4, §5.1–5.3, §7.2: cached glossy jelly bodies with live faces and toppers.
import { ART_DENSITY } from './density';
import { FLAVOUR_KEYS, PALETTE } from './palette';
import { mix, withAlpha } from './colour';
import { burstFrame, type BurstGloop } from './fx/burstGloops';
import { JELLY_PADDING, jellyInks, jellyPath, jellyShape, paintJelly, paintJellyRemains, paintJellyShadow, type JellyShape } from './jellyPaint';
import type { Offset, SoftBody } from './fx/softBody';
import { faceBoxFor } from './face';
import { largestSquare } from '../core/gloops';
import type { Gloop } from '../core/types';
import { getEquippedSkin } from './themes';

const bodySprites = new Map<string, HTMLCanvasElement>();
let colourBlindPatterns = false;
export function setColourBlindPatterns(enabled: boolean): void { if (colourBlindPatterns !== enabled) { colourBlindPatterns = enabled; while (bodySprites.size) dropOldestBody(); } }

const FACE_REACH = 0.3;
const placed: Offset = { x: 0, y: 0 }; const beside: Offset = { x: 0, y: 0 }; const below: Offset = { x: 0, y: 0 };
/** Moves the origin to a point of the jelly and bends the axes with it, so a face or topper is squashed like the body around it. */
function rideJelly(context: CanvasRenderingContext2D, body: SoftBody, cell: number, x: number, y: number): void {
  body.sample(x, y, placed); body.sample(x + FACE_REACH, y, beside); body.sample(x, y + FACE_REACH, below); const right = { x: beside.x, y: beside.y }; const down = { x: below.x, y: below.y };
  body.sample(x - FACE_REACH, y, beside); body.sample(x, y - FACE_REACH, below); const span = FACE_REACH * 2;
  context.translate((x + placed.x) * cell, (y + placed.y) * cell); context.transform(1 + (right.x - beside.x) / span, (right.y - beside.y) / span, (down.x - below.x) / span, 1 + (down.y - below.y) / span, 0, 0); context.translate(-x * cell, -y * cell);
}

export function drawGloop(context: CanvasRenderingContext2D, gloop: Gloop, cell: number, ox: number, oy: number, elapsed: number, expression = 'idle', alpha = 1, muted = false, body?: SoftBody, crowned = true): void {
  const shape = jellyShape(gloop.cells); const bent = body?.awake ? body : undefined; const padding = cell * JELLY_PADDING;
  const sprite = bodySprite(gloop, shape, cell, muted, bent ? 'shadow' : 'body');
  context.save(); context.translate(ox, oy); context.globalAlpha *= alpha;
  // The shadow follows about half of the way, so a body that leans looks lifted.
  let shadowX = 0; let shadowY = 0; if (bent) { bent.sample((shape.left + shape.right) / 2, (shape.top + shape.bottom) / 2, placed); shadowX = placed.x * cell * 0.6; shadowY = placed.y * cell * 0.6; }
  context.drawImage(sprite, shape.left * cell - padding + shadowX, shape.top * cell - padding + shadowY, sprite.width / SPRITE_DPR, sprite.height / SPRITE_DPR);
  if (bent) paintJelly(context, shape, gloop.cells, gloop.flavour, cell, muted, bent, colourBlindPatterns ? patternFor(context, gloop, cell, muted) : undefined);
  const box = faceBoxFor(gloop, cell);
  context.save(); if (bent) rideJelly(context, bent, cell, box.x / cell, box.y / cell);
  drawFace(context, gloop, cell, elapsed, expression, ox, oy); context.restore();
  if (crowned) drawCrown(context, gloop, cell, elapsed, bent);
  context.save(); if (bent) rideJelly(context, bent, cell, box.x / cell, box.y / cell); drawAccessory(context, gloop, cell, elapsed); context.restore();
  context.restore();
}

function drawCrown(context: CanvasRenderingContext2D, gloop: Gloop, cell: number, elapsed: number, body: SoftBody | undefined, taken?: (cell: number) => boolean): void { const crown = topperSpot(gloop); if (!crown) return; context.save(); if (body) rideJelly(context, body, cell, crown.x, crown.y);
  // Under a neighbour there is no room for a topper: a sliver of it would only look like a crumb.
  const above = Math.floor(crown.y - 1) * 8 + Math.floor(crown.x); if (above >= 0 && taken?.(above)) { context.restore(); return; }
  drawTopper(context, gloop, cell, elapsed, crown); context.restore(); }
/** The topper alone, for a board that draws every topper above every body. */
export function drawGloopTopper(context: CanvasRenderingContext2D, gloop: Gloop, cell: number, ox: number, oy: number, elapsed: number, body?: SoftBody, taken?: (cell: number) => boolean): void { context.save(); context.translate(ox, oy); drawCrown(context, gloop, cell, elapsed, body?.awake ? body : undefined, taken); context.restore(); }

const SPRITE_DPR = ART_DENSITY;
/** spec-note: The body cache is bounded by pixels, not only by count. Bodies at 3x hold 2.25 times the pixels, and iOS stops giving a page canvases when it holds too many. 14 M px is 56 MB, several full boards. */
export const MAX_BODY_SPRITE_PIXELS = 14_000_000; let bodySpritePixels = 0;
export function bodySpriteStats(): { count: number; pixels: number } { return { count: bodySprites.size, pixels: bodySpritePixels }; }
function dropOldestBody(): void {
  const oldest = bodySprites.entries().next().value; if (!oldest) return; const [key, sprite] = oldest; bodySprites.delete(key); bodySpritePixels -= sprite.width * sprite.height;
  // An empty canvas gives its memory back at once instead of at the next garbage collection.
  sprite.width = 0; sprite.height = 0;
}
function bodySprite(gloop: Gloop, shape: JellyShape, cell: number, muted: boolean, layer: 'body' | 'shadow'): HTMLCanvasElement {
  const key = `${layer}|${gloop.flavour}|${cell}|${colourBlindPatterns ? 1 : 0}|${muted ? 1 : 0}|${gloop.cells.join(',')}`;
  const known = bodySprites.get(key); if (known) { bodySprites.delete(key); bodySprites.set(key, known); return known; }
  const padding = cell * JELLY_PADDING; const sprite = document.createElement('canvas'); sprite.width = Math.ceil(((shape.right - shape.left) * cell + padding * 2) * SPRITE_DPR); sprite.height = Math.ceil(((shape.bottom - shape.top) * cell + padding * 2) * SPRITE_DPR);
  const ctx = sprite.getContext('2d'); if (!ctx) return sprite; ctx.scale(SPRITE_DPR, SPRITE_DPR); ctx.translate(padding - shape.left * cell, padding - shape.top * cell);
  paintJellyShadow(ctx, shape, gloop.flavour, cell, muted);
  if (layer === 'body') paintJelly(ctx, shape, gloop.cells, gloop.flavour, cell, muted, undefined, colourBlindPatterns ? patternFor(ctx, gloop, cell, muted) : undefined);
  const pixels = sprite.width * sprite.height; while (bodySprites.size > 0 && (bodySprites.size >= 160 || bodySpritePixels + pixels > MAX_BODY_SPRITE_PIXELS)) dropOldestBody(); bodySpritePixels += pixels; bodySprites.set(key, sprite); return sprite;
}
function patternFor(ctx: CanvasRenderingContext2D, gloop: Gloop, cell: number, muted: boolean): (path: Path2D) => void { const rows = gloop.cells.map((i) => Math.floor(i / 8)); const cols = gloop.cells.map((i) => i % 8); return (path) => drawColourPattern(ctx, gloop, cell, Math.min(...rows), Math.min(...cols), path, mix(jellyInks(gloop.flavour, muted).dark, PALETTE.face.ink, 0.25)); }

function drawColourPattern(ctx: CanvasRenderingContext2D, gloop: Gloop, cell: number, minRow: number, minCol: number, path: Path2D, colour: string): void {
  ctx.save(); ctx.clip(path, 'evenodd'); ctx.strokeStyle = withAlpha(colour, 0.45); ctx.fillStyle = withAlpha(colour, 0.45); ctx.lineWidth = cell * 0.05;
  for (const index of gloop.cells) {
    const row = Math.floor(index / 8); const col = index % 8; const x = col * cell; const y = row * cell;
    if (gloop.flavour === 1) for (const dx of [0.3, 0.7]) for (const dy of [0.3, 0.7]) { ctx.beginPath(); ctx.arc(x + dx * cell, y + dy * cell, cell * 0.06, 0, Math.PI * 2); ctx.fill(); }
    else if (gloop.flavour === 2) for (const dy of [0.33, 0.66]) ctx.fillRect(x, y + (dy - 0.04) * cell, cell, cell * 0.08);
    else if (gloop.flavour === 4) for (const offset of [-0.25, 0.25]) { ctx.beginPath(); ctx.moveTo(x + cell * (0.15 + offset), y + cell * 0.85); ctx.lineTo(x + cell * (0.85 + offset), y + cell * 0.15); ctx.stroke(); }
    else if (gloop.flavour === 5) { ctx.beginPath(); ctx.arc(x + cell * 0.5, y + cell * 0.5, cell * 0.18, 0, Math.PI * 2); ctx.stroke(); }
    else if (gloop.flavour === 6) { ctx.beginPath(); ctx.moveTo(x, y + cell * 0.5); for (let step = 1; step <= 6; step += 1) ctx.lineTo(x + cell * step / 6, y + cell * (0.5 + (step % 2 ? -0.12 : 0.12))); ctx.stroke(); }
    else if (gloop.flavour === 7) for (const [dx, dy] of [[0.3, 0.3], [0.7, 0.7]] as const) { ctx.beginPath(); ctx.moveTo(x + cell * (dx - 0.09), y + cell * dy); ctx.lineTo(x + cell * (dx + 0.09), y + cell * dy); ctx.moveTo(x + cell * dx, y + cell * (dy - 0.09)); ctx.lineTo(x + cell * dx, y + cell * (dy + 0.09)); ctx.stroke(); }
  }
  void minRow; void minCol; ctx.restore();
}

/** A gloop on its way out (SG §9.4): whole until its first cell bursts, then whatever is left of it, with one face to the end. */
export function drawBurstGloop(context: CanvasRenderingContext2D, item: BurstGloop, cell: number, ox: number, oy: number, elapsed: number, now: number, flash = 0): void {
  drawBurstBody(context, item, cell, ox, oy, elapsed, now); if (flash <= 0 || !item.lineCells.length) return;
  // The line lights up in the shape of the jelly.
  context.save(); context.translate(ox, oy); context.globalCompositeOperation = 'lighter'; context.globalAlpha = flash; context.fillStyle = PALETTE.light.flash; context.fill(jellyPath(jellyShape(item.lineCells), cell, item.body), 'evenodd'); context.restore();
}
function drawBurstBody(context: CanvasRenderingContext2D, item: BurstGloop, cell: number, ox: number, oy: number, elapsed: number, now: number): void {
  const { gloop, body } = item; const frame = burstFrame(item, now); if (frame.left.length === gloop.cells.length) { drawGloop(context, frame.square ? { ...gloop, largestSquare: frame.square } : gloop, cell, ox, oy, elapsed, 'popping', frame.alpha, false, body, item.reduced); if (!item.reduced) drawGloopTopper(context, gloop, cell, ox, oy, elapsed, body); return; }
  context.save(); context.translate(ox, oy);
  if (frame.left.length) {
    paintJellyRemains(context, jellyShape(gloop.cells), gloop.cells, frame.left, gloop.flavour, cell, body);
    if (frame.square) { const wearer: Gloop = { ...gloop, largestSquare: frame.square }; const box = faceBoxFor(wearer, cell); context.save(); rideJelly(context, body, cell, box.x / cell, box.y / cell); drawFace(context, wearer, cell, elapsed, 'popping', ox, oy); context.restore(); }
  }
  // Threads of jelly between a torn-off cell and what is left, thinner every frame.
  context.fillStyle = PALETTE.flavour[FLAVOUR_KEYS[gloop.flavour - 1]!].base; context.strokeStyle = PALETTE.flavour[FLAVOUR_KEYS[gloop.flavour - 1]!].outline; context.lineWidth = cell * 0.04;
  for (const blob of frame.blobs) for (const [dc, dr] of NECKS) {
    const col = blob.cell % 8 + dc; const next = blob.cell + dc + dr * 8; if (col < 0 || col > 7 || !gloop.cells.includes(next)) continue; if (!frame.left.includes(next)) continue; /* Threads run only to the body: threads between drops would draw a lattice. */
    const hold = Math.min(1, blob.scale); const thread = (hold - 0.42) / 0.5; if (thread <= 0.04) continue; /* Thin threads snap. */ const wide = cell * 0.5 * thread ** 1.5; const x = (blob.cell % 8 + 0.5) * cell; const y = (Math.floor(blob.cell / 8) + 0.5) * cell; const from = cell * 0.3 * blob.scale; const to = cell * 0.62; const root = cell * 0.36 * Math.sqrt(thread);
    context.beginPath(); context.moveTo(x + dc * from - dr * root, y + dr * from - dc * root); context.quadraticCurveTo(x + dc * (from + to) / 2 - dr * wide * 0.3, y + dr * (from + to) / 2 - dc * wide * 0.3, x + dc * to - dr * root, y + dr * to - dc * root); context.lineTo(x + dc * to + dr * root, y + dr * to + dc * root); context.quadraticCurveTo(x + dc * (from + to) / 2 + dr * wide * 0.3, y + dr * (from + to) / 2 + dc * wide * 0.3, x + dc * from + dr * root, y + dr * from + dc * root); context.fill();
  }
  for (const blob of frame.blobs) {
    const x = blob.cell % 8 + 0.5 + blob.driftX; const y = Math.floor(blob.cell / 8) + 0.5 + blob.driftY; const size = blob.scale; if (size <= 0.02) continue;
    context.save(); context.translate(x * cell, y * cell); context.scale(size, size); const single: Gloop = { flavour: gloop.flavour, cells: SINGLE, bfs: SINGLE, largestSquare: SINGLE_SQUARE }; const sprite = bodySprite(single, jellyShape(SINGLE), cell, false, 'body'); const edge = cell * (0.5 + JELLY_PADDING);
if (blob.cell === frame.faceCell) context.drawImage(sprite, -edge, -edge, sprite.width / SPRITE_DPR, sprite.height / SPRITE_DPR); else drawDrop(context, gloop.flavour, cell, blob.age, blob.driftX, blob.driftY); if (blob.cell === frame.faceCell) { context.translate(-cell / 2, -cell / 2); drawFace(context, single, cell, elapsed, 'popping'); } context.restore();
  }
  context.restore();
}
/** A torn-off bit of jelly: square while it is fresh, a stretched round drop a moment later. */
function drawDrop(context: CanvasRenderingContext2D, flavour: number, cell: number, age: number, driftX: number, driftY: number): void {
  const inks = PALETTE.flavour[FLAVOUR_KEYS[flavour - 1]!]; const half = cell * 0.46; const corner = half * (0.62 + 0.38 * Math.min(1, age * 2.5)); const stretch = 1 + 0.35 * age;
  context.save(); if (driftX || driftY) { const angle = Math.atan2(driftY, driftX); context.rotate(angle); context.scale(stretch, 1 / stretch); context.rotate(-angle); }
  context.fillStyle = inks.base; context.beginPath(); context.roundRect(-half, -half, half * 2, half * 2, corner); context.fill();
  context.fillStyle = inks.light; context.globalAlpha *= 0.55; context.beginPath(); context.ellipse(0, half * 0.42, half * 0.62, half * 0.34, 0, 0, Math.PI * 2); context.fill(); context.globalAlpha /= 0.55;
  context.strokeStyle = inks.outline; context.lineWidth = cell * 0.05; context.beginPath(); context.roundRect(-half, -half, half * 2, half * 2, corner); context.stroke();
  context.fillStyle = PALETTE.light.specular; context.beginPath(); context.ellipse(-half * 0.24, -half * 0.5, half * 0.36, half * 0.15, -0.25, 0, Math.PI * 2); context.fill(); context.restore();
}
const NECKS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const SINGLE = [0]; const SINGLE_SQUARE = { row: 0, col: 0, size: 1 };

export function drawPiece(context: CanvasRenderingContext2D, flavour: number, cells: readonly (readonly [number, number])[], cell: number, x: number, y: number, elapsed: number, expression = 'idle', alpha = 1, muted = false, body?: SoftBody): void {
  // A placed piece whose every cell is removed by the same move has an empty visible shape: draw nothing (empty bounds are non-finite).
  if (!cells.length || !Number.isFinite(cell) || !Number.isFinite(x) || !Number.isFinite(y)) return;
  let shape = pieceShapes.get(cells); if (!shape) { shape = pieceShape(cells); pieceShapes.set(cells, shape); }
  const gloop: Gloop = { flavour: flavour as Gloop['flavour'], cells: shape.cells, bfs: [], largestSquare: shape.square };
  drawGloop(context, gloop, cell, x + shape.minCol * cell, y + shape.minRow * cell, elapsed, expression, alpha, muted, body);
}

interface PieceShape { cells: number[]; square: Gloop['largestSquare']; minRow: number; minCol: number }
const pieceShapes = new WeakMap<readonly (readonly [number, number])[], PieceShape>();
/** Board indexes from the shape's own top-left, and the square its face sits on (SG §6.1). A merged body can reach left of or above the placed piece, so offsets may be negative. */
export function pieceShape(cells: readonly (readonly [number, number])[]): PieceShape {
  const minRow = Math.min(...cells.map(([row]) => row)); const minCol = Math.min(...cells.map(([, col]) => col));
  const indexes = cells.map(([row, col]) => (row - minRow) * 8 + col - minCol);
  return { cells: indexes, square: largestSquare(indexes), minRow, minCol };
}

// SG §6.5: every gloop watches the finger that is on the screen, and glances around when there is none.
let gazeX = 0; let gazeY = 0; let gazeWeight = 0;
/** Point to look at, in the same pixels the gloops are drawn in. Weight 0 lets the eyes wander. */
export function setGaze(x: number, y: number, weight: number): void { gazeX = x; gazeY = y; gazeWeight = weight; }
function glance(slot: number): readonly [number, number] { const roll = Math.abs(Math.sin(slot * 127.1) * 43758.5453) % 1; if (roll < 0.5) return [0, 0]; const angle = roll * 97; return [Math.cos(angle), Math.sin(angle) * 0.6]; }

function drawFace(ctx: CanvasRenderingContext2D, gloop: Gloop, cell: number, elapsed: number, expression: string, ox = 0, oy = 0): void {
  const box = faceBoxFor(gloop, cell); const seed = gloop.cells[0] ?? 0; const flavour = gloop.flavour;
  // spec-note: a one-cell-wide face is drawn 18% larger than SG §6.1, because at phone size the eyes were 3 px wide.
  const f = box.size * (gloop.largestSquare.size === 1 ? 1.18 : 1); ctx.save(); ctx.translate(box.x, box.y + (gloop.largestSquare.size === 1 ? cell * 0.085 : 0)); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const ink = PALETTE.face.ink; const skin = getEquippedSkin(); const blinkPhase = (elapsed + seed * 83) % 4300;
  const lids = expression === 'idle' && blinkPhase > 4130 ? Math.abs((blinkPhase - 4215) / 85) : 1;
  const lookAt = elapsed + seed * 977; const slot = Math.floor(lookAt / 2600); const turn = Math.min(1, lookAt % 2600 / 170); const ease = turn * turn * (3 - 2 * turn); const from = glance(slot + seed * 7 - 1); const to = glance(slot + seed * 7);
  const wanderX = from[0] + (to[0] - from[0]) * ease; const wanderY = from[1] + (to[1] - from[1]) * ease; const farX = gazeX - ox - box.x; const farY = gazeY - oy - box.y; const far = Math.hypot(farX, farY); const pull = far < 1 ? 0 : Math.tanh(far / (cell * 1.6)) / far;
  const lookX = (wanderX * (1 - gazeWeight) + farX * pull * gazeWeight) * f; const lookY = (wanderY * (1 - gazeWeight) + farY * pull * gazeWeight) * f;
  ctx.fillStyle = PALETTE.face.blush; for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * f * 0.31 + lookX * 0.02, f * 0.1 + lookY * 0.02, f * 0.08, f * 0.05, 0, 0, Math.PI * 2); ctx.fill(); }
  const wide = expression === 'excited' ? 1.18 : expression === 'worried' ? 1.06 : 1;
  for (const side of [-1, 1]) {
    const ex = side * f * (flavour === 2 ? 0.225 : 0.2) + lookX * 0.045; const ey = -f * 0.06 + lookY * 0.04;
    if (expression === 'squished') { ctx.strokeStyle = ink; ctx.lineWidth = f * 0.042; ctx.beginPath(); ctx.moveTo(ex + side * f * 0.075, ey - f * 0.07); ctx.lineTo(ex - side * f * 0.055, ey); ctx.lineTo(ex + side * f * 0.075, ey + f * 0.07); ctx.stroke(); continue; }
    if (skin === 'googlyEyes') {
      const wobbleX = Math.sin(elapsed / 145 + side * 0.8) * f * 0.025; const wobbleY = Math.cos(elapsed / 170 + side) * f * 0.018;
      ctx.fillStyle = PALETTE.accessory.googlyWhite; ctx.beginPath(); ctx.arc(ex, ey, f * 0.12, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = PALETTE.accessory.googlyRim; ctx.lineWidth = f * 0.02; ctx.stroke();
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(ex + wobbleX, ey + wobbleY, f * 0.055, 0, Math.PI * 2); ctx.fill(); continue;
    }
    if (expression === 'starEyes') { star(ctx, ex, ey, f * 0.12, PALETTE.face.starEye); continue; }
    if (expression === 'dizzy') { ctx.strokeStyle = ink; ctx.lineWidth = f * 0.026; ctx.beginPath(); for (let i = 0; i <= 22; i += 1) { const angle = i * 0.55 + elapsed / 300; const r = f * 0.09 * i / 22; ctx.lineTo(ex + Math.cos(angle) * r, ey + Math.sin(angle) * r); } ctx.stroke(); continue; }
    if (expression === 'happy' || expression === 'popping') { ctx.strokeStyle = ink; ctx.lineWidth = f * 0.042; ctx.beginPath(); ctx.moveTo(ex - f * 0.075, ey + f * 0.03); ctx.quadraticCurveTo(ex, ey - f * 0.095, ex + f * 0.075, ey + f * 0.03); ctx.stroke(); continue; }
    if (expression === 'sleep') { ctx.strokeStyle = ink; ctx.lineWidth = f * 0.036; ctx.beginPath(); ctx.moveTo(ex - f * 0.07, ey); ctx.quadraticCurveTo(ex, ey + f * 0.06, ex + f * 0.07, ey); ctx.stroke(); continue; }
    const radiusX = f * (flavour === 7 ? 0.095 : flavour === 3 ? 0.066 : 0.078) * wide; const radiusY = f * (expression === 'sad' ? 0.07 : flavour === 6 ? 0.122 : flavour === 7 ? 0.1 : 0.102) * wide * Math.max(0.1, lids);
    ctx.save(); ctx.beginPath();
    // Blueberry is the calm one: heavy lids cover the top of its eyes.
    if (flavour === 5 && lids > 0.5 && expression !== 'excited' && expression !== 'worried') { ctx.rect(ex - f * 0.16, ey - f * 0.022, f * 0.32, f * 0.2); ctx.clip(); ctx.beginPath(); }
    ctx.ellipse(ex, ey, radiusX, radiusY, 0, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill();
    if (lids > 0.4) {
      // Light from the jelly itself pools in the bottom of the eye.
      ctx.fillStyle = colourFor(flavour).base; const alpha = ctx.globalAlpha; ctx.globalAlpha = alpha * 0.5; ctx.beginPath(); ctx.ellipse(ex, ey + radiusY * 0.52, radiusX * 0.56, radiusY * 0.27, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = alpha;
      ctx.fillStyle = PALETTE.face.catchlight; const shineY = flavour === 5 ? ey + f * 0.012 : ey - radiusY * 0.36; ctx.beginPath(); ctx.ellipse(ex - radiusX * 0.3, shineY, f * 0.031, f * 0.034, 0, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(ex + radiusX * 0.36, ey + radiusY * 0.34, f * (flavour === 6 ? 0.019 : 0.012), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = ink;
    if (flavour === 5 && lids > 0.5 && expression !== 'excited' && expression !== 'worried') { ctx.lineWidth = f * 0.036; ctx.beginPath(); ctx.moveTo(ex - f * 0.095, ey - f * 0.018); ctx.quadraticCurveTo(ex, ey - f * 0.038, ex + f * 0.095, ey - f * 0.018); ctx.stroke(); }
    if (expression === 'worried' || expression === 'sad') { ctx.lineWidth = f * 0.026; ctx.beginPath(); ctx.moveTo(ex - side * f * 0.065, ey - f * 0.185); ctx.lineTo(ex + side * f * 0.06, ey - f * 0.145); ctx.stroke(); }
    else if (flavour === 2) { ctx.lineWidth = f * 0.028; ctx.beginPath(); ctx.moveTo(ex - side * f * 0.055, ey - f * 0.135); ctx.lineTo(ex + side * f * 0.06, ey - f * 0.16); ctx.stroke(); }
    if (flavour === 4) { ctx.lineWidth = f * 0.022; for (const lash of [0.055, 0.082]) { ctx.beginPath(); ctx.moveTo(ex + side * f * lash * 0.75, ey - f * (0.125 - lash * 0.6)); ctx.lineTo(ex + side * f * (lash + 0.032), ey - f * (0.165 - lash * 0.6)); ctx.stroke(); } }
  }
  const mx = lookX * 0.03; const my = lookY * 0.025; ctx.strokeStyle = ink; ctx.lineWidth = f * 0.036; ctx.beginPath();
  if (expression === 'squished') { ctx.moveTo(mx - f * 0.1, my + f * 0.13); ctx.bezierCurveTo(mx - f * 0.05, my + f * 0.07, mx - f * 0.03, my + f * 0.19, mx, my + f * 0.13); ctx.bezierCurveTo(mx + f * 0.03, my + f * 0.07, mx + f * 0.05, my + f * 0.19, mx + f * 0.1, my + f * 0.13); ctx.stroke(); }
  else if (expression === 'worried') { ctx.arc(mx, my + f * 0.17, f * 0.05, Math.PI + 0.25, Math.PI * 2 - 0.25); ctx.stroke(); }
  else if (expression === 'excited') { ctx.fillStyle = PALETTE.face.mouthInside; ctx.ellipse(mx, my + f * 0.13, f * 0.045, f * 0.055, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  else if (expression === 'sad') { ctx.arc(mx, my + f * 0.22, f * 0.09, Math.PI + 0.3, Math.PI * 2 - 0.3); ctx.stroke(); }
  else if (expression === 'happy' || expression === 'grin' || expression === 'popping' || expression === 'starEyes') {
    const w = f * (expression === 'popping' ? 0.11 : 0.125); const h = f * (expression === 'popping' ? 0.17 : 0.13); const y = my + f * 0.075;
    ctx.moveTo(mx - w, y); ctx.quadraticCurveTo(mx, y + f * 0.025, mx + w, y); ctx.bezierCurveTo(mx + w * 0.92, y + h * 1.2, mx - w * 0.92, y + h * 1.2, mx - w, y); ctx.closePath(); ctx.fillStyle = PALETTE.face.mouthInside; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = PALETTE.face.tongue; ctx.beginPath(); ctx.ellipse(mx, y + h * 0.95, w * 0.62, h * 0.42, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.moveTo(mx - w, y); ctx.quadraticCurveTo(mx, y + f * 0.025, mx + w, y); ctx.bezierCurveTo(mx + w * 0.92, y + h * 1.2, mx - w * 0.92, y + h * 1.2, mx - w, y); ctx.closePath(); ctx.lineWidth = f * 0.028; ctx.stroke();
  } else if (expression === 'sleep') { ctx.arc(mx, my + f * 0.1, f * 0.03, 0, Math.PI * 2); ctx.stroke(); }
  else { ctx.arc(mx, my + f * 0.07, f * (flavour === 3 ? 0.115 : 0.09), 0.35, Math.PI - 0.35); ctx.stroke(); }
  ctx.restore();
}

function drawAccessory(ctx: CanvasRenderingContext2D, gloop: Gloop, cell: number, elapsed: number): void {
  const skin = getEquippedSkin(); if (skin === 'plain' || skin === 'googlyEyes') return;
  const box = faceBoxFor(gloop, cell); const f = box.size; ctx.save(); ctx.translate(box.x, box.y);
  if (skin === 'freckles') {
    ctx.fillStyle = colourFor(gloop.flavour).dark;
    for (const side of [-1, 1]) for (let i = 0; i < 3; i += 1) { ctx.beginPath(); ctx.arc(side * f * (0.31 + (i % 2) * 0.035), f * (0.09 + Math.floor(i / 2) * 0.05), f * 0.014, 0, Math.PI * 2); ctx.fill(); }
  } else if (skin === 'catEars') {
    const twitch = Math.sin(elapsed / 414 + (gloop.cells[0] ?? 0)) * 0.06;
    for (const side of [-1, 1]) { ctx.save(); ctx.translate(side * f * 0.32, -f * 0.42); ctx.rotate(side * twitch); ctx.fillStyle = colourFor(gloop.flavour).light; ctx.beginPath(); ctx.moveTo(-f * 0.11, f * 0.04); ctx.lineTo(0, -f * 0.24); ctx.lineTo(f * 0.11, f * 0.04); ctx.closePath(); ctx.fill(); ctx.fillStyle = PALETTE.accessory.catEarInner; ctx.beginPath(); ctx.moveTo(-f * 0.055, 0); ctx.lineTo(0, -f * 0.14); ctx.lineTo(f * 0.055, 0); ctx.closePath(); ctx.fill(); ctx.restore(); }
  } else if (skin === 'glasses') {
    ctx.strokeStyle = PALETTE.accessory.glassesFrame; ctx.lineWidth = f * 0.03; ctx.fillStyle = PALETTE.accessory.glassesLens;
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.arc(side * f * 0.2, -f * 0.06, f * 0.13, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-f * 0.07, -f * 0.06); ctx.quadraticCurveTo(0, -f * 0.11, f * 0.07, -f * 0.06); ctx.stroke();
  } else if (skin === 'mustache') {
    ctx.fillStyle = PALETTE.accessory.mustache; ctx.beginPath(); ctx.moveTo(0, f * 0.02); ctx.bezierCurveTo(-f * 0.1, -f * 0.01, -f * 0.16, f * 0.02, -f * 0.18, f * 0.09); ctx.bezierCurveTo(-f * 0.1, f * 0.15, -f * 0.04, f * 0.11, 0, f * 0.07); ctx.bezierCurveTo(f * 0.04, f * 0.11, f * 0.1, f * 0.15, f * 0.18, f * 0.09); ctx.bezierCurveTo(f * 0.16, f * 0.02, f * 0.1, -f * 0.01, 0, f * 0.02); ctx.fill();
  } else if (skin === 'bowtie') {
    ctx.fillStyle = PALETTE.accessory.bowtie; ctx.beginPath(); ctx.moveTo(-f * 0.04, f * 0.3); ctx.lineTo(-f * 0.17, f * 0.23); ctx.lineTo(-f * 0.17, f * 0.37); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(f * 0.04, f * 0.3); ctx.lineTo(f * 0.17, f * 0.23); ctx.lineTo(f * 0.17, f * 0.37); ctx.closePath(); ctx.fill(); ctx.fillStyle = PALETTE.accessory.bowtieKnot; ctx.beginPath(); ctx.arc(0, f * 0.3, f * 0.04, 0, Math.PI * 2); ctx.fill();
  } else if (skin === 'crown') {
    ctx.save(); ctx.translate(-f * 0.22, -f * 0.42); ctx.rotate(-0.21); ctx.fillStyle = PALETTE.accessory.crown; ctx.beginPath(); ctx.moveTo(-f * 0.14, f * 0.04); ctx.lineTo(-f * 0.13, -f * 0.12); ctx.lineTo(-f * 0.04, -f * 0.04); ctx.lineTo(0, -f * 0.16); ctx.lineTo(f * 0.04, -f * 0.04); ctx.lineTo(f * 0.13, -f * 0.12); ctx.lineTo(f * 0.14, f * 0.04); ctx.closePath(); ctx.fill(); ctx.fillStyle = PALETTE.accessory.crownShade; ctx.fillRect(-f * 0.14, f * 0.025, f * 0.28, f * 0.035); ctx.fillStyle = PALETTE.accessory.crownGem; ctx.beginPath(); ctx.arc(0, -f * 0.03, f * 0.025, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.restore();
}

/** Where the topper grows, in cells. */
function topperSpot(gloop: Gloop): { x: number; y: number } | undefined { const s = gloop.largestSquare; const column = s.col + Math.floor(s.size / 2); let row = 8; for (const cell of gloop.cells) if (cell % 8 === column) row = Math.min(row, Math.floor(cell / 8)); return row > 7 ? undefined : { x: column + 0.5, y: row + 0.045 }; }

function drawTopper(ctx: CanvasRenderingContext2D, gloop: Gloop, cell: number, elapsed: number, spot: { x: number; y: number }): void {
  const s = gloop.largestSquare;
  const x = spot.x * cell; const y = spot.y * cell; const t = 0.34 * cell * (1 + 0.15 * (s.size - 1));
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(elapsed / 414 + (gloop.cells[0] ?? 0)) * 0.07); ctx.lineWidth = Math.max(1.5, t * 0.09); ctx.lineCap = 'round'; ctx.strokeStyle = PALETTE.topper.stem;
  if (gloop.flavour === 7) { const breathe = 1 + 0.1 * Math.sin(elapsed / 2400 * Math.PI * 2 + (gloop.cells[0] ?? 0)); const r = t * 0.26 * breathe; ctx.fillStyle = PALETTE.topper.bubble; ctx.strokeStyle = PALETTE.flavour.bubblegum.dark; ctx.lineWidth = Math.max(1, t * 0.04); ctx.beginPath(); ctx.arc(0, -r * 0.9, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.strokeStyle = PALETTE.topper.bubbleShine; ctx.lineWidth = Math.max(1, t * 0.05); ctx.beginPath(); ctx.arc(0, -r * 0.9, r * 0.62, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke(); ctx.restore(); return; }
  // The blueberry's star and the lemon's tip grow straight out of the skin, without a stem.
  if (gloop.flavour === 5) { ctx.scale(1, 0.62); star(ctx, 0, t * 0.12, t * 0.42, PALETTE.flavour.blueberry.outline); star(ctx, 0, t * 0.02, t * 0.38, PALETTE.flavour.blueberry.dark); ctx.restore(); return; }
  if (gloop.flavour === 3) ctx.translate(0, t * 0.4); else { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(t * 0.08, -t * 0.42, t * 0.12, -t * 0.75); ctx.stroke(); }
  ctx.fillStyle = PALETTE.topper.leaf;
  if (gloop.flavour === 3) { ctx.fillStyle = PALETTE.flavour.lemon.dark; ctx.beginPath(); ctx.moveTo(-t * 0.16, -t * 0.35); ctx.quadraticCurveTo(0, -t * 0.95, t * 0.16, -t * 0.35); ctx.quadraticCurveTo(0, -t * 0.22, -t * 0.16, -t * 0.35); ctx.fill(); ctx.fillStyle = PALETTE.flavour.lemon.light; ctx.beginPath(); ctx.arc(-t * 0.04, -t * 0.53, t * 0.04, 0, Math.PI * 2); ctx.fill(); }
  else if (gloop.flavour === 4) { ctx.beginPath(); for (const side of [-1, 1]) { ctx.save(); ctx.translate(side * t * 0.2, -t * 0.48); ctx.rotate(side * 0.7); ctx.ellipse(0, 0, t * 0.25, t * 0.1, 0, 0, Math.PI * 2); ctx.restore(); } ctx.fill(); }
  else if (gloop.flavour === 6) { ctx.strokeStyle = PALETTE.topper.leaf; ctx.lineWidth = t * 0.11; ctx.beginPath(); ctx.moveTo(t * 0.1, -t * 0.62); ctx.bezierCurveTo(t * 0.2, -t * 1.05, t * 0.72, -t * 0.98, t * 0.62, -t * 0.62); ctx.bezierCurveTo(t * 0.56, -t * 0.42, t * 0.34, -t * 0.52, t * 0.42, -t * 0.68); ctx.stroke(); }
  else if (gloop.flavour === 1) { ctx.beginPath(); ctx.ellipse(t * 0.24, -t * 0.54, t * 0.3, t * 0.13, -0.45, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = PALETTE.topper.leafDark; ctx.lineWidth = t * 0.03; ctx.beginPath(); ctx.moveTo(t * 0.03, -t * 0.5); ctx.lineTo(t * 0.42, -t * 0.58); ctx.stroke(); }
  else { ctx.beginPath(); ctx.ellipse(t * 0.24, -t * 0.54, t * 0.3, t * 0.13, -0.45, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function colourFor(flavour: number) { return PALETTE.flavour[FLAVOUR_KEYS[flavour - 1]!]; }
function star(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string): void { ctx.fillStyle = colour; ctx.beginPath(); for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? radius * 0.45 : radius; if (!i) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
