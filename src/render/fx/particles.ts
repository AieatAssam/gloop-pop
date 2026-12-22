// SG §9.3: pooled pop particles with six equipped effect shapes.
import { createParticlePool, type Particle } from './pool';
import { createCosmeticRng } from '../cosmeticRng';
import { FLAVOUR_KEYS, PALETTE } from '../palette';
import type { PopEffectId } from '../themes';

export interface PopParticleStyle { kind: 'sparkles' | 'hearts' | 'stars' | 'bubbles' | 'confetti' | 'fireworks'; colour: string }
/** Gold effects reuse their base particle geometry and only select from existing palette roles. */
export function popParticleStyle(effect: PopEffectId, random: () => number, flavourGlow: string): PopParticleStyle {
  if (effect === 'goldsparkles') return { kind: 'sparkles', colour: random() < 0.6 ? PALETTE.ui.gold : PALETTE.fx.sugar };
  if (effect === 'goldstars') return { kind: 'stars', colour: random() < 0.7 ? PALETTE.ui.gold : PALETTE.ui.coinShade };
  if (effect === 'goldconfetti') return { kind: 'confetti', colour: [PALETTE.ui.gold, PALETTE.ui.coinShade, PALETTE.ui.coinShine, PALETTE.fx.sugar][Math.floor(random() * 4)]! };
  const kind = effect;
  const colour = effect === 'hearts' && random() < 0.5 ? PALETTE.fx.heart : effect === 'stars' ? PALETTE.fx.star : effect === 'bubbles' ? PALETTE.fx.bubble : effect === 'confetti' ? [PALETTE.fx.confettiA, PALETTE.fx.confettiB, PALETTE.fx.confettiC, PALETTE.fx.confettiD, PALETTE.fx.confettiE][Math.floor(random() * 5)]! : random() < 0.6 ? flavourGlow : PALETTE.fx.sugar;
  return { kind, colour };
}

