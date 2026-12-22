// SG §7.1, §7.3, §14: layered, palette-driven theme backgrounds.
import { pixelRatio } from '../platform/viewport';
import { ART_DENSITY } from './density';
import { PALETTE, type ThemeKey, type ThemeColours } from './palette';
import { mix, withAlpha } from './colour';
import { createCosmeticRng } from './cosmeticRng';
import { easeInOutSine } from './easing';
import { drawSceneLife, drawStageGlow, paintScene, type SceneFrame } from './scenery';
import type { Layout } from './layout';
import { allowFlashStart } from './fx/flashLimiter';

interface FloatLight { x: number; y: number; radius: number; speed: number; phase: number; colourIndex: number }
interface Sprinkle { x: number; y: number; phase: number; turn: number; size: number; colour: string }
const BOKEH_COUNT = 18; const SPRINKLE_COUNT = 8; const MOON_DPR = ART_DENSITY;

export interface Background {
  setTheme(theme: ThemeKey, elapsedMs: number): void;
  resize(width: number, height: number, layout: Layout): void;
  draw(context: CanvasRenderingContext2D, elapsedMs: number, layout: Layout, stage?: number): void;
  react(kind: 'clear' | 'combo' | 'tier4' | 'big' | 'huge' | 'mega' | 'allClear' | 'gameOver', elapsedMs: number, flavour?: number): void;
  setReducedMotion(enabled: boolean): void;
}

const bokeh: FloatLight[] = []; const sprinkles: Sprinkle[] = []; const random = createCosmeticRng(0x47504f50);
const sprinkleColours = [PALETTE.flavour.cherry.base, PALETTE.flavour.lemon.base, PALETTE.flavour.blueberry.base, PALETTE.flavour.apple.base];
for (let i = 0; i < BOKEH_COUNT; i += 1) bokeh.push({ x: random(), y: 0.22 + random() * 0.78, radius: 18 + random() * 46, speed: 4 + random() * 6, phase: random() * Math.PI * 2, colourIndex: i % 3 });
for (let i = 0; i < SPRINKLE_COUNT; i += 1) sprinkles.push({ x: i % 2 === 0 ? random() * 0.1 : 0.9 + random() * 0.1, y: 0.66 + random() * 0.32, phase: random() * Math.PI * 2, turn: random() * Math.PI, size: 0.7 + random() * 0.8, colour: sprinkleColours[i % sprinkleColours.length]! });

/** The scene stands on the board's top edge in portrait and low on the screen in landscape. */
export function sceneFrame(width: number, height: number, layout: Layout, theme: ThemeKey): SceneFrame {
  const portrait = layout.portrait; const u = portrait ? Math.max(0.8, width / 393) : Math.max(0.7, height / 800); const base = portrait ? layout.board.y + 4 * u : height * 0.76;
  return { width, height, base, u, portrait, lightX: moonX(width, layout, theme) };
}
function moonX(width: number, layout: Layout, theme: ThemeKey): number {
  if (layout.portrait) return width * (theme === 'sunset' || theme === 'dawn' ? 0.7 : 0.82);
  return theme === 'sunset' ? (layout.board.x + layout.board.width + layout.tray.x) / 2 : /* The sun sets in the gap between the board and the tray. */ (layout.board.x + layout.board.width + layout.tray.x + layout.tray.width / 2) / 2 + layout.tray.width * 0.1;
}
/** SG §7.3: the light climbs one step per stage, inside the part of the sky that the layout leaves free. */
function moonY(stage: number, layout: Layout, radius: number, frame: SceneFrame, theme: ThemeKey): number {
  if (theme === 'sunset') return frame.portrait ? frame.base - 78 * frame.u - (stage - 1) * 3 * frame.u : frame.base - 60 * frame.u;
  const high = layout.portrait ? layout.topBar.y + layout.topBar.height + radius + 10 * frame.u : radius + 12 * frame.u; const low = layout.portrait ? Math.max(layout.topBar.y + layout.topBar.height + radius + 2 * frame.u, layout.board.y - radius - 60 * frame.u) : Math.max(high, layout.tray.y - radius - 6 * frame.u); // Clear of the goal chips and of the tray panel.
  if (theme === 'kitchen') return high + radius * 0.6; const t = [0, 0.26, 0.5, 0.71, 0.87, 1][stage - 1]!; return low + (high - low) * t;
}

