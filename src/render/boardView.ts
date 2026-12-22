// SG §7.2, §8.4, §5.3, §9.13.c–g: mould tray, spring-held piece and pop anticipation.
import { ART_DENSITY } from './density';
import { components, largestSquare } from '../core/gloops';
import { PIECES } from '../core/pieces';
import { canPlace, previewPlacement } from '../core/game';
import type { GameEvent, GameState, Piece, Preview } from '../core/types';
import { FLAVOUR_KEYS, PALETTE } from './palette';
import { jellyPath, jellyShape } from './jellyPaint';
import { withAlpha } from './colour';
import { drawGloop, drawGloopTopper, drawPiece, setGaze } from './gloopRenderer';
import { cubeIdleSquash, drawBoardCube, drawCubePreview } from './cubes';
import { roundRectPath } from './silhouette';
import { S } from '../ui/strings';
import { PORTRAIT_TRAY_GAP, PORTRAIT_TRAY_MARGIN, portraitTraySlotWidth, type Layout, type Rect } from './layout';
import { easeOutBack, easeInBack, easeInQuad } from './easing';
import { nearMissFacts, type NearMissFacts } from '../core/nearMiss';
import { spring, type SpringState } from './fx/spring';
import { visiblePlacementCells } from './fx/placementLayer';
import { createJellyBodies } from './jellyBodies';
import { createSoftBody, type SoftBody } from './fx/softBody';
import { getEquippedTheme } from './themes';
import { drawOutlineGhost, previewPlan } from './dragGhost';
import type { Gloop } from '../core/types';

export interface SlotView { rect: Rect; piece: Piece | null; cell: number }
export interface ReturnView { slot: number; defId: number; flavour: Piece['flavour']; x: number; y: number; alpha: number; scale: number; lift: number }
export interface BoardView {
  draw(context: CanvasRenderingContext2D, layout: Layout, state: GameState, worldNow: number, drag?: DragView, demo?: string, gameOverAt?: number, boardNow?: number, realNow?: number, returning?: ReturnView, reducedMotion?: boolean, hitScale?: number, boardDt?: number): SlotView[];
  receive(events: readonly GameEvent[], boardNow: number, state: GameState, worldNow?: number, placementOrigin?: { x: number; y: number }, reducedMotion?: boolean, layout?: Layout): void;
  cellAt(x: number, y: number, layout: Layout): { row: number; col: number } | null;
  slotAt(x: number, y: number, layout: Layout, state: GameState): number;
  /** The piece in the hand, drawn after the HUD so no label covers it. */
  drawHeld(ctx: CanvasRenderingContext2D): void;
  /** The soft body that covers a cell right now, so a bursting gloop can take over its motion. */
  bodyAt(cell: number): SoftBody | undefined;
  /** Presses a finger into the gloop at a point. Returns its size in cells, or 0 when there is no gloop there. */
  press(id: number, x: number, y: number, layout: Layout): number;
  pull(id: number, x: number, y: number, layout: Layout): boolean;
  /** Lets go. Without an id every finger lets go. Returns the size of the released gloop, or 0. */
  letGo(id?: number): number;
}
export interface DragView { slot: number; x: number; y: number; pointerType: string; selected: boolean; row?: number; col?: number; ghostRow?: number; ghostCol?: number; /** pointer drags: the unsnapped release cell (the same cell pointerUp resolves before snapping), kept even when invalid so the outline ghost can show it. */ spotRow?: number; spotCol?: number; drawX?: number; drawY?: number; tilt?: number; stretch?: number; stretchAngle?: number; shear?: number; pickupScale?: number; lift?: number; grabSx?: number; grabSy?: number; ghostAlpha?: number; ghostScale?: number; ghostTargetAlpha?: number; ghostFadeLeft?: number; ghostValid?: boolean; reducedMotion?: boolean }
const DRAW_TWEEN = { entry: 250, trayStep: 60, trayDeal: 240, ghostFade: 60, waveStep: 12, waveLife: 250 } as const;
export function placementTravelProgress(ageMs: number, reducedMotion: boolean): number { return reducedMotion ? 1 : Math.min(1, Math.max(0, ageMs / 60)); }

