import { describe, expect, it } from 'vitest';
import { components } from '../core/gloops';
import { createJellyBodies } from './jellyBodies';

const board = (cells: Record<number, number>): number[] => Array.from({ length: 64 }, (_, i) => cells[i] ?? 0);

describe('jelly bodies', () => {
  it('keeps a gloop that did not change and passes motion on when it grows', () => {
    const bodies = createJellyBodies(); bodies.sync(components(board({ 0: 1, 1: 1, 9: 2 }))); const red = bodies.at(0)!; const green = bodies.at(9)!; red.body.land(1); bodies.step(0, 1 / 60, 1 / 60);
    bodies.sync(components(board({ 0: 1, 1: 1, 2: 1, 9: 2 }))); expect(bodies.at(9)).toBe(green); expect(bodies.at(0)).not.toBe(red); expect(bodies.at(0)!.body.awake).toBe(true);
  });
  it('lets a squeezed gloop push its neighbour', () => {
    const bodies = createJellyBodies(); bodies.sync(components(board({ 0: 1, 1: 1, 2: 2, 3: 2 }))); expect(bodies.press(1, 1.5, 0.5)).toBeDefined(); bodies.move(1, 2.6, 0.5);
    for (let i = 0; i < 20; i += 1) bodies.step(i * 16, 0, 1 / 60);
    expect(bodies.at(2)!.body.awake).toBe(true); expect(bodies.at(2)!.body.sample(2, 0.5, { x: 0, y: 0 }).x).toBeGreaterThan(0.02);
  });
  it('presses only where a gloop is, once per gloop, and releases by finger', () => {
    const bodies = createJellyBodies(); bodies.sync(components(board({ 0: 1 }))); expect(bodies.press(1, 5, 5)).toBeUndefined(); expect(bodies.press(1, -1, 0)).toBeUndefined();
    expect(bodies.press(1, 0.5, 0.5)).toBeDefined(); expect(bodies.press(2, 0.4, 0.5)).toBeUndefined(); expect(bodies.release(2)).toBeUndefined(); expect(bodies.holding).toBe(true); expect(bodies.release(1)).toBeDefined(); expect(bodies.holding).toBe(false);
  });
  it('drops the finger when its gloop is gone', () => { const bodies = createJellyBodies(); bodies.sync(components(board({ 0: 1 }))); bodies.press(1, 0.5, 0.5); bodies.sync(components(board({}))); expect(bodies.holding).toBe(false); expect(bodies.move(1, 1, 1)).toBe(false); });
});
