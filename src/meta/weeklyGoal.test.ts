import { describe, expect, it } from 'vitest';
import { defaultSave } from './saveSchema';
import { addWeeklyProgress, claimWeeklyReward, syncWeek, weeklyGoalNearMiss, WEEKLY_TARGETS } from './weeklyGoal';
import { newGame } from '../core/game';
import { tutorialGame } from '../core/tutorial';
import { newAdventureGame } from '../core/adventure';
import { LEVELS } from '../core/levelTable';

describe('weekly goal', () => {
  it('resets by week and pays a completed goal once', () => {
    const save = defaultSave(); save.weekly.weekIndex = 0; save.weekly.progress = WEEKLY_TARGETS.lines;
    expect(syncWeek(save, 1).weekly.progress).toBe(0);
    save.profile.level = 5; save.profile.xp = 480;
    const paid = claimWeeklyReward(save).save; expect(paid.profile.coins).toBe(200); expect(claimWeeklyReward(paid).save.profile.coins).toBe(200);
  });
  it('counts line clears from run events', () => {
    const state = newGame('classic', 'weekly').state;
    const next = addWeeklyProgress(defaultSave(), state, [{ type: 'cleared', rows: [0, 1], cols: [], cells: [], flavoursByCell: [] }], 0);
    expect(next.weekly.progress).toBe(2);
  });
  it('counts Adventure scoring for the weekly score goal', () => {
    const state = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state;
    const next = addWeeklyProgress(defaultSave(), state, [{ type: 'scored', points: 1250, parts: { place: 0, lineBase: 1250, pop: 0, bigPopBonus: 0, allClear: 0 }, combo: 1, mult: 1 }], 2);
    expect(next.weekly.progress).toBe(1250);
  });
  it('offers the near-miss amount only inside the final fifth of the goal', () => {
    const save = defaultSave(); save.weekly.progress = 130; expect(weeklyGoalNearMiss(save)).toBe(20);
    save.weekly.progress = 100; expect(weeklyGoalNearMiss(save)).toBeNull();
  });
  it('counts only popped cells outside the cleared lines', () => {
    const state = newGame('classic', 'weekly').state;
    const next = addWeeklyProgress(defaultSave(), state, [{ type: 'cleared', rows: [0], cols: [], cells: [0, 1, 2, 3, 4, 5, 6, 7], flavoursByCell: Array<number>(8).fill(1) }, { type: 'popped', gloops: [{ flavour: 1, size: 10, cells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], bfs: [] }] }], 1);
    expect(next.weekly.progress).toBe(2);
  });
  it('counts combo 6 once per run, even when the combo keeps growing or restarts', () => {
    const state = newGame('classic', 'weekly').state; let save = defaultSave();
    for (const [before, combo] of [[5, 6], [6, 7], [7, 8], [8, 6]] as const) save = addWeeklyProgress(save, state, [{ type: 'comboUp', combo, tier: 2 }], 3, before);
    expect(save.weekly.progress).toBe(1);
    expect(addWeeklyProgress(save, state, [{ type: 'comboUp', combo: 6, tier: 2 }], 3, 5).weekly.progress).toBe(2);
  });
  it('does not count a Daily that was given up before the first piece', () => {
    const state = newGame('daily', '2026-10-25').state;
    expect(addWeeklyProgress(defaultSave(), state, [{ type: 'gameOver', reason: 'endRun' }], 5).weekly.progress).toBe(0);
    expect(addWeeklyProgress(defaultSave(), { ...state, moves: 3 }, [{ type: 'gameOver', reason: 'endRun' }], 5).weekly.progress).toBe(1);
  });
  it('does not count tutorial steps', () => {
    expect(addWeeklyProgress(defaultSave(), tutorialGame(1), [{ type: 'cleared', rows: [0], cols: [], cells: [], flavoursByCell: [] }], 0).weekly.progress).toBe(0);
  });
  it('levels up from the 150 XP reward', () => {
    const save = defaultSave(); save.weekly.progress = WEEKLY_TARGETS.lines; const paid = claimWeeklyReward(save);
    expect(paid.save.profile.xp).toBe(150); expect(paid.save.profile.level).toBe(2); expect(paid.levels).toEqual([2]); expect(paid.unlocked).toContain('Hearts');
  });
});
