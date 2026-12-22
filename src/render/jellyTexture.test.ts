import { describe, expect, it } from 'vitest';
import { outlineDistance, outlineSegments } from './jellyTexture';

describe('jelly surface', () => {
  it('measures depth from the outer rim only, not from the joints between cells', () => {
    const wide = outlineSegments([0, 1, 2]); const middle = outlineDistance(wide, true, 1, 0.5); const edge = outlineDistance(wide, true, 1, 0.06);
    expect(middle).toBeGreaterThan(edge); expect(outlineDistance(wide, true, 1.5, 0.5)).toBeCloseTo(middle, 1);
  });
  it('does not join cells on opposite board edges', () => { expect(outlineSegments([7, 8]).length).toBe(outlineSegments([0]).length * 2); });
});