export function createParticles(seed = 0x504f5058) {
  const pool = createParticlePool(); const random = createCosmeticRng(seed);
  return {
    emit(x: number, y: number, cell: number, flavour: number, count: number, effect: PopEffectId, inheritedDirection?: readonly [number, number], inheritedCount = 3): void {
      // SG §20.1: a sugar cube (8 or 9) always bursts into sugar sparkles, whatever pop effect is equipped.
      const key = FLAVOUR_KEYS[flavour - 1]; const glow = key ? PALETTE.flavour[key].glow : PALETTE.fx.sugar; if (!key) effect = 'sparkles';
      const budgetScale = pool.items.length > 300 ? Math.max(0, (420 - pool.items.length) / 120) : 1;
      const scaledCount = Math.floor(count * budgetScale);
      for (let i = 0; i < scaledCount; i += 1) {
        const angle = inheritedDirection && i < inheritedCount ? Math.atan2(inheritedDirection[1], inheritedDirection[0]) + (random() - 0.5) * Math.PI * 0.7 : random() * Math.PI * 2; const baseKind = baseEffect(effect); const speed = (120 + random() * 200) * (baseKind === 'fireworks' ? 1.5 : 1) * (inheritedDirection && i < inheritedCount ? 1.15 : 1); const style = popParticleStyle(effect, random, glow);
        const colour = style.colour;
        pool.spawn(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - (random() < 0.3 ? speed * 0.3 : 0), 0, baseKind === 'hearts' ? -120 : baseKind === 'stars' ? 600 : baseKind === 'bubbles' ? -200 : baseKind === 'confetti' ? 500 : 900, random() * Math.PI * 2, (random() - 0.5) * 8, cell * (baseKind === 'confetti' ? 0.08 : 0.08 + random() * 0.06), 0, 0.45 + random() * 0.25, colour, baseKind, 0, false);
      }
    },
    jellyDrop(x: number, y: number, cell: number, flavour: number): void {
      if (pool.items.length >= 420 || pool.items.length > 300 && (420 - pool.items.length) / 120 < 1) return;
      const colour = PALETTE.flavour[FLAVOUR_KEYS[flavour - 1]!].base;
      pool.spawn(x + (random() - 0.5) * cell * 0.5, y + (random() - 0.5) * cell * 0.4, (random() - 0.5) * 420, -120 - random() * 260, 0, 1500, 0, 0, cell * (0.03 + random() ** 2.5 * 0.1), 0, 0.4 + random() * 0.25, colour, 'jelly', 0, false);
    },
    /** SG §20.1 crack: the frost cap of a cube centred on x, y breaks into 8 triangles. */
    shards(x: number, y: number, cell: number): void {
      const count = Math.floor(8 * (pool.items.length > 300 ? Math.max(0, (420 - pool.items.length) / 120) : 1));
      for (let i = 0; i < count; i += 1) {
        const angle = (i + random() * 0.8) / 8 * Math.PI * 2; const speed = cell * (0.6 + random() * 0.6) / 0.38;
        pool.spawn(x + Math.cos(angle) * cell * 0.2, y - cell * 0.26 + Math.sin(angle) * cell * 0.08, Math.cos(angle) * speed, Math.sin(angle) * speed, 0, cell * 2, random() * Math.PI * 2, (random() - 0.5) * 10, cell * (0.1 + random() * 0.06), 0, 0.38, PALETTE.ui.freeze, 'shard', 0, true);
      }
    },
    /** SG §20.1 removal: one soft ring, radius 0.3c to 0.7c over 220 ms. */
    puff(x: number, y: number, cell: number): void { pool.spawn(x, y, 0, 0, 0, 0, 0, 0, cell * 0.3, cell * 0.7, 0.22, PALETTE.fx.sugar, 'ring', 0, true); },
    dust(x: number, y: number, count: number): void { const budgetScale = pool.items.length > 300 ? Math.max(0, (420 - pool.items.length) / 120) : 1; const scaledCount = Math.floor(count * budgetScale); for (let i = 0; i < scaledCount; i += 1) { const angle = random() < 0.5 ? Math.PI + (random() - 0.5) * Math.PI / 3 : (random() - 0.5) * Math.PI / 3; const speed = 40 + random() * 50; pool.spawn(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, 0, 0, random() * Math.PI * 2, (random() - 0.5) * 8, 1.5 + random() * 1.5, 0, 0.28, PALETTE.fx.sugar, 'sparkles', 0, false); } },
    update(dt: number): void {
      for (let index = 0; index < pool.items.length; index += 1) { const p = pool.items[index]!;
        const threshold = p.kind === 'fireworks' ? 0.7 : p.kind === 'bubbles' ? 1 : 2;
        if (!p.burst && p.age < p.life * threshold && p.age + dt >= p.life * threshold) {
          p.burst = true; const dots = p.kind === 'fireworks' ? 2 : 3;
          for (let i = 0; i < dots; i += 1) pool.spawn(p.x, p.y, (random() - 0.5) * 180, (random() - 0.5) * 180, 0, 300, random() * Math.PI, 4, p.size * 0.55, 0, 0.3, p.kind === 'fireworks' ? PALETTE.fx.sugar : p.colour, 'sparkles', 0, true);
        }
      }
      pool.update(dt);
      for (let index = 0; index < pool.items.length; index += 1) { const p = pool.items[index]!; if (p.kind === 'jelly' && p.y >= 8 * 68) { if (p.bounce === 0) { p.y = 8 * 68; p.vy *= -0.4; p.age = Math.max(p.age, p.life - 0.2); p.bounce = 1; } else p.age = p.life; } }
    },
    draw(ctx: CanvasRenderingContext2D): void { for (let index = 0; index < pool.items.length; index += 1) drawParticle(ctx, pool.items[index]!); },
    get count(): number { return pool.items.length; },
    clear(): void { pool.clear(); },
  };
}

function baseEffect(effect: PopEffectId): PopParticleStyle['kind'] {
  return effect === 'goldsparkles' ? 'sparkles' : effect === 'goldstars' ? 'stars' : effect === 'goldconfetti' ? 'confetti' : effect;
}

// SG §9.3: the filled shapes are drawn from one cached sprite per shape and colour. Per-frame path fills of many particles were the main extra GPU cost of a line clear on the Android 8 device.
type SpriteKind = 'sparkles' | 'stars' | 'hearts';
const SHAPE_SCALE = 24; // spec-note: sprite pixels per particle unit; sprites cover one unit radius plus a margin of 0.1.
const SHAPE_EXTENT = 1.1;
const shapeSprites = new Map<string, HTMLCanvasElement>();