export function createBoardView(): BoardView {
  let boardCache: HTMLCanvasElement | undefined; let boardCacheKey = ''; let previousTrayCount = -1; let trayDealAt = -1;
  let slotLightTheme = ''; const slotLightGradients: (CanvasGradient | undefined)[] = []; const slotLightGeometry: { y: number; height: number }[] = [];
  let previousSeed: string | undefined; let previousBoard: number[] | undefined; let waveGroups: ReturnType<typeof components> = []; let waveAt = -1; let cachedBoard: readonly number[] | undefined; let currentGroups: ReturnType<typeof components> = []; let showcaseGroups: ReturnType<typeof components> | undefined;
  const trayBody = (slot: number, piece: Piece): SoftBody => { const known = trayBodies[slot]; if (known && known.piece === piece) return known.body; const body = createSoftBody(PIECES[piece.defId]!.cells.map(([row, col]) => row * 8 + col)); trayBodies[slot] = { piece, body }; return body; };
  let placement: { piece: Piece; cells: readonly number[]; row: number; col: number; at: number; originX: number; originY: number; startScale: number; shape: readonly (readonly [number, number])[]; reduced: boolean; landed: boolean; land: (dx: number, dy: number) => void } | undefined;
  const bodies = createJellyBodies(); let travelGroups: Gloop[] | undefined; const trayBodies: ({ piece: Piece; body: SoftBody } | undefined)[] = [undefined, undefined, undefined]; let lastRealNow = -1; let nextFidgetAt = 1800; let fidget = 0;
  let gazeWeight = 0; let gazeX = 0; let gazeY = 0; let gazeUntil = -1; let pressX = 0; let pressY = 0; let heldVx = 0; let heldVy = 0; let heldSlot = -1; let heldX = 0; let heldY = 0; let lastWorldNow = 0; let held: ((ctx: CanvasRenderingContext2D) => void) | undefined;
  let entryAt = -1;
  let lossNearMiss: NearMissFacts | undefined;
  const heldShadows = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>();
  let keyboardHeld: { slot: number; x: SpringState; y: SpringState } | undefined; let keyboardAt = -1; const dealing: (Piece | undefined)[] = [undefined, undefined, undefined]; let returnSlot = -1;
  const ghostCells: number[] = [];
  let releasedGhost: { piece: Piece; preview: Preview; row: number; col: number; alpha: number; scale: number; at: number } | undefined;
  const happyUntil = new Map<number, number>(); const grinUntil = new Map<number, number>(); let allClearUntil = -1;
  const slotsFor = (layout: Layout, state: GameState): SlotView[] => {
    const result: SlotView[] = [];
    for (let i = 0; i < 3; i += 1) {
      const rect = traySlotRect(i, layout); const cell = layout.trayCellSize;
      result.push({ rect, piece: state.tray[i] ?? null, cell });
    }
    return result;
  };
  return {
    draw(ctx, layout, state, worldNow, drag, demo = '', gameOverAt = -1, boardNow = worldNow, realNow = worldNow, returning, reducedMotion = false, hitScale = 1, boardDt = 0) {
      const elapsed = worldNow; held = undefined;
      if (demo === 'faces') { drawFaceDemo(ctx, layout, elapsed); return []; }
      const board = layout.board; const c = layout.cellSize; const gx = board.x + (board.width - c * 8) / 2; const gy = board.y + (board.height - c * 8) / 2;
      if (!layout.portrait) drawDesktopPanelBacking(ctx, layout);
      const firstBoardFrame = previousSeed === undefined;
      if (previousSeed !== undefined && previousSeed !== state.seed) { waveGroups = previousBoard ? components(previousBoard) : []; waveAt = elapsed; bodies.clear(); travelGroups = undefined; placement = undefined; }
      previousSeed = state.seed; previousBoard = state.board;
      const theme = getEquippedTheme(); const key = `${board.width}:${board.height}:${c}:${theme}`;
      if (!boardCache || boardCacheKey !== key) { boardCache = createBoardLayer(board.width, board.height, c, theme); boardCacheKey = key; }
      ctx.drawImage(boardCache, board.x - BOARD_MARGIN * c, board.y - BOARD_MARGIN * c, boardCache.width / BOARD_DPR, boardCache.height / BOARD_DPR);
      if (demo === 'board') { if (!showcaseGroups) showcaseGroups = showcase(); if (currentGroups !== showcaseGroups) currentGroups = showcaseGroups; } else if (cachedBoard !== state.board) { currentGroups = components(state.board); cachedBoard = state.board; }
      const filled = state.board.reduce((sum, value) => sum + (value > 0 ? 1 : 0), 0);
      if (firstBoardFrame && (state.mode === 'daily' || state.mode === 'tutorial') && state.moves === 0 && filled > 0) entryAt = elapsed;
      lastWorldNow = elapsed; const realDt = lastRealNow < 0 ? 0 : Math.min(50, Math.max(0, realNow - lastRealNow)); lastRealNow = realNow;
      if (placement && !placement.landed && (placement.reduced || boardNow - placement.at >= TRAVEL_MS)) { placement.landed = true; travelGroups = undefined; }
      bodies.sync(travelGroups ?? currentGroups);
      if (placement?.landed) { const { originX, originY, row, col, piece, reduced, land } = placement; if (!reduced) { const def = PIECES[piece.defId]!; const dx = gx + (col + def.w / 2) * c - originX; const dy = gy + (row + def.h / 2) * c - originY; const length = Math.hypot(dx, dy); land(length > c * 0.3 ? dx / length : 0, length > c * 0.3 ? dy / length : 1); placement = undefined; } }
      if (!reducedMotion && state.status === 'playing' && realNow > nextFidgetAt) { nextFidgetAt = realNow + 1100 + 900 * Math.abs(Math.sin(fidget * 12.9)); fidget += 1; const pick = bodies.entries.length ? bodies.entries[fidget * 7 % bodies.entries.length] : undefined; if (pick && !pick.body.awake) pick.body.shiver(1.5, fidget); if (fidget % 3 === 0) { const piece = state.tray[fidget % 9 / 3]; if (piece && drag?.slot !== fidget % 9 / 3) trayBody(fidget % 9 / 3, piece).shiver(1.5, fidget); } }
      bodies.step(boardNow, boardDt / 1000, realDt / 1000); if (reducedMotion) for (const entry of bodies.entries) entry.body.release();
      const wantsGaze = drag && drag.pointerType !== 'keyboard' ? 1 : bodies.holding ? 0.8 : gazeUntil > realNow ? 0.8 : 0; if (drag && drag.pointerType !== 'keyboard') { gazeX = drag.x; gazeY = drag.y - (drag.pointerType === 'touch' ? c * 1.6 : 0); } else if (bodies.holding) { gazeX = pressX; gazeY = pressY; } gazeWeight += (wantsGaze - gazeWeight) * (1 - Math.exp(-realDt / 90)); setGaze(gazeX, gazeY, gazeWeight);
      const faceOf = (anchor: number, body: SoftBody): string => (body.dent?.strength ?? 0) > 0.4 ? 'squished' : state.status === 'over' ? elapsed - gameOverAt >= 300 ? 'dizzy' : 'worried' : state.combo >= 8 ? 'starEyes' : (happyUntil.get(anchor) ?? -1) > elapsed || allClearUntil > elapsed ? 'happy' : state.status === 'stuck' || filled >= 45 ? 'worried' : (grinUntil.get(anchor) ?? -1) > elapsed ? 'grin' : 'idle';
      const hitJitter = hitScale < 1 && !reducedMotion ? 0.03 * c * (1 - hitScale) : 0; const shakeX = Math.sin(realNow * 0.1885) * hitJitter; const shakeY = Math.sin(realNow * 0.1885 + 1) * hitJitter;
      // A held gloop bulges over its neighbours, so it is drawn last.
      for (let pass = 0; pass < 3; pass += 1) for (const { gloop, anchor, body } of bodies.entries) {
        // The last pass draws the toppers, so no neighbour ever covers one.
        if (pass < 2 && (pass === 1) !== (body.hold !== undefined)) continue;
        const centreX = gx + (body.col + body.width / 2) * c; const footY = gy + (body.row + body.height) * c; let scaleX = 1; let scaleY = 1; let pivotY = footY;
        // SG §6.5: breathing, stretched from the foot. Bigger gloops breathe slower and less.
        if (!reducedMotion && state.status !== 'over') { const breath = 0.011 / Math.sqrt(body.height) * Math.sin(elapsed / (3000 + 220 * gloop.cells.length) * Math.PI * 2 + anchor * 1.7); scaleY = 1 + breath; scaleX = 1 - breath * 0.6; }
        if (entryAt >= 0) { const t = Math.min(1, Math.max(0, (elapsed - entryAt - (body.row + body.col) * 15) / 250)); const grow = easeOutBack(t); scaleX *= grow; scaleY *= grow; pivotY = footY - body.height * c / 2; }
        const px = body.awake ? centreX + shakeX : centreX; const py = body.awake ? pivotY + shakeY : pivotY;
        ctx.save(); ctx.translate(px, py); ctx.scale(scaleX, scaleY); if (pass === 2) drawGloopTopper(ctx, gloop, c, gx - centreX, gy - pivotY, elapsed, body, (cell) => (state.board[cell] ?? 0) > 0); else { setGaze(gazeX - px, gazeY - py, gazeWeight); drawGloop(ctx, gloop, c, gx - centreX, gy - pivotY, elapsed, faceOf(anchor, body), 1, false, body, false); } ctx.restore();
      }
      for (let index = 0; index < 64; index += 1) { const value = state.board[index]; if (value === 8 || value === 9) drawBoardCube(ctx, value, c, gx + (index % 8) * c, gy + Math.floor(index / 8) * c, reducedMotion ? 0 : cubeIdleSquash(elapsed, index)); }
      if (placement) drawTravel();
      if (entryAt >= 0 && elapsed - entryAt > DRAW_TWEEN.entry + 240) entryAt = -1;
      if (waveAt >= 0) { for (let i = waveGroups.length - 1; i >= 0; i -= 1) { const old = waveGroups[i]!; let minRow = 8; let minCol = 8; for (const cell of old.cells) { minRow = Math.min(minRow, Math.floor(cell / 8)); minCol = Math.min(minCol, cell % 8); } const age = elapsed - waveAt - (minRow + minCol) * 12; if (age >= 250) { if (i === 0) { waveGroups = []; waveAt = -1; } continue; } if (age < 0) continue; const t = age / 250; const scale = Math.max(0, 1 - easeInBack(t)); const centreX = gx + (minCol + 1) * c; const centreY = gy + (minRow + 1) * c; ctx.save(); ctx.translate(centreX, centreY); ctx.scale(scale, scale); drawGloop(ctx, old, c, gx - centreX, gy - centreY, elapsed, 'popping'); ctx.restore(); } }
      if (state.status === 'over' && lossNearMiss?.pieceOneCellShort && gameOverAt >= 0) { const age = elapsed - gameOverAt - 200; if (age >= 0 && age < 700) { const fact = lossNearMiss.pieceOneCellShort; const piece = state.tray[fact.slot]; const def = piece ? PIECES[piece.defId]! : undefined; const pulse = 0.5 + 0.5 * Math.sin(age / 350 * Math.PI * 2); if (def) { ctx.save(); ctx.fillStyle = PALETTE.face.eyeWhite; ctx.strokeStyle = PALETTE.face.eyeWhite; ctx.lineWidth = Math.max(2, c * 0.045); for (const [dr, dc] of def.cells) { const x = gx + (fact.col + dc) * c; const y = gy + (fact.row + dr) * c; ctx.globalAlpha = 0.12; ctx.fill(roundRectPath(x + 3, y + 3, c - 6, c - 6, c * 0.2)); ctx.globalAlpha = 0.65 + pulse * 0.25; ctx.stroke(roundRectPath(x + 3, y + 3, c - 6, c - 6, c * 0.2)); } ctx.restore(); } for (const [dr, dc] of def?.cells ?? []) { const blockedRow = fact.row + dr; const blockedCol = fact.col + dc; const blocked = (state.board[blockedRow * 8 + blockedCol] ?? 0) > 0; if (blocked) { ctx.save(); ctx.globalAlpha = pulse; ctx.strokeStyle = PALETTE.fx.popPreview; ctx.lineWidth = c * 0.07; ctx.beginPath(); ctx.arc(gx + (blockedCol + 0.5) * c, gy + (blockedRow + 0.5) * c, c * (0.28 + 0.08 * pulse), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); } } } }
      setGaze(0, 0, 0); const slotViews = slotsFor(layout, state);
      if (previousTrayCount !== state.traysDealt) { previousTrayCount = state.traysDealt; trayDealAt = realNow; if (!reducedMotion) for (let i = 0; i < 3; i += 1) { const piece = state.tray[i]; if (piece) dealing[i] = piece; } }
      slotViews.forEach((slot, i) => {
        const r = slot.rect;
        // SG §8.2 tray wells: keep the specified translucent frameDark fill and add a soft interior lift for legibility.
        ctx.fillStyle = PALETTE.theme[getEquippedTheme()].frameDark; ctx.globalAlpha = slot.piece ? 0.42 : 0.35; ctx.fill(roundRectPath(r.x, r.y, r.width, r.height, 18));
        let slotLight = slotLightGradients[i]; const geometry = slotLightGeometry[i]; if (!slotLight || !geometry || slotLightTheme !== theme || geometry.y !== r.y || geometry.height !== r.height) { slotLight = ctx.createLinearGradient(0, r.y, 0, r.y + r.height); slotLight.addColorStop(0, withAlpha(PALETTE.theme[getEquippedTheme()].frameLight, 0.24)); slotLight.addColorStop(0.42, withAlpha(PALETTE.theme[getEquippedTheme()].frame, 0.08)); slotLight.addColorStop(1, withAlpha(PALETTE.theme[getEquippedTheme()].frameDark, 0)); slotLightGradients[i] = slotLight; if (i === 2) slotLightTheme = theme; slotLightGeometry[i] = { y: r.y, height: r.height }; }
        ctx.globalAlpha = 0.72; ctx.fillStyle = slotLight; ctx.fill(roundRectPath(r.x + 2, r.y + 2, r.width - 4, r.height - 4, 16)); ctx.globalAlpha = 1;
        if (!slot.piece || drag?.slot === i || returning?.slot === i) return;
        const def = PIECES[slot.piece.defId]!; const pc = Math.min(slot.cell, r.width / 5.4, r.height / 5.4); const fit = hasFit(state, slot.piece); const x = r.x + (r.width - def.w * pc) / 2; const y = r.y + (r.height - def.h * pc) / 2;
        const stuckShake = !fit && state.status === 'over' && gameOverAt >= 0 && elapsed - gameOverAt < 300 ? Math.sin((elapsed - gameOverAt) / 300 * Math.PI * 6) * 6 : 0;
        const dealAge = realNow - trayDealAt - i * 60; const dealProgress = trayDealAt < 0 ? 1 : Math.min(1, Math.max(0, dealAge / 240)); const dealScale = trayDealAt < 0 ? 1 : 0.6 + 0.4 * easeOutBack(dealProgress); const dealY = dealAge < 240 ? -0.6 * pc * (1 - dealProgress) : 0;
        const body = trayBody(i, slot.piece); if (dealing[i] === slot.piece && dealAge >= 150) { dealing[i] = undefined; body.land(0.9); } if (reducedMotion) body.release(); else body.step(realDt / 1000);
        const tx = x + def.w * pc / 2; const ty = y + def.h * pc / 2 + dealY; const breath = reducedMotion ? 0 : 0.012 * Math.sin(elapsed / 3300 * Math.PI * 2 + i * 2.1);
        ctx.save(); ctx.translate(tx, ty + def.h * pc / 2); ctx.scale(dealScale * (1 - breath * 0.6), dealScale * (1 + breath)); setGaze(gazeX - tx, gazeY - ty - def.h * pc / 2, gazeWeight); drawPiece(ctx, slot.piece.flavour, def.cells, pc, -def.w * pc / 2 + stuckShake, -def.h * pc, elapsed, !fit && state.status === 'over' ? 'sad' : fit ? 'idle' : 'worried', fit ? 1 : 0.75, !fit, body); ctx.restore(); setGaze(0, 0, 0);
      });
      if (drag) {
        const piece = state.tray[drag.slot]; if (piece) {
          const def = PIECES[piece.defId]!; const pc = c; const px = drag.pointerType === 'touch' ? drag.x - def.w * pc / 2 : drag.x - def.w * pc / 2; const py = drag.pointerType === 'touch' ? drag.y - def.h * pc - c * 1.1 : drag.y - def.h * pc / 2;
          // spec-note: The preview uses the same snapped cell that pointer.ts resolves for a release (drag.row/col), so the held piece's colour and the landing ghost never disagree with where the piece lands. Raw floor-based cell lookup is kept only for the keyboard path, which sets drag.row/col itself.
          const cell = drag.row !== undefined && drag.col !== undefined ? { row: drag.row, col: drag.col } : null; const valid = !!cell && canPlace(state, drag.slot, cell.row, cell.col); const previewRow = drag.ghostRow ?? cell?.row; const previewCol = drag.ghostCol ?? cell?.col; const ghostValid = previewRow !== undefined && previewCol !== undefined && canPlace(state, drag.slot, previewRow, previewCol); const preview: Preview | null = ghostValid ? previewPlacement(state, drag.slot, previewRow, previewCol) : null;
          // SG §8.3/§8.4: an invalid spot shows an outline-only ghost on the cells under the piece. Keyboard uses its own cell; a pointer uses the unsnapped release cell (spotRow/spotCol).
          const spotRow = drag.pointerType === 'keyboard' ? drag.row : drag.spotRow; const spotCol = drag.pointerType === 'keyboard' ? drag.col : drag.spotCol;
          const plan = previewPlan(valid, spotRow, spotCol, def.cells, ghostCells);
          if (preview && previewRow !== undefined && previewCol !== undefined) { const alpha = drag.ghostAlpha ?? (valid ? GHOST_ALPHA : 0); if (alpha > 0.001) drawPreview(ctx, state, piece, preview, previewRow, previewCol, gx, gy, c, elapsed, alpha, drag.ghostScale ?? 1); if (!releasedGhost) releasedGhost = { piece, preview, row: previewRow, col: previewCol, alpha, scale: drag.ghostScale ?? 1, at: realNow }; else { releasedGhost.piece = piece; releasedGhost.preview = preview; releasedGhost.row = previewRow; releasedGhost.col = previewCol; releasedGhost.alpha = alpha; releasedGhost.scale = drag.ghostScale ?? 1; releasedGhost.at = realNow; } }
          if (drag.pointerType === 'keyboard') { const targetX = gx + (drag.col ?? 0) * c; const targetY = gy + (drag.row ?? 0) * c; if (!keyboardHeld || keyboardHeld.slot !== drag.slot) keyboardHeld = { slot: drag.slot, x: { x: targetX, v: 0 }, y: { x: targetY, v: 0 } }; const dt = keyboardAt < 0 ? 0 : Math.max(0, Math.min(50, realNow - keyboardAt)) / 1000; keyboardAt = realNow; spring(keyboardHeld.x, targetX, 12, 0.8, dt); spring(keyboardHeld.y, targetY, 12, 0.8, dt); drawPiece(ctx, piece.flavour, def.cells, pc, keyboardHeld.x.x, keyboardHeld.y.x, elapsed, valid ? 'excited' : 'worried', valid ? 0.46 : 0.28); }
          else {
            const drawX = drag.drawX ?? px; const drawY = drag.drawY ?? py; const lift = drag.lift ?? 0;
            const anchorX = drawX + def.w * pc / 2; const anchorY = drag.pointerType === 'touch' ? drawY + def.h * pc : drawY + def.h * pc / 2;
            const shadowLift = drag.reducedMotion ? 1 : lift; const visualLift = drag.reducedMotion ? 0 : lift;
            const body = trayBody(drag.slot, piece); if (!reducedMotion && realDt > 0) carry(drag.slot, body, drawX, drawY, c, realDt / 1000);
            held = (ctx) => {
            drawHeldShadow(ctx, heldShadows, piece.defId, def.cells, pc, drawX + pc * 0.03 * shadowLift, drawY + pc * (0.05 + 0.12 * shadowLift), shadowLift, def.w, def.h);
            ctx.save(); ctx.translate(anchorX, anchorY - pc * 0.08 * visualLift); ctx.rotate(drag.tilt ?? 0); ctx.scale(drag.pickupScale ?? 1, drag.pickupScale ?? 1);
            drawPiece(ctx, piece.flavour, def.cells, pc, drawX - anchorX, drawY - anchorY, elapsed, valid ? 'excited' : 'worried', 1, false, reducedMotion ? undefined : body); ctx.restore();
            // The landing spot stays readable over the solid held piece: the piece's own light where it fits, a plain outline where it does not.
            if (valid && preview && previewRow !== undefined && previewCol !== undefined) drawLandingOutline(ctx, piece, previewRow, previewCol, gx, gy, c, drag.ghostAlpha === undefined ? 1 : drag.ghostAlpha / GHOST_ALPHA);
            else if (plan === 'outline') drawOutlineGhost(ctx, ghostCells, gx, gy, c, 1 - (drag.ghostAlpha ?? 0) / GHOST_ALPHA);
            };
          }
          // A pointer's outline is drawn with the held piece, on top of it (see `held`).
          if (plan === 'outline' && drag.pointerType === 'keyboard') drawOutlineGhost(ctx, ghostCells, gx, gy, c, 1);
        }
      }
      else if (releasedGhost) { const age = realNow - releasedGhost.at; if (age >= 60) releasedGhost = undefined; else drawPreview(ctx, state, releasedGhost.piece, releasedGhost.preview, releasedGhost.row, releasedGhost.col, gx, gy, c, elapsed, releasedGhost.alpha * (1 - age / 60), releasedGhost.scale); }
      if (!drag && heldSlot >= 0) { trayBodies[heldSlot]?.body.drag(0, 0); heldSlot = -1; }
      if (drag?.pointerType !== 'keyboard') keyboardHeld = undefined;
      if (!returning && returnSlot >= 0) { trayBodies[returnSlot]?.body.land(0.8); returnSlot = -1; } if (returning && !reducedMotion) returnSlot = returning.slot;
      if (returning) { const piece = state.tray[returning.slot]; if (piece) { const def = PIECES[returning.defId]!; const shownCell = c * returning.scale; const body = trayBody(returning.slot, piece); if (!reducedMotion) body.step(realDt / 1000); held = (ctx) => { drawHeldShadow(ctx, heldShadows, returning.defId, def.cells, c, returning.x + c * 0.03 * returning.lift, returning.y + c * (0.05 + 0.12 * returning.lift), returning.lift, def.w, def.h, returning.scale); ctx.save(); ctx.globalAlpha = returning.alpha; ctx.translate(returning.x + def.w * shownCell / 2, returning.y + def.h * shownCell / 2); ctx.scale(returning.scale, returning.scale); drawPiece(ctx, returning.flavour, def.cells, c, -def.w * c / 2, -def.h * c / 2, worldNow, 'idle', 1, false, body); ctx.restore(); }; } }
      return slotViews;

      /** SG §9.13.e: the piece winds up, slams in and stretches along its path. It keeps the wobble it had in the hand. */
      function drawTravel(): void {
        if (!placement) return; const { piece, shape, originX, originY, startScale, reduced, at } = placement; const def = PIECES[piece.defId]!; const age = boardNow - at;
        if (reduced) { if (age >= 150) { placement = undefined; return; } const alpha = Math.min(1, age / 150); ctx.save(); ctx.globalAlpha = 0.5 * (1 - alpha); ctx.fillStyle = PALETTE.light.flash; for (const index of placement.cells) ctx.fill(roundRectPath(gx + (index % 8) * c + 2, gy + Math.floor(index / 8) * c + 2, c - 4, c - 4, c * 0.28)); ctx.restore(); return; }
        const dx = gx + (placement.col + def.w / 2) * c - originX; const dy = gy + (placement.row + def.h / 2) * c - originY; const distance = Math.hypot(dx, dy); const near = distance < c * 0.3;
        const windUp = Math.min(1, age / 20) * c * 0.05; const slam = easeInQuad(Math.min(1, Math.max(0, (age - 20) / (TRAVEL_MS - 20)))); const backX = near ? 0 : -dx / distance * windUp; const backY = near ? -windUp : -dy / distance * windUp;
        const scale = startScale + (1 - startScale) * Math.min(1, age / TRAVEL_MS); const stretch = near ? 1 : 1 + Math.min(0.16, 0.07 * distance / c) * slam; const angle = Math.atan2(dy, dx); const known = trayBodies.find((entry) => entry?.piece === piece);
        ctx.save(); ctx.translate(originX + backX + (dx - backX) * slam, originY + backY + (dy - backY) * slam); ctx.rotate(angle); ctx.scale(stretch, 1 / stretch); ctx.rotate(-angle); ctx.scale(scale, scale);
        if (shape.length) drawPiece(ctx, piece.flavour, shape, c, -def.w * c / 2, -def.h * c / 2, elapsed, 'excited', 1, false, shape.length === def.cells.length ? known?.body : undefined); ctx.restore();
      }
    },
    receive(events, boardNow, state, worldNow = boardNow, placementOrigin, reducedMotion = false, layout) { const groups = components(state.board); cachedBoard = state.board; currentGroups = groups; if (state.status === 'over') lossNearMiss = nearMissFacts(state); else lossNearMiss = undefined; for (const event of events) {
      if (event.type === 'allClear') allClearUntil = worldNow + 700;
      if (event.type === 'placed') {
        const removed: number[] = [];
        for (const entry of events) if (entry.type === 'cleared') removed.push(...entry.cells); else if (entry.type === 'popped') for (const group of entry.gloops) removed.push(...group.cells);
        let row = 8; let col = 8; for (const index of event.cells) { row = Math.min(row, Math.floor(index / 8)); col = Math.min(col, index % 8); }
        const def = PIECES[event.piece.defId]!; const placedCells = visiblePlacementCells(event.cells, removed); const c = layout?.cellSize ?? 44; const slot = layout ? traySlotRect(event.slot, layout) : { x: 0, y: 0, width: 0, height: 0 };
        const hover = keyboardHeld?.slot === event.slot ? { x: keyboardHeld.x.x, y: keyboardHeld.y.x } : placementOrigin;
        // Until the piece lands, the board is drawn without it.
        if (!reducedMotion) { const waiting = [...state.board]; for (const cell of placedCells) waiting[cell] = 0; travelGroups = components(waiting); }
        const landing = placedCells; const strength = 0.75 + 0.5 / Math.sqrt(event.cells.length);
        placement = { piece: event.piece, cells: placedCells, row, col, at: boardNow, originX: hover ? hover.x + def.w * c / 2 : slot.x + slot.width / 2, originY: hover ? hover.y + def.h * c / 2 : slot.y + slot.height / 2, startScale: hover ? 1 : (layout?.trayCellSize ?? c) / c, shape: placedCells.map((index) => [Math.floor(index / 8) - row, index % 8 - col] as const), reduced: reducedMotion, landed: false,
          land(dx, dy) {
            const midX = col + def.w / 2; const midY = row + def.h / 2; const hit = landing.length ? bodies.at(landing[0]!) : undefined;
            if (hit) { const share = Math.sqrt(landing.length / hit.gloop.cells.length); hit.body.land(strength * Math.max(0.35, share), dx); if (share < 0.98) for (const cell of landing) hit.body.push(cell % 8 + 0.5, Math.floor(cell / 8) + 0.5, dx * 4.5 / Math.sqrt(landing.length), Math.max(0.3, dy) * 6 / Math.sqrt(landing.length)); }
            // The thud travels outwards through the tray.
            for (const entry of bodies.entries) {
              if (entry === hit) continue; let best = 99; let nearX = 0; let nearY = 0; for (const cell of entry.gloop.cells) { const x = cell % 8 + 0.5; const y = Math.floor(cell / 8) + 0.5; const gapX = Math.max(col - x, 0, x - col - def.w); const gapY = Math.max(row - y, 0, y - row - def.h); const gap = Math.hypot(gapX, gapY); if (gap < best) { best = gap; nearX = x; nearY = y; } }
              const awayX = nearX - midX; const awayY = nearY - midY; const length = Math.hypot(awayX, awayY) || 1; const force = 5.2 * Math.exp(-best * 0.62); if (force < 0.35) continue; bodies.schedule(TRAVEL_MS + boardNow + best * 26, () => { entry.body.push(nearX, nearY, awayX / length * force, awayY / length * force); });
            }
          } };
        gazeX = layout ? layout.board.x + (layout.board.width - c * 8) / 2 + (col + def.w / 2) * c : 0; gazeY = layout ? layout.board.y + (layout.board.height - c * 8) / 2 + (row + def.h / 2) * c : 0; gazeUntil = lastRealNow + 700;
      }
      // Jelly next to a gap flinches when its neighbour bursts.
      if ((event.type === 'cleared' || event.type === 'popped') && !reducedMotion) {
        const gone = event.type === 'cleared' ? event.cells : event.gloops.flatMap((group) => [...group.cells]); const delay = event.type === 'cleared' ? 110 : 260;
        for (const cell of gone) for (const [dr, dc] of SIDES) { const r = Math.floor(cell / 8) + dr; const k = cell % 8 + dc; if (r < 0 || r > 7 || k < 0 || k > 7 || !(state.board[r * 8 + k]! > 0)) continue; bodies.schedule(boardNow + delay, () => { bodies.at(r * 8 + k)?.body.push(k + 0.5 - dc * 0.5, r + 0.5 - dr * 0.5, dc * 2.6, dr * 2.6); }); }
      }
      if (event.type === 'cleared') for (const group of groups) if (group.cells.some((cell) => event.cells.some((clearCell) => Math.abs(cell % 8 - clearCell % 8) + Math.abs(Math.floor(cell / 8) - Math.floor(clearCell / 8)) <= 2))) happyUntil.set(Math.min(...group.cells), worldNow + 700);
      if (event.type === 'placed' && event.mergedInto.length > 0) for (const group of groups) if (event.cells.some((cell) => group.cells.includes(cell))) grinUntil.set(Math.min(...group.cells), worldNow + 800);
    } },
    bodyAt(cell) { return bodies.at(cell)?.body; },
    cellAt(x, y, layout) {
      const c = layout.cellSize; const gx = layout.board.x + (layout.board.width - c * 8) / 2; const gy = layout.board.y + (layout.board.height - c * 8) / 2;
      const col = Math.floor((x - gx) / c); const row = Math.floor((y - gy) / c);
      return row >= 0 && row < 8 && col >= 0 && col < 8 ? { row, col } : null;
    },
    slotAt(x, y, layout, state) { return slotsFor(layout, state).findIndex((slot) => x >= slot.rect.x && x <= slot.rect.x + slot.rect.width && y >= slot.rect.y && y <= slot.rect.y + slot.rect.height && !!slot.piece); },
    drawHeld(ctx) { held?.(ctx); },
    press(id, x, y, layout) { const c = layout.cellSize; const entry = bodies.press(id, (x - layout.board.x - (layout.board.width - c * 8) / 2) / c, (y - layout.board.y - (layout.board.height - c * 8) / 2) / c); pressX = x; pressY = y; if (!entry) return 0; return entry.gloop.cells.length; },
    pull(id, x, y, layout) { const c = layout.cellSize; if (!bodies.move(id, (x - layout.board.x - (layout.board.width - c * 8) / 2) / c, (y - layout.board.y - (layout.board.height - c * 8) / 2) / c)) return false; pressX = x; pressY = y; return true; },
    letGo(id) { const entry = bodies.release(id); if (!entry) return 0; happyUntil.set(entry.anchor, lastWorldNow + 600); return entry.gloop.cells.length; },
  };

  /** The hand's acceleration swings the jelly it carries. */
  function carry(slot: number, body: SoftBody, x: number, y: number, c: number, dt: number): void {
    if (heldSlot !== slot) { heldSlot = slot; heldX = x; heldY = y; heldVx = 0; heldVy = 0; body.land(-0.7); }
    const vx = (x - heldX) / c / dt; const vy = (y - heldY) / c / dt; const limit = (value: number): number => Math.max(-330, Math.min(330, value)); body.drag(limit((vx - heldVx) / dt * 1.5), limit((vy - heldVy) / dt * 1.5)); heldX = x; heldY = y; heldVx = vx; heldVy = vy; body.step(dt);
  }
}
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const TRAVEL_MS = 60;
/** The board layer is drawn at twice the size, with room for its shadow, in cells. */
const BOARD_DPR = ART_DENSITY; const BOARD_MARGIN = 0.8;

