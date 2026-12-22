// SG §9.7: cached canvas text sprites for the short-lived score labels.
import { fontsReady, onFontsChanged } from '../fonts';
import { ART_DENSITY } from '../density';
import { PALETTE } from '../palette';
export interface TextSprite { canvas: HTMLCanvasElement; x: number; y: number; at: number; duration: number; rise: number; wobble: boolean; fit: number; fadeAt: number }
/** Pixels per design unit, so the words stay sharp on a phone screen. */
const TEXT_DPR = ART_DENSITY;
const FADE_MS = 120;
export function chooseStackLabel(eventLabel: string, firstTimeLabel: string): string { return firstTimeLabel || eventLabel; }
export function labelFit(spriteWidth: number, cell: number, fontScale: number, maxWidth: number): number { return Math.min(1, maxWidth / Math.max(1, spriteWidth * cell / 68 * fontScale * 1.2)); }
export function stackTop(centerY: number, height: number, gridTop: number, gridBottom: number, cell: number): number {
  const min = gridTop + 2 * cell; const max = gridBottom - cell - height;
  if (max < min) return (gridTop + gridBottom - height) / 2;
  return Math.max(min, Math.min(max, centerY - height / 2));
}
/** Share of a font size that the letters fill, so lines can sit close together. */
const LINE_SHARE = 0.86;
/** How far a move of the whole board height counts against a spot, next to covering it fully with gloops. */
const FAR_COST = 0.8;
/** The spot near the pop where a score covers the fewest gloops. Board units, 68 per cell; the text also drifts up, so a little room above counts too. */
export function calmSpot(board: readonly number[], x: number, y: number, width: number, height: number): { x: number; top: number } {
  const side = Math.min(272, 14 + width / 2); const clampX = (value: number): number => Math.max(side, Math.min(544 - side, value));
  const home = { x: clampX(x), top: stackTop(y, height, 0, 544, 68) }; let best = home; let least = Infinity;
  const covered = (left: number, top: number): number => {
    let area = 0; const right = left + width; const bottom = top + height; const from = top - 24;
    for (let cell = 0; cell < 64; cell += 1) { if (!board[cell]) continue; const cx = cell % 8 * 68; const cy = Math.floor(cell / 8) * 68; area += Math.max(0, Math.min(right, cx + 68) - Math.max(left, cx)) * Math.max(0, Math.min(bottom, cy + 68) - Math.max(from, cy)); }
    return area / (width * (height + 24));
  };
  for (let row = 0; row <= 16; row += 1) for (let col = 0; col <= 16; col += 1) {
    const at = row === 0 && col === 0 ? home : { x: clampX(col * 34), top: stackTop(row * 34, height, 0, 544, 68) };
    const cost = covered(at.x - width / 2, at.top) + Math.hypot(at.x - home.x, at.top - home.top) / 544 * FAR_COST;
    if (cost < least - 1e-6) { least = cost; best = at; }
  }
  return best;
}
const TEXT_SPRITE_LIMIT = 128;
export function createTextSprites() {
  const cache = new Map<string, HTMLCanvasElement>(); const active: TextSprite[] = []; onFontsChanged(() => cache.clear());
  const sprite = (text: string, size: number, colour: string): HTMLCanvasElement => {
    const key = `${text}|${size}|${colour}`; const found = cache.get(key); if (found) return found;
    // spec-note: Score labels carry the points, so the key set never ends during a long run. The cache is cleared at 128 sprites (the same bound as the other sprite caches); active labels keep their own canvas.
    if (cache.size >= TEXT_SPRITE_LIMIT) cache.clear();
    const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d'); if (!ctx) return canvas;
    ctx.font = `800 ${size}px "Baloo 2", sans-serif`; const width = Math.ceil(ctx.measureText(text).width + size * 0.6); const height = Math.ceil(size * 1.7); canvas.width = width * TEXT_DPR; canvas.height = height * TEXT_DPR;
    const draw = canvas.getContext('2d')!; draw.scale(TEXT_DPR, TEXT_DPR); draw.font = `800 ${size}px "Baloo 2", sans-serif`; draw.textAlign = 'center'; draw.textBaseline = 'middle'; draw.lineJoin = 'round'; draw.lineWidth = size * 0.12; draw.shadowColor = PALETTE.light.shadow; draw.shadowOffsetY = 3 * TEXT_DPR; draw.shadowBlur = 3 * TEXT_DPR; draw.strokeStyle = PALETTE.fx.numberOutline; draw.strokeText(text, width / 2, height / 2); draw.shadowColor = 'transparent'; draw.shadowOffsetY = 0; draw.shadowBlur = 0; draw.fillStyle = colour; draw.fillText(text, width / 2, height / 2); if (fontsReady()) cache.set(key, canvas); if (cache.size > 64) cache.delete(cache.keys().next().value!); return canvas;
  };
  return {
    count(): number { return active.length; }, cacheSize(): number { return cache.size; },
    /** The old score is gone when the new one appears. A fade that is already booked is never put off, or fast moves would pile their scores up. */
    beginStack(at: number, now = at): void { const from = Math.max(now, at - FADE_MS); for (const item of active) item.fadeAt = item.fadeAt < 0 ? from : Math.min(item.fadeAt, from); },
    /** Drawn size of a line, in board units. */
    measure(text: string, size: number, colour: string, cell: number, fontScale: number, maxWidth: number): { width: number; height: number } { const width = sprite(text, size, colour).width / TEXT_DPR - size * 0.6; const scale = labelFit(width + size * 0.6, 68, fontScale, maxWidth) * fontScale * 68 / cell; return { width: width * scale, height: size * LINE_SHARE * scale }; },
    add(text: string, size: number, colour: string, x: number, y: number, at: number, duration = 750, wobble = false, cell = 68, fontScale = 1, maxWidth = Infinity): void { const canvas = sprite(text, size, colour); if (active.length < 9) active.push({ canvas, x, y, at, duration, rise: 0.6 * cell, wobble, fit: labelFit(canvas.width / TEXT_DPR, 68, fontScale, maxWidth), fadeAt: -1 }); else { const item = active[0]!; item.canvas = canvas; item.x = x; item.y = y; item.at = at; item.duration = duration; item.rise = 0.6 * cell; item.wobble = wobble; item.fit = labelFit(canvas.width / TEXT_DPR, 68, fontScale, maxWidth); item.fadeAt = -1; } }, draw(ctx: CanvasRenderingContext2D, time: number, scale = 1, originX = 0, originY = 0, fontScale = 1): void { for (let i = active.length - 1; i >= 0; i -= 1) { const item = active[i]!; const age = time - item.at; if (age >= item.duration || item.fadeAt >= 0 && time - item.fadeAt >= FADE_MS) { active[i] = active[active.length - 1]!; active.pop(); continue; } if (age < 0) continue; const t = age / item.duration; const popScale = t < 0.16 ? 1.2 * t / 0.16 : t < 0.27 ? 1.2 - (t - 0.16) / 0.11 * 0.2 : 1; const fade = item.fadeAt < 0 ? 1 : Math.max(0, Math.min(1, 1 - (time - item.fadeAt) / FADE_MS)); ctx.save(); ctx.globalAlpha = Math.min(1, (item.duration - age) / 250, fade); ctx.translate(originX + item.x * scale, originY + item.y * scale - item.rise * (1 - (1 - t) ** 3)); ctx.rotate(item.wobble ? Math.sin(age / 400 * Math.PI * 4) * Math.PI / 45 : 0); ctx.scale(popScale * fontScale * item.fit, popScale * fontScale * item.fit); const w = item.canvas.width / TEXT_DPR; const h = item.canvas.height / TEXT_DPR; ctx.drawImage(item.canvas, -w / 2, -h / 2, w, h); ctx.restore(); } }, clear(): void { active.length = 0; } };
}
