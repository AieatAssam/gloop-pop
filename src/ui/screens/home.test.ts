// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { defaultSave } from '../../meta/saveSchema';
import { createHomeScreen, tickHomeCountdown } from './home';

describe('Home clarity', () => {
  it('labels the coin chip and explains the locked Adventure level', () => {
    const save = defaultSave(); save.profile.coins = 1240;
    const screen = createHomeScreen(save, { play: vi.fn(), stats: vi.fn(), collection: vi.fn(), achievements: vi.fn(), settings: vi.fn(), howToPlay: vi.fn(), credits: vi.fn(), debugXp: vi.fn() });
    const coins = screen.querySelector<HTMLElement>('.home-header .coin-chip');
    expect(coins?.getAttribute('aria-label')).toBe('1,240 coins'); expect(coins?.getAttribute('role')).toBe('img'); expect(coins?.querySelector('svg')).not.toBeNull();
    const adventure = [...screen.querySelectorAll<HTMLElement>('.mode-card')].find((card) => card.textContent?.includes('Adventure'));
    expect(adventure?.textContent).toContain('Reach Level 2'); expect(adventure?.textContent).not.toContain('Levels with goals. Win up to 3 stars.');
  });
  it('ticks the Daily countdown in place once today is done', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 21, 23, 0, 0) }); const save = defaultSave();
    const make = () => createHomeScreen(save, { play: vi.fn(), stats: vi.fn(), collection: vi.fn(), achievements: vi.fn(), settings: vi.fn(), howToPlay: vi.fn(), credits: vi.fn(), debugXp: vi.fn() });
    const before = make(); const text = before.textContent; tickHomeCountdown(before, Date.now() + 1000); expect(before.textContent).toBe(text);
    save.daily.records['2026-12-21'] = { score: 1234, finished: true, trays: [], bestCombo: 0, lines: 0, biggestPop: 0, allClears: 0, freezeUsed: 0 };
    const screen = make(); expect(screen.textContent).toContain('Done · 1,234 · Next in 01:00:00');
    tickHomeCountdown(screen, Date.now() + 1000); expect(screen.textContent).toContain('Done · 1,234 · Next in 00:59:59'); vi.useRealTimers();
  });
});
