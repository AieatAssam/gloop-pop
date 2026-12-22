import { describe, expect, it } from 'vitest';
import { PIECES } from '../core/pieces';
import { pieceShape } from './gloopRenderer';

describe('pieceShape (SG §6.1)', () => {
  it('keeps every piece face inside its own body', () => {
    for (const { cells } of PIECES) {
      const shape = pieceShape(cells); const { row, col, size } = shape.square; expect(size).toBeGreaterThan(0);
      for (let dr = 0; dr < size; dr += 1) for (let dc = 0; dc < size; dc += 1) expect(shape.cells).toContain((row + dr) * 8 + col + dc);
    }
  });
  it('gives a 3×3 piece a face for its full size', () => { expect(pieceShape(PIECES[10]!.cells).square).toEqual({ row: 0, col: 0, size: 3 }); });
  it('keeps the outline of a merged body that reaches left of and above the piece', () => {
    expect(pieceShape([[0, 0], [0, -1], [-1, -1]])).toEqual({ cells: [9, 8, 0], square: { row: 1, col: 0, size: 1 }, minRow: -1, minCol: -1 });
  });
});
