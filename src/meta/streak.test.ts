import { describe, expect, it } from 'vitest';
import { defaultSave } from './saveSchema';
import { newGame } from '../core/game';
import { settleStreak, streakMilestone, updateStreak } from './streak';

describe('streak', () => {
  it('increments consecutive days, awards capped freezes and spends a freeze for a gap', () => {
    const first = defaultSave(); first.streak.current = 6; first.streak.lastDay = '2026-10-30';
    const seventh = updateStreak(first, '2026-10-31').save;
    expect(seventh.streak.current).toBe(7); expect(seventh.streak.freezes).toBe(1);
    const recovered = updateStreak(seventh, '2026-11-02');
    expect(recovered.freezeUsed).toBe(1); expect(recovered.save.streak.current).toBe(8);
  });
  it('recognizes celebration days', () => { expect([3,7,14,30,50,100].every(streakMilestone)).toBe(true); });
  it('ends an uncovered gap without spending a freeze', () => {
    const save = defaultSave(); save.streak.current = 4; save.streak.lastDay = '2026-10-25';
    const result = updateStreak(save, '2026-10-28');
    expect(result.endedAt).toBe(4); expect(result.freezeUsed).toBe(0); expect(result.save.streak.current).toBe(1);
  });
  it('applies freezes on load and lets today continue the streak', () => {
    const save = defaultSave(); Object.assign(save.streak, { current: 5, best: 5, lastDay: '2026-10-28', freezes: 2 });
    const settled = settleStreak(save, '2026-10-31');
    expect(settled).toMatchObject({ freezeUsed: 2, endedAt: 0 }); expect(settled.save.streak).toMatchObject({ current: 5, freezes: 0, lastDay: '2026-10-30', frozenDays: ['2026-10-29', '2026-10-30'] });
    expect(settleStreak(settled.save, '2026-10-31').freezeUsed).toBe(0);
    const finished = updateStreak(settled.save, '2026-10-31'); expect(finished.save.streak.current).toBe(6);
  });
  it('ends an uncovered streak on load once and keeps the freezes', () => {
    const save = defaultSave(); Object.assign(save.streak, { current: 5, best: 5, lastDay: '2026-10-25', freezes: 1 });
    const settled = settleStreak(save, '2026-10-31'); expect(settled.endedAt).toBe(5); expect(settled.save.streak).toMatchObject({ current: 0, best: 5, freezes: 1 });
    expect(settleStreak(settled.save, '2026-10-31').endedAt).toBe(0); expect(settleStreak(settled.save, '2026-10-27')).toMatchObject({ freezeUsed: 0 });
    const again = updateStreak(settled.save, '2026-11-01'); expect(again.save.streak).toMatchObject({ current: 1, freezes: 1 });
  });
  it('waits while a started Daily from an earlier day can still be finished', () => {
    const save = defaultSave(); Object.assign(save.streak, { current: 5, best: 5, lastDay: '2026-10-29', freezes: 0 });
    save.dailyInProgress = { ...newGame('daily', '2026-10-30').state, moves: 4 };
    const settled = settleStreak(save, '2026-10-31'); expect(settled.endedAt).toBe(0); expect(updateStreak(settled.save, '2026-10-30').save.streak.current).toBe(6);
  });
});
