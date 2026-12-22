import { describe, expect, it } from 'vitest';
import { visiblePlacementCells } from './placementLayer';

describe('SG §9.13.e placement layer', () => {
  it('never draws cells removed by the same move', () => {
    const visible = visiblePlacementCells([1, 2, 9, 10], [2, 10, 18]);
    expect(visible).toEqual([1, 9]);
    expect(visible.filter((cell) => [2, 10, 18].includes(cell))).toEqual([]);
  });
});
