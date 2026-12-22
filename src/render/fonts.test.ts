import { afterEach, describe, expect, it, vi } from 'vitest';

describe('canvas fonts', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it('are ready only once they have loaded, and then clears what was cached', async () => {
    let finish = (): void => undefined; const loading = new Promise<void>((resolve) => { finish = resolve; });
    vi.stubGlobal('document', { fonts: { load: () => loading, addEventListener: () => undefined } });
    const fonts = await import('./fonts'); const cleared = vi.fn(); fonts.onFontsChanged(cleared);
    expect(fonts.fontsReady()).toBe(false); finish(); await vi.waitFor(() => expect(fonts.fontsReady()).toBe(true)); expect(cleared).toHaveBeenCalledOnce();
  });
  it('do not hold text back when a font fails to load', async () => {
    vi.stubGlobal('document', { fonts: { load: () => Promise.reject(new Error('offline')), addEventListener: () => undefined } });
    const fonts = await import('./fonts'); await vi.waitFor(() => expect(fonts.fontsReady()).toBe(true));
  });
});