export function createBackground(themeId: ThemeKey = 'midnight'): Background {
  let selectedId = themeId; let selected = PALETTE.theme[selectedId]; let themeChangedAt = -1000;
  const cache = document.createElement('canvas'); let cacheContext = cache.getContext('2d'); let cacheWidth = 0; let cacheHeight = 0; let cachedBoard: Layout['board'] | undefined; let previous: HTMLCanvasElement | undefined; const land = document.createElement('canvas'); let hasLand = false; let landHeight = 1;
  let moonStage = 1; let stageBefore = 0; let moonFrom = 0; let moonStarted = -1e6; const sprites = new Map<string, HTMLCanvasElement>();
  let reactionAt = -1; let reactionKind: 'clear' | 'combo' | 'tier4' | 'big' | 'huge' | 'mega' | 'allClear' | 'gameOver' = 'clear'; let reactionColour: string = selected.horizon; let reducedMotion = false; let showAllClearFlash = false; let lastClearAt = -1; let stillAt = 0;
  const rebuildSprites = (): void => { sprites.clear(); for (const colour of [selected.bokehA, selected.bokehB, selected.bokehC]) sprites.set(colour, makeBokehSprite(colour)); for (const colour of sprinkleColours) sprites.set(`sprinkle:${colour}`, makeSprinkleSprite(colour)); };
  rebuildSprites();
  return {
    setTheme(theme, elapsedMs) {
      if (theme === selectedId) return;
      if (cacheWidth > 0) { previous = document.createElement('canvas'); previous.width = cache.width; previous.height = cache.height; const kept = previous.getContext('2d'); kept?.drawImage(cache, 0, 0); if (hasLand) kept?.drawImage(land, 0, 0); }
      selectedId = theme; selected = PALETTE.theme[theme]; themeChangedAt = elapsedMs; rebuildSprites(); cacheWidth = 0;
    },
    resize(width, height, layout) {
      const scale = Math.min(ART_DENSITY, Math.max(1, pixelRatio()));
      // Painting takes tens of milliseconds, so a new run on the same screen keeps the scene.
      if (cacheContext && cacheWidth === Math.ceil(width) && cacheHeight === Math.ceil(height) && cache.width === Math.ceil(cacheWidth * scale) && sameRect(cachedBoard, layout.board)) return;
      cacheWidth = Math.max(1, Math.ceil(width)); cacheHeight = Math.max(1, Math.ceil(height));
      cache.width = Math.ceil(cacheWidth * scale); cache.height = Math.ceil(cacheHeight * scale); cacheContext = cache.getContext('2d'); cachedBoard = { ...layout.board }; if (!cacheContext) return;
      cacheContext.setTransform(scale, 0, 0, scale, 0, 0); const frame = sceneFrame(cacheWidth, cacheHeight, layout, selectedId); paintScene(cacheContext, selectedId, selected, frame, 'sky');
      hasLand = selectedId !== 'aquarium' && selectedId !== 'kitchen'; land.width = hasLand ? cache.width : 1; // On a phone only the sky above the board needs a layer of its own: lower down the land is part of the cache, so a frame copies fewer pixels.
      landHeight = layout.portrait ? Math.min(cacheHeight, Math.ceil(layout.board.y + layout.cellSize / 2)) : cacheHeight; land.height = hasLand ? Math.round(landHeight * scale) : 1;
      if (hasLand && landHeight < cacheHeight) { cacheContext.save(); cacheContext.beginPath(); cacheContext.rect(0, landHeight, cacheWidth, cacheHeight - landHeight); cacheContext.clip(); paintScene(cacheContext, selectedId, selected, frame, 'land'); cacheContext.restore(); }
      const front = hasLand ? land.getContext('2d') : null; if (front) { front.setTransform(scale, 0, 0, scale, 0, 0); paintScene(front, selectedId, selected, frame, 'land'); }
    },
    draw(context, elapsedMs, layout, stage = 1) {
      const { width, height } = layout; const frame = sceneFrame(width, height, layout, selectedId); const radius = moonRadius(frame, selectedId); const nextStage = Math.max(1, Math.min(6, Math.floor(stage)));
      const climb = (at: number): number => { const t = easeInOutSine(Math.min(1, Math.max(0, (at - moonStarted) / 2400))); const goal = moonY(moonStage, layout, radius, frame, selectedId); return t >= 1 ? goal : moonFrom + (goal - moonFrom) * t; };
      if (nextStage !== moonStage) { moonFrom = climb(elapsedMs); stageBefore = moonStage - 1; moonStage = nextStage; moonStarted = elapsedMs; }
      if (!cacheContext || cacheWidth !== Math.ceil(width) || cacheHeight !== Math.ceil(height) || !sameRect(cachedBoard, layout.board)) this.resize(width, height, layout);
      if (!reducedMotion) stillAt = elapsedMs; const fade = Math.min(1, Math.max(0, (elapsedMs - themeChangedAt) / 400)); const age = elapsedMs - reactionAt;
      // The old scene stays opaque underneath while the new one fades in, so the picture never dips to black.
      if (previous && fade < 1) context.drawImage(previous, 0, 0, width, height); else previous = undefined;
      context.save(); context.globalAlpha = fade; context.drawImage(cache, 0, 0, width, height); drawStageGlow(context, frame, selected, stageBefore + (moonStage - 1 - stageBefore) * Math.min(1, Math.max(0, (elapsedMs - moonStarted) / 2400))); context.restore();
      // Sky, light, land: hills, roofs and clouds pass in front of the sun or moon. While a theme fades in, everything shares the fade.
      const sparkle = !reducedMotion && showAllClearFlash && age >= 0 && age < 600 ? Math.sin(Math.PI * age / 600) : 0;
      if (fade >= 1) drawSceneLife(context, selectedId, selected, frame, stillAt, sparkle, 'sky');
      context.save(); context.globalAlpha = fade; if (selectedId !== 'aquarium') drawMoon(context, frame, elapsedMs, climb(elapsedMs), radius, selected, selectedId, sprites, !reducedMotion && reactionKind === 'allClear' && age < 800 ? 1.7 : 1); context.restore();
      if (hasLand) { context.save(); context.globalAlpha = fade; context.drawImage(land, 0, 0, width, landHeight); context.restore(); }
      if (fade >= 1) drawSceneLife(context, selectedId, selected, frame, stillAt, sparkle, 'land');
      const clearBoost = lastClearAt >= 0 && elapsedMs - lastClearAt >= 0 && elapsedMs - lastClearAt < 300 ? 1 - (elapsedMs - lastClearAt) / 300 : 0;
      const pulse = !reducedMotion && reactionKind === 'combo' && age >= 0 && age < 500 ? 1 + 0.25 * Math.sin(Math.PI * age / 500) : 1;
      drawBokeh(context, width, height, stillAt, sprites, selected, fade, clearBoost, pulse); if (selectedId !== 'aquarium' && selectedId !== 'observatory' && selectedId !== 'snowglobe') drawSprinkles(context, width, height, stillAt, sprites, fade);
      const duration = reducedMotion ? 200 : reactionKind === 'allClear' ? 800 : reactionKind === 'combo' ? 1200 : reactionKind === 'gameOver' ? 400 : 500;
      if (reactionAt >= 0 && age < duration && ['big', 'huge', 'mega', 'gameOver', 'combo', 'tier4'].includes(reactionKind)) {
        context.save(); const fadeAmount = Math.max(0, 1 - age / duration); const alpha = Math.min(0.25, (reducedMotion ? 0.08 : reactionKind === 'big' ? 0.18 : reactionKind === 'huge' ? 0.26 : reactionKind === 'mega' ? 0.36 : reactionKind === 'gameOver' ? 0.35 : 0.25) * fadeAmount);
        if (reactionKind === 'combo' || reactionKind === 'tier4') { const glow = context.createRadialGradient(layout.width * 0.5, layout.height * 0.62, 0, layout.width * 0.5, layout.height * 0.62, layout.width * 0.9); glow.addColorStop(0, withAlpha(reactionColour, alpha)); glow.addColorStop(1, withAlpha(reactionColour, 0)); context.fillStyle = glow; context.fillRect(0, layout.height * 0.36, layout.width, layout.height * 0.5); }
        else { context.globalAlpha = alpha; context.fillStyle = reactionKind === 'gameOver' ? PALETTE.ui.scrim : reactionColour; context.fillRect(0, 0, layout.width, layout.height); } context.restore();
      }
    },
    react(kind, elapsedMs, flavour = 0) { reactionKind = kind; reactionAt = elapsedMs; showAllClearFlash = kind === 'allClear' && allowFlashStart(elapsedMs); if (kind !== 'gameOver') lastClearAt = elapsedMs; if (flavour >= 1 && flavour <= 7) reactionColour = PALETTE.flavour[(['cherry','orange','lemon','apple','blueberry','grape','bubblegum'] as const)[flavour - 1]!].glow; },
    setReducedMotion(enabled) { reducedMotion = enabled; },
  };
}

