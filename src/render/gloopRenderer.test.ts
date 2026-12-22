import { afterEach, describe, expect, it, vi } from 'vitest';
import { PIECES } from '../core/pieces';
import { bodySpriteStats, drawGloop, MAX_BODY_SPRITE_PIXELS, pieceShape } from './gloopRenderer';
import { largestSquare } from '../core/gloops';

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

describe('body cache', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('stays inside its pixel budget through a long run of different big bodies, and never draws an emptied one', () => {
    const drawn: number[] = [];
    const noop = (): unknown => ({ addColorStop: () => undefined, setTransform: () => undefined });
    const makeContext = (): CanvasRenderingContext2D => {
      const own = new Map<PropertyKey, unknown>([['globalAlpha', 1], ['createImageData', undefined], ['drawImage', (image: { width: number }) => { drawn.push(image.width); }]]);
      const context: unknown = new Proxy({}, { get: (_target, key) => own.has(key) ? own.get(key) : noop, set: (_target, key, value) => { own.set(key, value); return true; } });
      return context as CanvasRenderingContext2D;
    };
    vi.stubGlobal('Path2D', class { moveTo(): void { /* no-op */ } lineTo(): void { /* no-op */ } quadraticCurveTo(): void { /* no-op */ } bezierCurveTo(): void { /* no-op */ } closePath(): void { /* no-op */ } arc(): void { /* no-op */ } ellipse(): void { /* no-op */ } roundRect(): void { /* no-op */ } addPath(): void { /* no-op */ } rect(): void { /* no-op */ } });
    vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: makeContext }) });
    const context = makeContext();
    for (let cell = 60; cell < 100; cell += 1) for (const flavour of [1, 2, 3] as const) {
      const cells = [0, 1, 2, 3, 8, 9, 10, 11, 16, 17, 18, 19];
      drawGloop(context, { flavour, cells, bfs: cells, largestSquare: largestSquare(cells) }, cell, 0, 0, 0);
      expect(bodySpriteStats().pixels).toBeLessThanOrEqual(MAX_BODY_SPRITE_PIXELS);
    }
    expect(bodySpriteStats().count).toBeGreaterThan(10); expect(Math.min(...drawn)).toBeGreaterThan(0);
  });
});
