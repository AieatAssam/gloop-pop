// SG §9.2–9.4: gloops on their way out. Each one stays a single jelly body with one face, and loses its cells one by one.
// spec-note: SG §9.4 pops square cells. The cell timing is kept, but the cells that are left close up into one smaller gloop, so it reads as jelly and not as tiles.
import type { Gloop } from '../../core/types';
import { largestSquare } from '../../core/gloops';
import { createSoftBody, type SoftBody } from './softBody';
import { easeInOutSine, easeInQuad } from '../easing';

/** A cell stays joined this long after its burst starts, then comes off as a drop. */
const CLING_MS = 34; export const BLOB_MS = 100; const FACE_MOVE_MS = 120; const FACE_STAY_MS = 30; const INHALE = 2.6; const RECOIL = 3.4;
export interface LeavingCell { cell: number; flavour: number; burstAt: number; line?: boolean }
/** The flash of a completed line, on the real clock. */
export interface BurstFlash { at: number; alpha: number }
/** Age runs from 0 to 1; the drift is in cells. */
export interface BurstBlob { cell: number; scale: number; age: number; driftX: number; driftY: number }
export interface BurstFrame { left: readonly number[]; blobs: readonly BurstBlob[]; square: Gloop['largestSquare'] | undefined; faceCell: number; alpha: number }
export interface BurstGloop { gloop: Gloop; body: SoftBody; burstAt: Map<number, number>; last: number; startedAt: number; endsAt: number; faceStops: readonly FaceStop[]; reduced: boolean; lineCells: number[]; flash: BurstFlash | undefined }

interface FaceStop { at: number; time: number; row: number; col: number; size: number }
/** Where the face goes as its body is eaten: straight towards the cell that goes last, and no smaller than the jelly round that cell asks for. */
export function planFace(home: Gloop['largestSquare'], burstAt: ReadonlyMap<number, number>, last: number): FaceStop[] {
  const leaves = (square: { row: number; col: number; size: number }): number => { let first = Infinity; for (let r = 0; r < square.size; r += 1) for (let c = 0; c < square.size; c += 1) first = Math.min(first, square.row + r < 0 || square.col + c < 0 || square.col + c > 7 ? -Infinity : burstAt.get((square.row + r) * 8 + square.col + c) ?? -Infinity); return first; };
  const end = { row: Math.floor(last / 8), col: last % 8, size: 1 }; const lastAt = burstAt.get(last)!; const stops: FaceStop[] = []; let square = { row: home.row, col: home.col, size: home.size };
  while (square.size > 1 || square.row !== end.row || square.col !== end.col) {
    const gone = leaves(square); let next = end; let nextGone = -Infinity;
    for (let size = square.size; size > 1 && next.size === 1; size -= 1) for (let r = 0; r < size; r += 1) for (let c = 0; c < size; c += 1) { const option = { row: end.row - r, col: end.col - c, size }; const until = leaves(option); if (until >= gone + FACE_STAY_MS && until > nextGone) { next = option; nextGone = until; } }
    // With no block left to sit on, the face draws in slowly instead of snapping small.
    stops.push({ at: gone - FACE_MOVE_MS * 0.55, time: next.size > 1 ? FACE_MOVE_MS : Math.max(FACE_MOVE_MS, (lastAt - gone) * 0.8), ...next }); square = next;
  }
  return stops;
}

/** Splits the cells of one move into connected gloops of one flavour. */
export function groupLeaving(cells: readonly LeavingCell[]): LeavingCell[][] {
  const byCell = new Map(cells.map((item) => [item.cell, item])); const groups: LeavingCell[][] = [];
  for (const first of cells) {
    if (!byCell.delete(first.cell)) continue; const group = [first];
    for (let i = 0; i < group.length; i += 1) { const { cell, flavour } = group[i]!; const col = cell % 8; for (const next of [cell - 8, cell + 8, col > 0 ? cell - 1 : -1, col < 7 ? cell + 1 : -1]) { const other = byCell.get(next); if (other && other.flavour === flavour) { byCell.delete(next); group.push(other); } } }
    groups.push(group);
  }
  return groups;
}

