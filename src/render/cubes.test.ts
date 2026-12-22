import { describe, expect, it } from 'vitest';
import { cubeIdleSquash, drawCubePreview } from './cubes';
import { PALETTE } from './palette';

function strokesFor(value: 8 | 9): { colour: string; width: number }[] {
  const strokes: { colour: string; width: number }[] = [];
  const context = { strokeStyle: '', lineWidth: 0, globalAlpha: 1, save() {}, restore() {}, beginPath() {}, roundRect() {}, moveTo() {}, lineTo() {}, stroke() { strokes.push({ colour: this.strokeStyle, width: this.lineWidth }); } };
  drawCubePreview(context as unknown as CanvasRenderingContext2D, value, 40, 0, 0, 1); return strokes;
}

describe('SG §20.1 cube preview', () => {
  it('outlines a sugar cube with the line glow only', () => {
    expect(strokesFor(8).map((stroke) => stroke.colour)).toEqual([PALETTE.fx.lineGlow]);
  });
  it('adds a 1 px focus-ring crack line to a hard cube', () => {
    expect(strokesFor(9)[1]).toEqual({ colour: PALETTE.ui.focusRing, width: 1 });
  });
});

describe('SG §20.1 idle squash', () => {
  it('is a short 2% squash once every 6 to 9 s for every cell', () => {
    for (let index = 0; index < 64; index += 1) {
      const starts: number[] = []; let previous = 1; let most = 0;
      for (let time = 0; time < 40_000; time += 10) { const squash = cubeIdleSquash(time, index); most = Math.max(most, squash); if (squash > 0 && previous === 0) starts.push(time); previous = squash; }
      expect(most).toBeLessThanOrEqual(0.02); expect(starts.length).toBeGreaterThan(3);
      for (let i = 1; i < starts.length; i += 1) { const gap = starts[i]! - starts[i - 1]!; expect(gap).toBeGreaterThanOrEqual(5980); expect(gap).toBeLessThanOrEqual(9020); }
    }
  });
});