/** A small still of a theme with its light, for the Collection. */
export function paintThemePreview(ctx: CanvasRenderingContext2D, theme: ThemeKey, width: number, height: number): void {
  const frame: SceneFrame = { width, height, base: height * 0.78, u: 0.42, portrait: false, lightX: width * 0.84 };
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip(); paintThemeScene(ctx, theme, frame, height * 0.24, 10); ctx.restore();
}
/** A whole scene in one go: sky, light, land. For stills, not for the frame loop. */
export function paintThemeScene(ctx: CanvasRenderingContext2D, theme: ThemeKey, frame: SceneFrame, lightY: number, lightRadius: number): void {
  const colours = PALETTE.theme[theme]; paintScene(ctx, theme, colours, frame, 'sky');
  if (theme !== 'aquarium') drawMoon(ctx, frame, 0, lightY, lightRadius, colours, theme, new Map(), 1); paintScene(ctx, theme, colours, frame, 'land');
}

function moonRadius(frame: SceneFrame, theme: ThemeKey): number { return (frame.portrait ? 25 : 44) * frame.u * (theme === 'sunset' ? 1.25 : 1); }
/** The moon, sun, planet or lamp, painted once. The sprite is four radii wide. */
function makeMoonSprite(radius: number, c: ThemeColours, theme: ThemeKey): HTMLCanvasElement {
  const sprite = document.createElement('canvas'); const size = Math.ceil(radius * 4 * MOON_DPR); sprite.width = size; sprite.height = size; const ctx = sprite.getContext('2d'); if (!ctx) return sprite; ctx.scale(MOON_DPR, MOON_DPR); ctx.translate(radius * 2, radius * 2); const r = radius; const disc = new Path2D(); disc.arc(0, 0, r, 0, Math.PI * 2); const spots = createCosmeticRng(0x3001);
  if (theme === 'kitchen') {
    const shade = ctx.createLinearGradient(-r, 0, r, 0); shade.addColorStop(0, c.frameDark); shade.addColorStop(0.35, mix(c.frameLight, c.moon, 0.3)); shade.addColorStop(1, c.frameDark);
    ctx.fillStyle = shade; ctx.beginPath(); ctx.moveTo(-r * 0.2, -r * 0.75); ctx.bezierCurveTo(-r * 0.35, -r * 0.35, -r * 1.1, -r * 0.2, -r * 1.15, r * 0.25); ctx.lineTo(r * 1.15, r * 0.25); ctx.bezierCurveTo(r * 1.1, -r * 0.2, r * 0.35, -r * 0.35, r * 0.2, -r * 0.75); ctx.fill();
    ctx.fillStyle = c.horizon; ctx.beginPath(); ctx.ellipse(0, r * 0.25, r * 1.15, r * 0.17, 0, 0, Math.PI * 2); ctx.fill(); const bulb = ctx.createRadialGradient(0, r * 0.34, 0, 0, r * 0.34, r * 0.4); bulb.addColorStop(0, PALETTE.light.specular); bulb.addColorStop(0.5, c.moon); bulb.addColorStop(1, withAlpha(c.moon, 0)); ctx.fillStyle = bulb; ctx.fillRect(-r, -r * 0.1, r * 2, r); return sprite;
  }
  if (theme === 'sunset' || theme === 'dawn') { const sun = ctx.createRadialGradient(0, 0, 0, 0, 0, r); sun.addColorStop(0, PALETTE.light.specular); sun.addColorStop(0.55, c.moon); sun.addColorStop(1, mix(c.moon, c.horizon, 0.65)); ctx.fillStyle = sun; ctx.fill(disc); return sprite; }
  const ring = (front: boolean): void => { ctx.save(); ctx.rotate(-0.36); for (const [size2, w, alpha] of [[1.42, 0.09, 0.5], [1.6, 0.16, 0.85], [1.82, 0.06, 0.4]] as const) { ctx.strokeStyle = withAlpha(mix(c.moon, c.bokehB, 0.3), alpha); ctx.lineWidth = r * w; ctx.beginPath(); ctx.ellipse(0, 0, r * size2, r * size2 * 0.27, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); ctx.stroke(); } ctx.restore(); };
  if (theme === 'observatory') ring(false);
  ctx.save(); ctx.clip(disc); const body = ctx.createRadialGradient(-r * 0.3, -r * 0.34, r * 0.05, 0, 0, r * 1.15); const planet = theme === 'observatory'; body.addColorStop(0, planet ? c.moon : mix(c.moon, PALETTE.light.specular, 0.55)); body.addColorStop(0.55, planet ? mix(c.bokehA, c.moon, 0.42) : c.moon); body.addColorStop(1, mix(planet ? c.bokehA : c.moon, c.skyBottom, planet ? 0.72 : 0.5)); ctx.fillStyle = body; ctx.fillRect(-r, -r, r * 2, r * 2);
  if (planet) { ctx.rotate(-0.36); for (let i = 0; i < 9; i += 1) { ctx.fillStyle = withAlpha(i % 2 ? c.bokehB : c.moon, 0.1 + spots() * 0.18); ctx.beginPath(); ctx.ellipse(0, (-0.85 + i * 0.21) * r, r * 1.2, r * (0.04 + spots() * 0.07), 0, 0, Math.PI * 2); ctx.fill(); } ctx.rotate(0.36); }
  else { for (const [x, y, s] of [[-0.28, -0.2, 0.36], [0.1, -0.36, 0.24], [0.26, 0.02, 0.3], [-0.12, 0.3, 0.28], [0.4, 0.4, 0.18]] as const) { const sea = ctx.createRadialGradient(x * r, y * r, 0, x * r, y * r, s * r); sea.addColorStop(0, withAlpha(c.skyBottom, 0.24)); sea.addColorStop(0.6, withAlpha(c.skyBottom, 0.15)); sea.addColorStop(1, withAlpha(c.skyBottom, 0)); ctx.fillStyle = sea; ctx.fillRect(-r, -r, r * 2, r * 2); }
    for (let i = 0; i < 16; i += 1) { const a = spots() * Math.PI * 2; const d = Math.sqrt(spots()) * 0.86 * r; const s = (0.03 + spots() ** 2 * 0.09) * r; const x = Math.cos(a) * d; const y = Math.sin(a) * d; ctx.fillStyle = withAlpha(c.skyBottom, 0.16); ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = withAlpha(PALETTE.light.specular, 0.4); ctx.lineWidth = Math.max(0.4, s * 0.26); ctx.beginPath(); ctx.arc(x, y, s, 0.2, 2.2); ctx.stroke(); } }
  ctx.restore(); if (planet) ring(true); return sprite;
}
function drawMoon(ctx: CanvasRenderingContext2D, frame: SceneFrame, elapsed: number, y: number, radius: number, c: ThemeColours, theme: ThemeKey, sprites: Map<string, HTMLCanvasElement>, haloScale: number): void {
  const x = frame.lightX; const key = `moon:${radius}`; let sprite = sprites.get(key); if (!sprite) { sprite = makeMoonSprite(radius, c, theme); sprites.set(key, sprite); } let halo = sprites.get('halo'); if (!halo) { halo = makeHaloSprite(c.moon); sprites.set('halo', halo); }
  const warm = theme === 'sunset' || theme === 'dawn' || theme === 'kitchen'; const pulse = 1 + 0.035 * Math.sin(elapsed / 6000 * Math.PI * 2);
  if (theme === 'kitchen') { ctx.strokeStyle = c.frameDark; ctx.lineWidth = 2 * frame.u; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - radius * 0.7); ctx.stroke(); }
  if (theme === 'dawn') { ctx.save(); ctx.translate(x, y); ctx.rotate(elapsed / 1000 * Math.PI / 90); for (let i = 0; i < 14; i += 1) { ctx.rotate(Math.PI / 7); const long = radius * (i % 2 ? 4.4 : 3.3); const ray = ctx.createLinearGradient(radius, 0, long, 0); ray.addColorStop(0, withAlpha(c.moon, 0.17)); ray.addColorStop(1, withAlpha(c.moon, 0)); ctx.fillStyle = ray; ctx.beginPath(); ctx.moveTo(radius, -radius * 0.1); ctx.lineTo(long, -radius * 0.42); ctx.lineTo(long, radius * 0.42); ctx.lineTo(radius, radius * 0.1); ctx.fill(); } ctx.restore(); }
  const r = radius * (warm ? 4.6 : 3.8) * pulse * haloScale; ctx.save(); ctx.globalAlpha *= warm ? 0.6 : 0.4; ctx.drawImage(halo, x - r, y - r, r * 2, r * 2); ctx.restore(); ctx.drawImage(sprite, x - radius * 2, y - radius * 2, radius * 4, radius * 4);
}
function makeHaloSprite(colour: string): HTMLCanvasElement { const sprite = document.createElement('canvas'); sprite.width = 256; sprite.height = 256; const ctx = sprite.getContext('2d'); if (ctx) { const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [at, alpha] of [[0, 0.9], [0.2, 0.62], [0.36, 0.3], [0.58, 0.11], [0.8, 0.03], [1, 0]] as const) g.addColorStop(at, withAlpha(colour, alpha)); ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256); } return sprite; }
/** Out-of-focus light: an even disc with a slightly brighter edge, as a real lens draws it. */
function makeBokehSprite(colour: string): HTMLCanvasElement { const sprite = document.createElement('canvas'); sprite.width = 160; sprite.height = 160; const ctx = sprite.getContext('2d'); if (ctx) { const g = ctx.createRadialGradient(80, 80, 0, 80, 80, 80); for (const [at, alpha] of [[0, 0.07], [0.55, 0.085], [0.74, 0.1], [0.86, 0.06], [1, 0]] as const) g.addColorStop(at, withAlpha(colour, alpha)); ctx.fillStyle = g; ctx.fillRect(0, 0, 160, 160); } return sprite; }