// SG §11.3: desktop HUD and tray each sit on an opaque panel backing.
function drawDesktopPanelBacking(ctx: CanvasRenderingContext2D, layout: Layout): void {
  const panel = (x: number, y: number, width: number, height: number): void => {
    ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = PALETTE.ui.panelSolid; ctx.strokeStyle = PALETTE.ui.panelBorder; ctx.lineWidth = 2;
    ctx.fill(roundRectPath(x, y, width, height, 24)); ctx.stroke(roundRectPath(x, y, width, height, 24));
    // A soft light along the top edge that runs out round the corners.
    const lit = ctx.createLinearGradient(0, y, 0, y + 40); lit.addColorStop(0, PALETTE.ui.panelHighlight); lit.addColorStop(1, withAlpha(PALETTE.light.specular, 0)); ctx.strokeStyle = lit; ctx.lineWidth = 1.5; ctx.stroke(roundRectPath(x + 1.5, y + 1.5, width - 3, height - 3, 22.5)); ctx.restore();
  };
  panel(layout.score.x, layout.score.y, layout.score.width, layout.score.height); // spec-note: both side panels are as tall as the board, so the three line up.
  panel(layout.tray.x, layout.tray.y, layout.tray.width, layout.tray.height);
}

function createBoardLayer(width: number, height: number, c: number, themeKey: keyof typeof PALETTE.theme): HTMLCanvasElement {
  const theme = PALETTE.theme[themeKey]; const margin = BOARD_MARGIN * c; const layer = document.createElement('canvas'); layer.width = Math.ceil((width + margin * 2) * BOARD_DPR); layer.height = Math.ceil((height + margin * 2) * BOARD_DPR); const ctx = layer.getContext('2d');
  if (!ctx) return layer; ctx.scale(BOARD_DPR, BOARD_DPR); ctx.translate(margin, margin);
  const x = (width - c * 8) / 2; const y = (height - c * 8) / 2; const outer = roundRectPath(0, 0, width, height, c * 0.55); const wellRadius = c * 0.38; const well = roundRectPath(x - 2, y - 2, c * 8 + 4, c * 8 + 4, wellRadius);
  ctx.save(); ctx.fillStyle = theme.frameDark; ctx.shadowColor = PALETTE.light.shadowDeep; ctx.shadowBlur = c * 0.9; ctx.shadowOffsetY = c * 0.44; ctx.fill(outer); ctx.restore();
  // The frame is a rounded silicone rim: lit on its top edge, darker as it turns down.
  const frame = ctx.createLinearGradient(0, 0, 0, height); frame.addColorStop(0, theme.frameLight); frame.addColorStop(0.12, theme.frame); frame.addColorStop(0.9, theme.frame); frame.addColorStop(1, theme.frameDark); ctx.fillStyle = frame; ctx.fill(outer);
  ctx.save(); ctx.clip(outer); ctx.lineWidth = c * 0.09; const rim = ctx.createLinearGradient(0, 0, 0, height); rim.addColorStop(0, withAlpha(PALETTE.light.specular, 0.34)); rim.addColorStop(0.2, withAlpha(PALETTE.light.specular, 0.07)); rim.addColorStop(1, withAlpha(PALETTE.light.specular, 0.03)); ctx.strokeStyle = rim; ctx.stroke(outer); ctx.restore();
  ctx.fillStyle = theme.well; ctx.fill(well);
  // Inner shadow: the rim stands above the well.
  ctx.save(); ctx.clip(well); ctx.strokeStyle = PALETTE.light.shadowDeep; ctx.lineWidth = c * 0.5; ctx.shadowColor = PALETTE.light.shadowDeep; ctx.shadowBlur = c * 0.42; ctx.shadowOffsetY = c * 0.16; ctx.stroke(roundRectPath(x - 2 - c * 0.25, y - 2 - c * 0.25, c * 8.5 + 4, c * 8.5 + 4, wellRadius + c * 0.25)); ctx.restore();
  // Light caught by the lower lip of the well. It fades up the sides, so no end shows.
  const lip = ctx.createLinearGradient(0, y + c * 7.2, 0, y + c * 8 + 3); lip.addColorStop(0, withAlpha(theme.frameLight, 0)); lip.addColorStop(1, withAlpha(theme.frameLight, 0.7)); ctx.strokeStyle = lip; ctx.lineWidth = Math.max(1, c * 0.035); ctx.stroke(well);
  for (let i = 0; i < 64; i += 1) {
    // Each cell is a shallow dish: shaded under its top lip, catching light on the bottom one.
    const cx = x + (i % 8) * c; const cy = y + Math.floor(i / 8) * c; const inset = c * 0.07; const size = c - inset * 2; const dish = roundRectPath(cx + inset, cy + inset, size, size, c * 0.26);
    ctx.fillStyle = theme.cell; ctx.fill(dish); ctx.save(); ctx.clip(dish);
    const shade = ctx.createLinearGradient(0, cy + inset, 0, cy + c - inset); shade.addColorStop(0, withAlpha(theme.cellShade, 0.95)); shade.addColorStop(0.34, withAlpha(theme.cellShade, 0)); shade.addColorStop(0.72, withAlpha(theme.cellLight, 0)); shade.addColorStop(1, withAlpha(theme.cellLight, 0.6)); ctx.fillStyle = shade; ctx.fillRect(cx, cy, c, c); ctx.restore();
  }
  return layer;
}

