import { describe, expect, it } from 'vitest';
import { computeLayout } from './layout';
import { PALETTE, type ThemeKey } from './palette';
import { sceneFrame } from './background';
import { ridgeNoise } from './scenery';

describe('scenery', () => {
  it('stands on the top edge of the board on a phone and keeps the light on the screen in every theme', () => {
    for (const theme of Object.keys(PALETTE.theme) as ThemeKey[]) for (const [w, h] of [[375, 667], [393, 852], [744, 1133], [1280, 800]] as const) {
      const layout = computeLayout(w, h); const frame = sceneFrame(w, h, layout, theme); if (layout.portrait) expect(Math.abs(frame.base - layout.board.y)).toBeLessThan(12); expect(frame.lightX).toBeGreaterThan(20); expect(frame.lightX).toBeLessThan(w - 20);
    }
  });
  it('draws the same smooth ridge every time', () => { for (let x = 0; x < 30; x += 0.37) { const y = ridgeNoise(x, 3); expect(y).toBe(ridgeNoise(x, 3)); expect(Math.abs(y)).toBeLessThanOrEqual(1); expect(Math.abs(ridgeNoise(x + 0.01, 3) - y)).toBeLessThan(0.08); } });
});
