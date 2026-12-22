import { describe, expect, it } from 'vitest';
import { createSoftBody, wobbleFrequency, type SoftBody } from './softBody';

const SQUARE = [18, 19, 26, 27];
const at = (body: SoftBody, x: number, y: number) => body.sample(x, y, { x: 0, y: 0 });
const run = (body: SoftBody, seconds: number): void => { for (let t = 0; t < seconds; t += 1 / 60) body.step(1 / 60); };

describe('soft body', () => {
  it('sleeps until something touches it, and settles back to its own shape', () => {
    const body = createSoftBody(SQUARE); expect(body.awake).toBe(false);
    body.land(1); body.step(1 / 60); expect(body.awake).toBe(true); expect(at(body, 3, 2).y).toBeGreaterThan(0);
    run(body, 4); expect(body.awake).toBe(false); expect(at(body, 3, 2)).toEqual({ x: 0, y: 0 });
  });
  it('squashes flat and bulges sideways when it lands', () => {
    const body = createSoftBody(SQUARE); body.land(1); run(body, 0.05);
    expect(at(body, 3, 2).y).toBeGreaterThan(0.05); expect(at(body, 4, 3.5).x).toBeGreaterThan(0.03); expect(at(body, 2, 3.5).x).toBeLessThan(-0.03);
  });
  it('follows a finger near it, holds the far side, and springs past its shape on release', () => {
    const body = createSoftBody([24, 25, 26, 27, 28]); body.press(4.5, 3.5); body.pull(0, -1); run(body, 0.5);
    expect(at(body, 4.5, 3.5).y).toBeLessThan(-0.25); expect(Math.abs(at(body, 0.5, 3.5).y)).toBeLessThan(0.1);
    body.release(); let overshoot = 0; for (let i = 0; i < 40; i += 1) { body.step(1 / 60); overshoot = Math.max(overshoot, at(body, 4.5, 3.5).y); }
    expect(overshoot).toBeGreaterThan(0.03);
  });
  it('stays within its limits however hard it is hit, at any frame time', () => {
    const body = createSoftBody(SQUARE); for (let i = 0; i < 30; i += 1) { body.push(3, 3, 400, -400); body.swell(3, 3, 300, 4); body.step(i % 2 ? 0.5 : 0.001); }
    for (const value of [...body.state.ux, ...body.state.uy]) { expect(Number.isFinite(value)).toBe(true); expect(Math.abs(value)).toBeLessThanOrEqual(0.63); }
  });
  it('swells away from a point and hands its motion to the body that replaces it', () => {
    const body = createSoftBody(SQUARE); body.swell(3, 3, 3, 1e6); run(body, 0.04); expect(at(body, 2, 2).x).toBeLessThan(0); expect(at(body, 4, 4).x).toBeGreaterThan(0);
    const next = createSoftBody([18, 26]); next.inherit(body); expect(next.awake).toBe(true); expect(next.state.ux[0]).toBe(body.state.ux[0]);
  });
  it('wobbles slower the bigger it is', () => { expect(wobbleFrequency(1)).toBeGreaterThan(wobbleFrequency(24)); });
});
