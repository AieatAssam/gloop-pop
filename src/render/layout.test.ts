import { describe, expect, it } from 'vitest';
import { computeLayout, toastPoint } from './layout';

describe('responsive layout', () => {
  it.each([[390, 844], [1280, 800], [360, 640], [768, 1024], [844, 390]])('fits %i×%i viewport', (width, height) => {
    const layout = computeLayout(width, height);
    expect(layout.width).toBe(width);
    expect(layout.height).toBe(height);
    expect(layout.board.width).toBe(layout.board.height);
    expect(layout.board.width % 8).toBe(0);
    expect(layout.cellSize).toBe((layout.board.width - (layout.portrait ? 16 : 16 * Math.min(width / 1280, height / 800))) / 8);
    expect(layout.board.x).toBeGreaterThanOrEqual(0);
    expect(layout.board.x + layout.board.width).toBeLessThanOrEqual(width);
  });

  it('uses portrait reference board metrics and splits free vertical space', () => {
    const layout = computeLayout(390, 844);
    expect(layout.portrait).toBe(true);
    expect(layout.board).toEqual({ x: 11, y: 196, width: 368, height: 368 });
    expect(layout.cellSize).toBe(44);
    expect(layout.gaps.a).toBe(26);
    expect(layout.gaps.b).toBe(26);
    expect(layout.gaps.c).toBe(52);
  });

  it('keeps portrait content in a centred column on a sideways phone', () => {
    const layout = computeLayout(844, 390);
    expect(layout.portrait).toBe(true);
    expect(layout.column.x).toBeGreaterThan(0);
    expect(layout.column.x + layout.column.width).toBeLessThan(844);
  });
  it('adds the 30 px goal band without changing layouts that do not use it', () => {
    const withStrip = computeLayout(390, 844, {}, true); const without = computeLayout(390, 844);
    expect(withStrip.goalStrip).toEqual({ x: 0, y: 162.5, width: 390, height: 30 });
    expect(withStrip.board.y).toBe(211);
    expect(without.goalStrip.height).toBe(0);
    expect(computeLayout(412, 915, {}, true).goalStrip.height).toBeCloseTo(32.5, 1);
    expect(computeLayout(1280, 800, {}, true).board).toEqual(computeLayout(1280, 800).board);
  });
  it('keeps the goal band out of the board and tray at short phone and desktop sizes', () => {
    const phone = computeLayout(360, 640, {}, true);
    expect(phone.goalStrip.y + phone.goalStrip.height).toBeLessThanOrEqual(phone.board.y);
    expect(phone.board.y + phone.board.height).toBeLessThanOrEqual(phone.combo.y);
    expect(phone.combo.y + phone.combo.height).toBeLessThanOrEqual(phone.tray.y);
    const desktop = computeLayout(1280, 800, {}, true);
    expect(desktop.goalStrip.x + desktop.goalStrip.width).toBeLessThanOrEqual(desktop.board.x);
    expect(desktop.board.x + desktop.board.width).toBeLessThanOrEqual(desktop.tray.x);
    expect(desktop.goalStrip.y).toBe(desktop.board.y + 400); // under the rescue ring, clear of Stage and Combo
  });
  // spec-note: wide landscape (tablet) viewports keep the SG §15.2 landscape composition; every rect stays on screen.
  it.each([[1280, 800], [1600, 720], [2000, 1200], [2560, 1600], [900, 560]])('keeps every element on screen at %i×%i landscape', (width, height) => {
    const layout = computeLayout(width, height);
    expect(layout.portrait).toBe(false);
    for (const r of [layout.board, layout.score, layout.combo, layout.tray, layout.topBar, layout.bottom]) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(width + 0.5);
      expect(r.y + r.height).toBeLessThanOrEqual(height + 0.5);
    }
    expect(layout.board.x + layout.board.width / 2).toBeCloseTo(width / 2, 0);
  });
});

describe('toastPoint', () => {
  it('stays below the Combo and Rescue row on every phone and off the bottom edge', () => {
    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [402, 874], [440, 956]] as const) for (const goals of [true, false]) {
      const layout = computeLayout(width, height, {}, goals); const { x, y } = toastPoint(layout); expect(x).toBeCloseTo(width / 2); expect(y - 20).toBeGreaterThanOrEqual(layout.combo.y + 45); expect(y + 20).toBeLessThan(layout.tray.y + layout.tray.height * 0.4);
    }
  });
});
