import { describe, expect, it } from 'vitest';
import { computeLayout, landscapeScale } from './layout';
import { dailyHudLines } from './hudView';
import { adventureGoalRects } from './goalStrip';

describe('HUD geometry on iPhone and iPad', () => {
  it('scales the landscape panel offsets with the board', () => {
    expect(landscapeScale(computeLayout(1280, 800))).toBe(1);
    expect(landscapeScale(computeLayout(1133, 744))).toBeCloseTo(1133 / 1280, 3);
    expect(landscapeScale(computeLayout(390, 844))).toBe(1);
  });
  it.each([[320, 568, 0, 0], [360, 640, 0, 0], [375, 667, 0, 0], [402, 874, 62, 34], [440, 956, 62, 34], [744, 1133, 0, 20], [320, 1000, 0, 20]])('keeps the Daily lines between the score and the board at %i×%i', (w, h, top, bottom) => {
    const layout = computeLayout(w, h, { top, bottom }, false, true); const rows = dailyHudLines(layout);
    expect(rows.score - 36).toBeGreaterThanOrEqual(top); // the digits stay on the screen
    for (const gap of [rows.best - rows.score, rows.tray - rows.best, rows.flavour - rows.tray]) expect(gap).toBeGreaterThanOrEqual(rows.size * 0.95);
    expect(rows.flavour + 3).toBeLessThanOrEqual(layout.board.y);
  });
  it.each([[1133, 744], [1366, 1024], [1280, 800]])('stacks Adventure goals inside the left panel at %i×%i', (w, h) => {
    const layout = computeLayout(w, h, { bottom: 20 }, true); const rects = adventureGoalRects(layout, 2);
    for (const r of rects) { expect(r.x).toBeGreaterThanOrEqual(layout.score.x); expect(r.x + r.width).toBeLessThanOrEqual(layout.score.x + layout.score.width); }
    expect(rects[1]!.y).toBeGreaterThanOrEqual(rects[0]!.y + rects[0]!.height);
    expect(rects[1]!.y + rects[1]!.height).toBeLessThan(layout.combo.y + 34 * landscapeScale(layout) - 12);
  });
  it('keeps portrait goals side by side in the goal strip', () => {
    const layout = computeLayout(375, 667, {}, true); const rects = adventureGoalRects(layout, 3);
    expect(rects[0]!.x).toBeGreaterThanOrEqual(12); expect(rects[2]!.x + rects[2]!.width).toBeLessThanOrEqual(363);
    expect(rects[1]!.x).toBeCloseTo(rects[0]!.x + rects[0]!.width + 8, 5);
  });
});