function drawHeldShadow(ctx: CanvasRenderingContext2D, cache: Map<string, [HTMLCanvasElement, HTMLCanvasElement]>, defId: number, cells: readonly (readonly [number, number])[], c: number, x: number, y: number, lift: number, widthCells: number, heightCells: number, pieceScale = 1): void {
  const key = `${defId}:${c}`; let sprites = cache.get(key);
  if (!sprites) {
    const margin = Math.ceil(c * 0.34); const make = (blur: number): HTMLCanvasElement => {
      const layer = document.createElement('canvas'); layer.width = Math.ceil(widthCells * c + margin * 2); layer.height = Math.ceil(heightCells * c + margin * 2);
      const shadow = layer.getContext('2d'); if (shadow) { shadow.fillStyle = PALETTE.light.shadowDeep; shadow.shadowColor = PALETTE.light.shadowDeep; shadow.shadowBlur = blur; shadow.beginPath(); for (const [row, col] of cells) shadow.roundRect(margin + col * c + 1, margin + row * c + 1, c - 2, c - 2, c * 0.18); shadow.fill(); }
      return layer;
    };
    sprites = [make(c * 0.05), make(c * 0.16)]; cache.set(key, sprites);
  }
  const margin = Math.ceil(c * 0.34); const alpha = 0.45 - 0.15 * lift; const scale = 1 + 0.06 * lift; const blend = Math.min(1, Math.max(0, lift));
  ctx.save(); ctx.globalAlpha = alpha * (1 - blend); ctx.drawImage(sprites[0], x - margin * pieceScale, y - margin * pieceScale, sprites[0].width * scale * pieceScale, sprites[0].height * scale * pieceScale);
  ctx.globalAlpha = alpha * blend; ctx.drawImage(sprites[1], x - margin * pieceScale, y - margin * pieceScale, sprites[1].width * scale * pieceScale, sprites[1].height * scale * pieceScale); ctx.restore();
}

