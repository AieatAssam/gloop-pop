// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { calmSpot, chooseStackLabel, createTextSprites, labelFit, stackTop } from './texts';
import { S } from '../../ui/strings';
import { PALETTE } from '../palette';

describe('SG §9.13.g label stack', () => {
  it('stays on the pop when the board there is empty', () => {
    const spot = calmSpot(new Array<number>(64).fill(0), 272, 272, 120, 60); expect(spot).toEqual({ x: 272, top: 242 });
  });
  it('moves off a crowded spot to empty cells nearby, inside the board', () => {
    const board = new Array<number>(64).fill(0); for (let cell = 24; cell < 40; cell += 1) board[cell] = 1; const spot = calmSpot(board, 272, 272, 120, 60);
    expect(spot.top + 60 <= 24 + 3 * 68 || spot.top - 24 >= 5 * 68).toBe(true); expect(spot.top).toBeGreaterThanOrEqual(2 * 68); expect(spot.top + 60).toBeLessThanOrEqual(7 * 68); expect(Math.abs(spot.top - 242)).toBeLessThan(140);
  });
  it('handles a stack as wide as the board', () => { expect(calmSpot([], 20, 272, 540, 60).x).toBe(272); });
  it('uses one first-time label in place of the event label', () => {
    expect(chooseStackLabel('Mega Pop', 'First Mega Pop!')).toBe('First Mega Pop!');
    expect(chooseStackLabel('Double', '')).toBe('Double');
  });
  it('clamps the stack inside the board and centres it if the range is empty', () => {
    expect(stackTop(20, 100, 0, 544, 68)).toBe(136);
    expect(stackTop(530, 100, 0, 544, 68)).toBe(376);
    expect(stackTop(20, 500, 0, 544, 68)).toBe(22);
  });
  it('fits long labels including the 1.2 pop overshoot at phone and desktop cell sizes', () => {
    const labels = [...Object.values(S).filter((value): value is string => typeof value === 'string'), S.pointsPop(6242), S.coinBonus(160), S.lineCount(8)];
    for (const cell of [44, 68]) for (const label of labels) {
      const measured = label.length * 72 * 0.62 + 72 * 0.6;
      const fit = labelFit(measured, cell, cell === 68 ? 1.3 : 1, 0.92 * 8 * cell);
      expect(measured * cell / 68 * (cell === 68 ? 1.3 : 1) * fit * 1.2).toBeLessThanOrEqual(0.92 * 8 * cell + 1e-8);
    }
  });
  it('keeps the centre stack below the top-lane text for every board centroid', () => {
    const laneBottom = 0.9 * 68 + 48;
    for (const y of [0, 68, 272, 476, 544]) expect(stackTop(y, 180, 0, 544, 68)).toBeGreaterThan(laneBottom);
  });
});

describe('text sprite cache bound', () => {
  it('never holds more than 128 label sprites, however many distinct points values a long run shows', () => {
    const stub = new Proxy({}, { get: (_target, key) => (key === 'measureText' ? () => ({ width: 40 }) : () => undefined) });
    const proto = HTMLCanvasElement.prototype; const original = Object.getOwnPropertyDescriptor(proto, 'getContext')!;
    Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: () => stub });
    try {
      const labels = createTextSprites();
      for (let points = 1; points <= 400; points += 1) labels.add(`+${points}`, 40, PALETTE.ui.textPrimary, 0, 0, 0);
      expect(labels.cacheSize()).toBeLessThanOrEqual(128);
      expect(labels.cacheSize()).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(proto, 'getContext', original);
    }
  });
});
