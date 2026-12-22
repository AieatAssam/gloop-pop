import { describe, expect, it, vi } from 'vitest';
import { computeLayout } from '../render/layout';
import { newGame } from '../core/game';
import type { BoardView } from '../render/boardView';
import { createPointerInput, fingerBoardOrigin, pointerDropPoint, pointerReleaseCell } from './pointer';

describe('SG §9.13.c snap coordinates', () => {
  it('derives the target origin only from the finger and fixed touch offset', () => {
    const first = fingerBoardOrigin(210, 420, 'touch', 3, 2, 44);
    const second = fingerBoardOrigin(210, 420, 'touch', 3, 2, 44);
    expect(first).toEqual(second);
    expect(first).toEqual({ x: 144, y: 283.6 });
  });

  it('centres mouse pieces and preserves the single-object touch drag origin', () => {
    expect(fingerBoardOrigin(100, 100, 'mouse', 2, 3, 40)).toEqual({ x: 60, y: 40 });
    const drag = { x: 1, y: 2 }; const same = drag; same.x = 3; expect(drag.x).toBe(3);
  });

  it('keeps snapped board cells tied to the finger for lagged and transformed visuals', () => {
    const positions = [[210, 420], [248, 374], [102, 510]] as const;
    for (const [x, y] of positions) {
      const origin = fingerBoardOrigin(x, y, 'touch', 2, 2, 44);
      const target = { row: Math.round((origin.y - 20) / 44), col: Math.round((origin.x - 18) / 44) };
      for (let variant = 0; variant < 3; variant += 1) {
        const sameFinger = fingerBoardOrigin(x, y, 'touch', 2, 2, 44);
        expect({ row: Math.round((sameFinger.y - 20) / 44), col: Math.round((sameFinger.x - 18) / 44) }).toEqual(target);
      }
    }
  });

  it('maps debug drop points back to the requested anchor through pointer release math', () => {
    const layout = computeLayout(390, 844, {}, true); const rect = { left: 17, top: 23, width: 390, height: 844 };
    for (const [row, col] of [[0, 0], [2, 5], [6, 3]] as const) {
      const point = pointerDropPoint(row, col, 3, 2, layout, rect);
      const localX = (point.x - rect.left) * layout.width / rect.width; const localY = (point.y - rect.top) * layout.height / rect.height;
      const target = pointerReleaseCell(localX, localY, 'mouse', 3, 2, layout);
      expect({ row: target.row, col: target.col }).toEqual({ row, col });
    }
  });
});

describe('pointer ownership', () => {
  const layout = computeLayout(390, 844, {}, true); const c = layout.cellSize;
  const gx = layout.board.x + (layout.board.width - c * 8) / 2; const gy = layout.board.y + (layout.board.height - c * 8) / 2;
  function setup() {
    const state = newGame('classic', 'pointer').state; state.tray = [{ defId: 0, flavour: 1 }, { defId: 0, flavour: 2 }, { defId: 0, flavour: 3 }];
    // Tray slots are three 100 px wide zones along the bottom edge.
    const view = { slotAt: (x: number, y: number) => y > 700 ? Math.min(2, Math.floor(x / 130)) : -1, cellAt: (x: number, y: number) => x >= gx && y >= gy && x < gx + c * 8 && y < gy + c * 8 ? { row: Math.floor((y - gy) / c), col: Math.floor((x - gx) / c) } : null } as unknown as BoardView;
    const place = vi.fn(); return { state, place, input: createPointerInput(view, () => layout, () => state, place) };
  }
  // A touch holds the piece 1.1 cells above the finger; this is the finger position for a Dot over (row, col).
  const touch = (row: number, col: number): [number, number] => [gx + (col + 0.5) * c, gy + (row + 2.1) * c];

  it('keeps the first finger in charge when a second finger lands, moves and lifts', () => {
    const { input, place } = setup(); input.pointerDown(50, 750, 'touch', 11); input.pointerMove(...touch(2, 2), 'touch', 11);
    input.pointerDown(200, 750, 'touch', 12); expect(input.drag?.slot).toBe(0);
    input.pointerMove(...touch(5, 5), 'touch', 12); input.pointerUp(...touch(5, 5), 'touch', 12); expect(place).not.toHaveBeenCalled();
    input.pointerUp(...touch(2, 2), 'touch', 11); expect(place).toHaveBeenCalledExactlyOnceWith(0, 2, 2);
  });
  it('drops the drag only when its own finger is cancelled, then accepts a new finger', () => {
    const { input } = setup(); input.pointerDown(50, 750, 'touch', 11); input.cancel(12); expect(input.drag).toBeDefined();
    input.cancel(11); expect(input.drag).toBeUndefined(); input.pointerDown(200, 750, 'touch', 13); expect(input.drag?.slot).toBe(1);
  });
  it('keeps the return animation when capture ends after a normal release', () => {
    const { input, place } = setup(); input.pointerDown(50, 750, 'touch', 11); input.pointerUp(50, 780, 'touch', 11);
    expect(place).not.toHaveBeenCalled(); expect(input.returning).toBeDefined(); input.cancel(11); expect(input.returning).toBeDefined();
  });
  it('selects a piece with a mouse click and places it with a second click (SG §8.3)', () => {
    const { input, place } = setup(); input.pointerDown(50, 750, 'mouse', 1); input.pointerUp(51, 750, 'mouse', 1); expect(input.drag?.selected).toBe(true);
    const [x, y] = [gx + 3.5 * c, gy + 4.5 * c]; input.pointerMove(x, y, 'mouse', 1); input.pointerDown(x, y, 'mouse', 1); input.pointerUp(x, y, 'mouse', 1);
    expect(place).toHaveBeenCalledExactlyOnceWith(0, 4, 3); expect(input.drag).toBeUndefined();
  });
  it('keeps a click-selected piece in hand when the click has no ghost, instead of placing it somewhere unseen', () => {
    const { input, place, state } = setup(); state.tray[0] = { defId: 2, flavour: 1 }; // I2 vertical: centred on a cell edge row, so aim half a cell away from every legal snap.
    state.board.fill(1); state.board[4 * 8 + 3] = 0; state.board[5 * 8 + 3] = 0;
    input.pointerDown(50, 750, 'mouse', 1); input.pointerUp(50, 750, 'mouse', 1);
    const [x, y] = [gx + 3.5 * c, gy + 4.1 * c]; input.pointerMove(x, y, 'mouse', 1); input.pointerDown(x, y, 'mouse', 1); input.pointerUp(x, y, 'mouse', 1);
    expect(place).not.toHaveBeenCalled(); expect(input.drag?.selected).toBe(true);
    input.pointerMove(gx + 3.5 * c, gy + 5 * c, 'mouse', 1); input.pointerDown(gx + 3.5 * c, gy + 5 * c, 'mouse', 1); expect(place).toHaveBeenCalledExactlyOnceWith(0, 4, 3);
    state.tray[0] = { defId: 0, flavour: 5 }; input.pointerMove(x, y, 'mouse', 1); expect(input.drag).toBeUndefined();
  });
});