function fillShape(ctx: CanvasRenderingContext2D, kind: SpriteKind): void {
  if (kind === 'hearts') { ctx.beginPath(); ctx.moveTo(0, 0.36); ctx.bezierCurveTo(-0.7, -0.1, -0.35, -0.65, 0, -0.3); ctx.bezierCurveTo(0.35, -0.65, 0.7, -0.1, 0, 0.36); ctx.fill(); }
  else if (kind === 'stars') { ctx.beginPath(); for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? 0.42 : 1; if (!i) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(0.22, -0.22); ctx.lineTo(1, 0); ctx.lineTo(0.22, 0.22); ctx.lineTo(0, 1); ctx.lineTo(-0.22, 0.22); ctx.lineTo(-1, 0); ctx.lineTo(-0.22, -0.22); ctx.closePath(); ctx.fill(); }
}

function shapeSprite(kind: SpriteKind, colour: string): HTMLCanvasElement | undefined {
  const key = `${kind}|${colour}`; let sprite = shapeSprites.get(key);
  if (sprite) return sprite;
  if (typeof document === 'undefined') return undefined;
  const side = Math.ceil(2 * SHAPE_EXTENT * SHAPE_SCALE);
  sprite = document.createElement('canvas'); sprite.width = side; sprite.height = side;
  const ctx = sprite.getContext('2d'); if (!ctx) return undefined;
  ctx.translate(side / 2, side / 2); ctx.scale(SHAPE_SCALE, SHAPE_SCALE); ctx.fillStyle = colour;
  fillShape(ctx, kind);
  if (shapeSprites.size >= 64) shapeSprites.clear();
  shapeSprites.set(key, sprite);
  return sprite;
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
  const t = p.age / p.life; ctx.save(); ctx.globalAlpha = 1 - t; ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.colour; ctx.strokeStyle = p.colour;
  const kind: SpriteKind | undefined = p.kind === 'sparkles' || p.kind === 'hearts' || p.kind === 'stars' ? p.kind : undefined;
  const sprite = kind ? shapeSprite(kind, p.colour) : undefined;
  if (p.kind === 'hearts') ctx.translate(Math.sin(p.age * 8) * p.size * 0.4, 0);
  if (sprite && kind) { const extent = SHAPE_EXTENT * p.size; ctx.drawImage(sprite, -extent, -extent, extent * 2, extent * 2); }
  else if (p.kind === 'jelly') { const speed = Math.hypot(p.vx, p.vy); const pull = Math.min(0.55, speed / 900); const shrink = Math.min(1, (1 - t) * 3); ctx.globalAlpha = 1; ctx.scale(shrink, shrink); ctx.rotate(Math.atan2(p.vy, p.vx)); ctx.beginPath(); ctx.ellipse(0, 0, p.size * (1 + pull), p.size * (1 - pull * 0.5), 0, 0, Math.PI * 2); ctx.fill(); ctx.rotate(-Math.atan2(p.vy, p.vx)); ctx.fillStyle = PALETTE.light.specularSoft; ctx.beginPath(); ctx.ellipse(-p.size * 0.25, -p.size * 0.24, p.size * 0.3, p.size * 0.17, -0.4, 0, Math.PI * 2); ctx.fill(); }
  else if (p.kind === 'shard') { ctx.scale(p.size, p.size); ctx.beginPath(); ctx.moveTo(0, -0.58); ctx.lineTo(0.5, 0.29); ctx.lineTo(-0.5, 0.29); ctx.closePath(); ctx.fill(); }
  else if (p.kind === 'ring') { const radius = p.size + (p.size1 - p.size) * (1 - (1 - t) ** 2); ctx.lineWidth = p.size * 0.6 * (1 - t * 0.5); ctx.globalAlpha = 0.225 * (1 - t); ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth *= 0.5; ctx.stroke(); }
  else if (p.kind === 'bubbles') { ctx.lineWidth = Math.max(1, p.size * 0.15); ctx.beginPath(); ctx.arc(0, 0, p.size * (1 - t * 0.3), 0, Math.PI * 2); ctx.stroke(); }
  else if (p.kind === 'confetti') { ctx.scale(Math.cos(p.age * 14), 1); ctx.fillRect(-p.size * 0.5, -p.size, p.size, p.size * 2); }
  else if (p.kind === 'fireworks') { ctx.lineWidth = Math.max(1, p.size * 0.3); ctx.beginPath(); ctx.moveTo(-p.vx * 0.0015, -p.vy * 0.0015); ctx.lineTo(p.vx * 0.0015, p.vy * 0.0015); ctx.stroke(); }
  else if (kind) { ctx.scale(p.size, p.size); fillShape(ctx, kind); }
  ctx.restore();
}
