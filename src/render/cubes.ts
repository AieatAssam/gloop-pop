// SG §20.1: cached-style rounded sugar cubes and frost-capped hard cubes.
import { ART_DENSITY } from './density';
import { PALETTE } from './palette';
import { roundRectPath } from './silhouette';

const SPRITE_DPR = ART_DENSITY; const SPRITE_PAD = 2; const MAX_SPRITES = 16;
const sprites = new Map<string, HTMLCanvasElement>();

/** Draws the cached sprite of a cube (SG §20.1), so a board full of cubes costs one image copy each per frame. */
export function drawCube(ctx: CanvasRenderingContext2D, value: 8 | 9, cell: number, x: number, y: number): void {
  const key = `${value}:${cell}`; let sprite = sprites.get(key);
  if (!sprite) {
    sprite = document.createElement('canvas'); sprite.width = sprite.height = Math.ceil((cell + SPRITE_PAD * 2) * SPRITE_DPR);
    const spriteCtx = sprite.getContext('2d'); if (!spriteCtx) { paintCube(ctx, value, cell, x, y); return; }
    spriteCtx.scale(SPRITE_DPR, SPRITE_DPR); paintCube(spriteCtx, value, cell, SPRITE_PAD, SPRITE_PAD);
    if (sprites.size >= MAX_SPRITES) sprites.clear(); // Only a window being resized makes this many sizes.
    sprites.set(key, sprite);
  }
  ctx.drawImage(sprite, x - SPRITE_PAD, y - SPRITE_PAD, sprite.width / SPRITE_DPR, sprite.height / SPRITE_DPR);
}

/** SG §20.1: every 6–9 s a cube gives a 160 ms, 2% squash. Returns the current amount, 0 to 0.02. */
export function cubeIdleSquash(elapsed: number, index: number): number {
  // spec-note: the period and phase come from the cell instead of a random timer, so nothing has to be stored per cube.
  const period = 6000 + (index * 1301) % 3000; const age = (elapsed + index * 1777) % period;
  return age < 160 ? 0.02 * Math.sin(Math.PI * age / 160) : 0;
}

/** A resting cube on the board. */
export function drawBoardCube(ctx: CanvasRenderingContext2D, value: 8 | 9, cell: number, x: number, y: number, squash: number): void {
  if (squash === 0) { drawCube(ctx, value, cell, x, y); return; }
  ctx.save(); ctx.translate(x + cell / 2, y + cell * 0.92); ctx.scale(1 + squash, 1 - squash); drawCube(ctx, value, cell, -cell / 2, -cell * 0.92); ctx.restore();
}

function paintCube(ctx: CanvasRenderingContext2D, value: 8 | 9, cell: number, x: number, y: number): void {
  const size=cell*.84;const ox=x+(cell-size)/2;const oy=y+(cell-size)/2;const r=cell*.18;
  const gradient=ctx.createLinearGradient(0,oy,0,oy+size);gradient.addColorStop(0,PALETTE.fx.sugar);gradient.addColorStop(1,PALETTE.ui.textSecondary);
  ctx.fillStyle=gradient;ctx.fill(roundRectPath(ox,oy,size,size,r));ctx.strokeStyle=value===9?PALETTE.ui.focusRing:PALETTE.ui.textDim;ctx.lineWidth=cell*(value===9?.07:.05);ctx.stroke(roundRectPath(ox,oy,size,size,r));
  ctx.fillStyle=PALETTE.light.specular;const glints:readonly (readonly [number,number,number])[]=[[.23,.2,.08],[.72,.4,.06],[.48,.76,.05]];for(const [dx,dy,radius] of glints){ctx.globalAlpha=.8;ctx.beginPath();ctx.moveTo(ox+dx*size,oy+dy*size-radius*cell);ctx.lineTo(ox+(dx+radius)*size,oy+dy*size);ctx.lineTo(ox+dx*size,oy+(dy+radius)*size);ctx.lineTo(ox+(dx-radius)*size,oy+dy*size);ctx.closePath();ctx.fill();}ctx.globalAlpha=1;
  if(value===9){ctx.fillStyle=PALETTE.ui.freeze;ctx.globalAlpha=.6;ctx.beginPath();ctx.moveTo(ox,oy);ctx.lineTo(ox+size,oy);ctx.lineTo(ox+size,oy+size*.34);for(let i=3;i>=0;i--)ctx.lineTo(ox+size*i/3,oy+size*(.34+(i%2)*.04));ctx.closePath();ctx.fill();ctx.globalAlpha=1;}
  ctx.strokeStyle=PALETTE.face.ink;ctx.globalAlpha=.55;ctx.lineWidth=Math.max(1,cell*.025);for(const ex of [.4,.6]){ctx.beginPath();ctx.arc(ox+size*ex,oy+size*.58,cell*.045,Math.PI,Math.PI*2);ctx.stroke();}ctx.beginPath();ctx.moveTo(ox+size*.45,oy+size*.69);ctx.lineTo(ox+size*.55,oy+size*.69);ctx.stroke();ctx.globalAlpha=1;
}

/** SG §20.1 preview: a cube in a line that would clear gets a line-glow outline; a hard cube also shows where it will crack. */
export function drawCubePreview(ctx: CanvasRenderingContext2D, value: 8 | 9, cell: number, x: number, y: number, alpha: number): void {
  const size = cell * 0.84; const ox = x + (cell - size) / 2; const oy = y + (cell - size) / 2;
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = PALETTE.fx.lineGlow; ctx.lineWidth = cell * 0.07;
  ctx.beginPath(); ctx.roundRect(ox, oy, size, size, cell * 0.18); ctx.stroke();
  if (value === 9) {
    ctx.strokeStyle = PALETTE.ui.focusRing; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ox + size * 0.56, oy);
    ctx.lineTo(ox + size * 0.44, oy + size * 0.14); ctx.lineTo(ox + size * 0.58, oy + size * 0.24); ctx.lineTo(ox + size * 0.47, oy + size * 0.38); ctx.stroke();
  }
  ctx.restore();
}