export function traySlotRect(index: number, layout: Layout): Rect {
  if (layout.portrait) { const width = portraitTraySlotWidth(layout.tray.width, layout.board.width); const gap = PORTRAIT_TRAY_GAP; const total = width * 3 + gap * 2; const x = layout.tray.x + (layout.tray.width - total) / 2 + index * (width + gap); return { x, y: layout.tray.y + PORTRAIT_TRAY_MARGIN, width, height: Math.max(80, layout.tray.height - PORTRAIT_TRAY_MARGIN * 2) }; }
  const width = layout.tray.width; const height = layout.tray.height / 3 - 8; return { x: layout.tray.x, y: layout.tray.y + index * (height + 12), width, height };
}
function hasFit(state: GameState, piece: Piece): boolean { return Array.from({ length: 64 }, (_, i) => canPlace(state, state.tray.indexOf(piece), Math.floor(i / 8), i % 8)).some(Boolean); }
/** SG §8.4: the landing ghost fill alpha. Valid positions only; an invalid position draws no fill. */
// spec-note: Raised from 0.32 to 0.45 so the landing cells read under the lifted piece, plus a thin outline in the piece's flavour.light (SG §8.4).
export const GHOST_ALPHA = 0.45;
// spec-note: The held piece is solid jelly and can cover its landing cells, which hides the ghost fill. The landing outline is drawn again on top of the held piece (flavour.light, at least 2 px) so the snapped target stays visible while a valid drag is held (SG §8.4).
function drawLandingOutline(ctx: CanvasRenderingContext2D, piece: Piece, row: number, col: number, gx: number, gy: number, c: number, strength: number): void {
  const def = PIECES[piece.defId]!; const inks = PALETTE.flavour[FLAVOUR_KEYS[piece.flavour - 1]!];
  ctx.save(); ctx.translate(gx, gy); ctx.globalAlpha = 0.9 * Math.max(0, Math.min(1, strength)); ctx.strokeStyle = inks.light; ctx.lineWidth = Math.max(2, c * 0.05);
  ctx.stroke(jellyPath(jellyShape(def.cells.map(([dr, dc]) => (row + dr) * 8 + col + dc)), c));
  ctx.restore();
}
function drawPreview(ctx: CanvasRenderingContext2D, state: GameState, piece: Piece, preview: Preview, row: number, col: number, gx: number, gy: number, c: number, elapsed: number, alpha: number, scale: number): void {
  const def = PIECES[piece.defId]!; const cx = gx + (col + def.w / 2) * c; const cy = gy + (row + def.h / 2) * c; const inks = PALETTE.flavour[FLAVOUR_KEYS[piece.flavour - 1]!]; const seen = Math.min(1, alpha / GHOST_ALPHA); const shape = jellyPath(jellyShape(def.cells.map(([dr, dc]) => (row + dr) * 8 + col + dc)), c);
  // Lines that will clear glow under the ghost.
  const pulse = 0.5 + 0.5 * Math.sin(elapsed / 150); ctx.save(); ctx.fillStyle = PALETTE.fx.lineGlow; ctx.globalAlpha = seen * (0.1 + 0.06 * pulse);
  for (const r of preview.rows) ctx.fill(roundRectPath(gx, gy + r * c, c * 8, c, c * 0.34)); for (const k of preview.cols) ctx.fill(roundRectPath(gx + k * c, gy, c, c * 8, c * 0.34)); ctx.restore();
  ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(gx - cx, gy - cy); ctx.fillStyle = inks.base; ctx.globalAlpha = alpha; ctx.fill(shape, 'evenodd'); ctx.strokeStyle = inks.light; ctx.lineWidth = c * 0.05; ctx.globalAlpha = seen * 0.75; ctx.stroke(shape); ctx.restore();
  const outline = (group: readonly number[]): void => { ctx.save(); ctx.translate(gx, gy); ctx.stroke(jellyPath(jellyShape([...group].sort((a, b) => a - b)), c)); ctx.restore(); };
  ctx.save(); ctx.lineJoin = 'round'; ctx.globalAlpha = seen * (0.55 + 0.45 * pulse); ctx.strokeStyle = PALETTE.fx.popPreview; ctx.lineWidth = c * (0.06 + 0.02 * pulse);
  const cleared = new Set<number>(); for (const r of preview.rows) for (let column = 0; column < 8; column += 1) cleared.add(r * 8 + column); for (const column of preview.cols) for (let rowIndex = 0; rowIndex < 8; rowIndex += 1) cleared.add(rowIndex * 8 + column);
  for (const index of cleared) { const value = state.board[index]; if (value === 8 || value === 9) drawCubePreview(ctx, value, c, gx + (index % 8) * c, gy + Math.floor(index / 8) * c, Math.min(1, alpha / GHOST_ALPHA)); }
  for (const group of preview.popping) {
    outline(group); let count = 0; let totalX = 0; let totalY = 0;
    for (const index of group) { const x = gx + (index % 8) * c; const y = gy + Math.floor(index / 8) * c; if (!cleared.has(index)) { count += 1; totalX += x + c / 2; totalY += y + c / 2; } }
    if (count) { const label = S.extraPopCount(count); ctx.font = `800 ${Math.max(14, c * 0.36)}px "Baloo 2", sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = PALETTE.fx.numberOutline; ctx.fillStyle = PALETTE.ui.textPrimary; ctx.strokeText(label, totalX / count, totalY / count); ctx.fillText(label, totalX / count, totalY / count); }
  }
  if (preview.rows.length === 0 && preview.cols.length === 0) {
    ctx.globalAlpha = 0.7 * seen; ctx.strokeStyle = inks.light; ctx.lineWidth = c * 0.05;
    for (const group of preview.mergeTargets) outline(group);
  }
  ctx.restore();
}
function showcase() {
  const specs: [number, number[]][] = [[1, [0, 8, 16]], [2, [5, 6, 13]], [3, [18, 19, 26, 27]], [4, [31, 39, 47]], [5, [36, 37, 38, 44, 45, 46, 52, 53, 54]], [6, [40, 41, 42, 48, 50, 56, 57, 58]], [7, [61, 62, 63]]];
  return specs.map(([flavour, cells]) => ({ flavour: flavour as 1 | 2 | 3 | 4 | 5 | 6 | 7, cells, bfs: cells, largestSquare: largestSquare(cells) }));
}
function drawFaceDemo(ctx: CanvasRenderingContext2D, layout: Layout, elapsed: number): void {
  const expressions = ['idle', 'happy', 'grin', 'excited', 'worried', 'sad', 'popping', 'dizzy', 'sleep', 'starEyes']; const cell = Math.min(34, layout.width / 9); const colW = layout.width / 7; const rowH = (layout.height - 84) / expressions.length;
  for (let flavour = 1; flavour <= 7; flavour += 1) for (let row = 0; row < expressions.length; row += 1) {
    const gloop = { flavour: flavour as 1 | 2 | 3 | 4 | 5 | 6 | 7, cells: [0], bfs: [0], largestSquare: { row: 0, col: 0, size: 1 } };
    const x = colW * (flavour - 0.5) - cell / 2; const y = 58 + rowH * row + (rowH - cell) / 2;
    drawGloop(ctx, gloop, cell, x, y, elapsed, expressions[row]);
  }
}