/** What is left of a gloop at a board time: the cells still joined, the blobs that just came off, and where the face is. */
export function burstFrame(item: BurstGloop, now: number): BurstFrame {
  if (item.reduced) return { left: item.gloop.cells, blobs: [], square: item.gloop.largestSquare, faceCell: item.last, alpha: Math.max(0, Math.min(1, (item.endsAt - now) / 150)) };
  const left: number[] = []; const blobs: BurstBlob[] = [];
  for (const cell of item.gloop.cells) { const age = now - item.burstAt.get(cell)!; if (age < CLING_MS) left.push(cell); else if (age < BLOB_MS) {
      // The drop flies away from the middle of the gloop, each one a little differently.
      const t = (age - CLING_MS) / (BLOB_MS - CLING_MS); const dx = cell % 8 + 0.5 - (item.body.col + item.body.width / 2); const dy = Math.floor(cell / 8) + 0.5 - (item.body.row + item.body.height / 2); const angle = Math.atan2(dy, dx) + ((cell * 37 % 11) / 11 - 0.5) * 1.1; const far = cell === item.last ? 0 : t * (0.26 + (cell * 53 % 7) / 7 * 0.22);
      blobs.push({ cell, scale: 0.92 * (1 - easeInQuad(t)), age: t, driftX: Math.cos(angle) * far, driftY: Math.sin(angle) * far });
    } }
  let square: BurstFrame['square'];
  if (left.includes(item.last)) { square = { ...item.gloop.largestSquare }; for (const stop of item.faceStops) { const t = easeInOutSine(Math.min(1, Math.max(0, (now - Math.max(item.startedAt, stop.at)) / stop.time))); if (t <= 0) break; square.row += (stop.row - square.row) * t; square.col += (stop.col - square.col) * t; square.size += (stop.size - square.size) * t; } }
  return { left, blobs, square, faceCell: item.last, alpha: 1 };
}

export function createBurstGloops() {
  const items: BurstGloop[] = []; let lastNow = -1;
  return {
    items: items as readonly BurstGloop[],
    add(cells: readonly LeavingCell[], now: number, reduced: boolean, motionAt?: (cell: number) => SoftBody | undefined, flash?: BurstFlash): void {
      for (const group of groupLeaving(cells)) {
        const indexes = group.map((item) => item.cell).sort((a, b) => a - b); let last = group[0]!; for (const item of group) if (item.burstAt > last.burstAt) last = item;
        const body = createSoftBody(indexes);
        if (!reduced) { const seen = new Set<SoftBody>(); for (const cell of indexes) { const before = motionAt?.(cell); if (before && !seen.has(before)) { seen.add(before); body.inherit(before); } } body.swell(body.col + body.width / 2, body.row + body.height / 2, INHALE, 1e6); }
        const square = largestSquare(indexes); const burstAt = new Map(group.map((item) => [item.cell, item.burstAt]));
        items.push({ gloop: { flavour: group[0]!.flavour as Gloop['flavour'], cells: indexes, bfs: indexes, largestSquare: square }, body, burstAt, last: last.cell, startedAt: now, faceStops: reduced ? [] : planFace(square, burstAt, last.cell), endsAt: last.burstAt + (reduced ? 0 : BLOB_MS), reduced, lineCells: group.filter((item) => item.line).map((item) => item.cell).sort((a, b) => a - b), flash });
      }
    },
    step(now: number): void {
      const dt = lastNow < 0 ? 0 : Math.min(50, Math.max(0, now - lastNow));
      for (let i = items.length - 1; i >= 0; i -= 1) {
        const item = items[i]!; if (now >= item.endsAt) { items.splice(i, 1); continue; } if (item.reduced) continue;
        // Every cell that goes lets the rest of the jelly spring back.
        for (const [cell, at] of item.burstAt) if (at <= now && at > lastNow) { item.body.swell(cell % 8 + 0.5, Math.floor(cell / 8) + 0.5, RECOIL, 1.6); }
        item.body.step(dt / 1000);
      }
      lastNow = now;
    },
    clear(): void { items.length = 0; lastNow = -1; },
  };
}
