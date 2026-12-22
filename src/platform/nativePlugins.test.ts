// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetHaptics, supportsVibration, vibrate } from './haptics';
import { defaultSave } from '../meta/saveSchema';
import { loadSave, SAVE_KEY, saveNow } from './saveStore';
import { nativeOpenUrl, nativeShareImage, nativeShareText } from './native';

const calls = vi.hoisted((): { plugin: string; method: string; options: unknown }[] => []);
// Behaves like Capacitor's real proxy: every property, including `then`, is a method that calls native code.
vi.mock('@capacitor/core', () => ({
  registerPlugin: (plugin: string) => new Proxy({}, {
    get: (_target, method) => (options: unknown) => {
      if (method === 'then') return new Promise(() => undefined);
      calls.push({ plugin, method: String(method), options });
      return Promise.resolve();
    },
  }),
}));

type TestWindow = Window & { Capacitor?: unknown; gloopHapticsSupported?: boolean; gloopSaveBackup?: string };
beforeEach(() => { calls.length = 0; resetHaptics(); (window as TestWindow).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }; });
afterEach(() => { delete (window as TestWindow).Capacitor; delete (window as TestWindow).gloopHapticsSupported; });

describe('native plugin calls', () => {
  it('reaches the share plugin and settles', async () => {
    await nativeShareText('hello');
    await nativeShareImage(new Blob(['x']), 'score.png');
    await nativeOpenUrl('https://example.com/');
    expect(calls.map((call) => call.method)).toEqual(['shareText', 'shareImage', 'openUrl']);
  });

  it('plays haptics through the iOS plugin only when the device supports them', async () => {
    expect(supportsVibration()).toBe(false);
    vibrate('place', true);
    (window as TestWindow).gloopHapticsSupported = true;
    expect(supportsVibration()).toBe(true);
    vibrate('place', true);
    await vi.waitFor(() => expect(calls).toEqual([{ plugin: 'GloopHaptics', method: 'play', options: { pattern: [12] } }]));
  });

  it('keeps a save outside the web view and uses it only when localStorage is empty', async () => {
    const save = defaultSave(1); save.profile.coins = 321; localStorage.clear();
    saveNow(save); await vi.waitFor(() => expect(calls).toEqual([{ plugin: 'GloopBackup', method: 'write', options: { json: JSON.stringify(save) } }]));
    (window as TestWindow).gloopSaveBackup = JSON.stringify({ ...save, profile: { ...save.profile, coins: 5 } });
    expect(loadSave().profile.coins).toBe(321);
    localStorage.removeItem(SAVE_KEY); expect(loadSave().profile.coins).toBe(5);
    delete (window as TestWindow).gloopSaveBackup;
  });
});
