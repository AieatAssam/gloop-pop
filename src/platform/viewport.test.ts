// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tabletScale } from './viewport';
import { computeLayout } from '../render/layout';

describe('tabletScale', () => {
  it.each([[375, 667], [402, 874], [440, 956], [507, 1376]])('leaves a %i by %i phone or narrow split view alone', (width, height) => { expect(tabletScale(width, height)).toBe(1); });
  it('leaves a sideways iPad alone', () => { expect(tabletScale(1376, 1032)).toBe(1); expect(tabletScale(1133, 744)).toBe(1); });
  it.each([[744, 1133], [820, 1180], [834, 1210], [1032, 1376]])('fills a %i by %i iPad: the board takes two thirds of the width and pieces grow', (width, height) => {
    const scale = tabletScale(width, height); const layout = computeLayout(width / scale, height / scale, { top: 24 / scale, bottom: 20 / scale }, true);
    expect(layout.board.width * scale / width).toBeGreaterThan(0.66); expect(layout.trayCellSize * scale).toBeGreaterThan(29);
    expect(layout.board.x).toBeGreaterThanOrEqual(0); expect(layout.tray.y + layout.tray.height).toBeLessThanOrEqual(height / scale);
  });
});

describe('the page on an iPad', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); Reflect.deleteProperty(window, 'Capacitor'); });
  it('gets artwork for its enlarged upright page even when it starts sideways', async () => {
    Object.assign(window, { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } });
    vi.stubGlobal('devicePixelRatio', 2); vi.stubGlobal('screen', { width: 1376, height: 1032 }); vi.stubGlobal('innerWidth', 1376); vi.stubGlobal('innerHeight', 1032); vi.resetModules();
    expect((await import('../render/density')).ART_DENSITY).toBeCloseTo(2.752); expect((await import('./viewport')).viewportScale()).toBe(1);
  });
  it('is enlarged upright, goes back to normal sideways, and is enlarged again when turned back', async () => {
    document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1">'; const meta = document.querySelector('meta')!;
    Object.assign(window, { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } });
    const show = (innerWidth: number, innerHeight: number, scale: number): void => { vi.stubGlobal('innerWidth', innerWidth); vi.stubGlobal('innerHeight', innerHeight); vi.stubGlobal('visualViewport', { scale }); };
    show(1032, 1376, 1); vi.resetModules(); const viewport = await import('./viewport');
    expect(viewport.viewportScale()).toBeCloseTo(1.376); expect(meta.content).toContain('width=750,'); expect(meta.content).toContain('viewport-fit=cover');
    show(750, 1000, 1.376); window.dispatchEvent(new Event('resize')); expect(meta.content).toContain('width=750,');
    // Turned: the page keeps its width at first and only the zoom changes.
    show(750, 562, 1376 / 750); window.dispatchEvent(new Event('resize')); expect(viewport.viewportScale()).toBe(1); expect(meta.content).toContain('width=device-width');
    show(1376, 1032, 1); window.dispatchEvent(new Event('resize')); expect(viewport.viewportScale()).toBe(1);
    show(1032, 1376, 1); window.dispatchEvent(new Event('resize')); expect(viewport.viewportScale()).toBeCloseTo(1.376);
  });
});