function drawBokeh(ctx: CanvasRenderingContext2D, width: number, height: number, elapsed: number, sprites: Map<string, HTMLCanvasElement>, colours: ThemeColours, fade: number, boost: number, scale: number): void {
  ctx.save(); const inks = [colours.bokehA, colours.bokehB, colours.bokehC]; const count = height / width >= 1.25 ? 12 : BOKEH_COUNT;
  for (let i = 0; i < count; i += 1) {
    const light = bokeh[i]!; const span = height + light.radius * 2; const y = ((light.y * height - elapsed / 1000 * light.speed) % span + span) % span - light.radius; const x = light.x * width + Math.sin(elapsed / 2400 + light.phase) * 12; const sprite = sprites.get(inks[light.colourIndex]!); if (!sprite) continue;
    const r = light.radius * scale; const breathe = 0.7 + 0.3 * Math.sin(elapsed / 3700 + light.phase * 3); ctx.globalAlpha = Math.min(1, fade * (breathe + boost * 0.6)); ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}
function drawSprinkles(ctx: CanvasRenderingContext2D, width: number, height: number, elapsed: number, sprites: Map<string, HTMLCanvasElement>, fade: number): void {
  for (const sprinkle of sprinkles) { const sprite = sprites.get(`sprinkle:${sprinkle.colour}`); if (!sprite) continue; ctx.save(); ctx.globalAlpha = 0.55 * fade; ctx.translate(sprinkle.x * width + Math.sin(elapsed / 3600 + sprinkle.phase) * 8, height * sprinkle.y + Math.sin(elapsed / 2800 + sprinkle.phase) * 6); ctx.rotate(sprinkle.turn + Math.sin(elapsed / 5200 + sprinkle.phase) * 0.35); const w = 26 * sprinkle.size; ctx.drawImage(sprite, -w / 2, -w / 2, w, w); ctx.restore(); }
}
function makeSprinkleSprite(colour: string): HTMLCanvasElement {
  const sprite = document.createElement('canvas'); sprite.width = 78; sprite.height = 78; const ctx = sprite.getContext('2d');
  if (ctx) { ctx.save(); ctx.translate(-200, 0); ctx.shadowOffsetX = 200; ctx.shadowColor = colour; ctx.shadowBlur = 9; ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(33, 20, 12, 38, 6); ctx.fill(); ctx.restore(); const lit = ctx.createLinearGradient(33, 0, 45, 0); lit.addColorStop(0, withAlpha(PALETTE.light.specular, 0)); lit.addColorStop(0.32, withAlpha(PALETTE.light.specular, 0.4)); lit.addColorStop(0.7, withAlpha(PALETTE.light.specular, 0)); ctx.fillStyle = lit; ctx.beginPath(); ctx.roundRect(34, 23, 10, 32, 5); ctx.fill(); }
  return sprite;
}
function sameRect(a: Layout['board'] | undefined, b: Layout['board']): boolean { return !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height; }
