import { grantXp } from './progression';
import { newAdventureGame } from '../core/adventure';
import { LEVELS } from '../core/levelTable';
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/save-v1.json';
import veteran from './fixtures/save-v1-veteran.json';
import veteranExpected from './fixtures/save-v2-veteran.expected.json';
import { migrate, sanitize } from './migrate';
import { defaultSave, type SaveV2 } from './saveSchema';
import { step } from '../core/game';
import { newGame } from '../core/game';

describe('save migration', () => {
  it('migrates the pre-release v0 shape through v2', () => { const save = migrate({ best: 234, coins: 19 }); expect(save.v).toBe(2); expect(save.best.classic).toBe(234); expect(save.profile.coins).toBe(19); });
  it('loads the level 1 fixture without granting Adventure', () => { const save = migrate(fixture); expect(save.createdAt).toBe(123); expect(save.best.classic).toBe(42); expect(save.stats.runs).toEqual({}); expect(save.owned.modes).not.toContain('adventure'); expect(save.adventure.boosters).toEqual({ moves: 0, shuffle: 0, pop: 0 }); });
  it('migrates the veteran fixture to the exact pinned v2 save', () => {
    const save = migrate(veteran);
    expect(save).toEqual(veteranExpected);
    expect(save.profile).toMatchObject({ level: 23, xp: 11030, coins: 4310 });
    expect(save.owned.modes).toContain('adventure');
    expect(save.adventure.boosters).toEqual({ moves: 1, shuffle: 1, pop: 1 });
    expect(save.streak).toMatchObject({ current: 12, freezes: 1, frozenDays: ['2026-10-20', '2026-10-21', '2026-10-22'] });
    expect(save.weekly.progress).toBe(87); expect(Object.keys(save.daily.records)).toHaveLength(14); expect(save.recentClassic).toHaveLength(20);
    expect(save.firsts).toEqual({ line: true, double: true, bigPop: true, allClear: true, combo5: true });
    expect(save.settings).toMatchObject({ sfxVolume: 0.6, musicVolume: 0.3, cbPatterns: true });
  });
  it('keeps valid paused runs per mode, once each', () => {
    const run = (mode: 'classic' | 'zen' | 'expert') => newGame(mode, `parked/${mode}`).state;
    const save = sanitize({ ...defaultSave(), inProgress: run('zen'), parked: { classic: run('classic'), zen: run('zen'), expert: run('classic') } });
    expect(Object.keys(save.parked)).toEqual(['classic']); expect(save.inProgress?.mode).toBe('zen');
    expect(sanitize({ ...defaultSave(), parked: undefined } as unknown as SaveV2).parked).toEqual({});
  });
  it('preserves veteran run continuation over five placements', () => {
    const before = (veteran as unknown as { inProgress: NonNullable<SaveV2['inProgress']> }).inProgress;
    const after = migrate(veteran).inProgress!;
    const actions = [
      { type: 'place', slot: 0, row: 0, col: 0 }, { type: 'place', slot: 1, row: 0, col: 4 },
      { type: 'place', slot: 2, row: 3, col: 0 }, { type: 'place', slot: 0, row: 3, col: 4 },
      { type: 'place', slot: 1, row: 6, col: 0 },
    ] as const;
    let oldState = before; let newState = after;
    for (const action of actions) {
      const oldStep = step(oldState, action); const newStep = step(newState, action);
      expect(oldStep.events.some((event) => event.type === 'placed')).toBe(true);
      expect(newStep.events).toEqual(oldStep.events); expect(newStep.state).toEqual(oldStep.state);
      oldState = oldStep.state; newState = newStep.state;
    }
  });
  it('defaults and clamps persisted audio volume settings', () => {
    expect(migrate(fixture).settings).toMatchObject({ sfxVolume: 1, musicVolume: 1 });
    expect(migrate({ ...fixture, settings: { ...fixture.settings, sfxVolume: -1, musicVolume: 3 } }).settings).toMatchObject({ sfxVolume: 0, musicVolume: 1 });
  });
  it('drops an invalid in-progress board and unknown equipped item', () => { const save = migrate({ ...fixture, inProgress: { board: [9], tray: [] }, equipped: { theme: 'unknown', skin: 'bad', pop: 'bad' } }); expect(save.inProgress).toBeNull(); expect(save.equipped.theme).toBe('midnight'); });
  it('keeps Gold pop ids that are owned and equipped, and drops unknown pop ids', () => {
    const fresh = defaultSave(); const clean = sanitize({ ...fresh, owned: { ...fresh.owned, pops: ['sparkles', 'goldconfetti', 'unknown'] }, equipped: { ...fresh.equipped, pop: 'goldconfetti' } });
    expect(clean.owned.pops).toEqual(['sparkles', 'goldconfetti']); expect(clean.equipped.pop).toBe('goldconfetti');
    expect(sanitize({ ...fresh, owned: { ...fresh.owned, pops: ['sparkles', 'unknown'] }, equipped: { ...fresh.equipped, pop: 'unknown' } }).owned.pops).toEqual(['sparkles']);
  });
  it('starts fresh on an unknown future version', () => { expect(migrate({ v: 200, best: 100 }).best.classic).toBe(0); });
  it('migrates v1 fields and grants the level 2 Adventure gift', () => {
    const v1 = { ...fixture, profile: { xp: 1200, level: 2, stars: 0, coins: 40, coinsEarned: 40 }, v: 1 };
    const save = migrate(v1);
    expect(save.v).toBe(2); expect(save.best).toEqual({ classic: 42, expert: 0 }); expect(save.owned.modes).toContain('adventure');
    expect(save.adventure.boosters).toEqual({ moves: 1, shuffle: 1, pop: 1 }); expect(save.missions.slots).toEqual([]);
  });
  it('is idempotent for both v1 fixtures, defaults, and v0', () => {
    for (const value of [fixture, veteran, defaultSave(), { best: 900, coins: 40 }]) expect(migrate(migrate(value))).toEqual(migrate(value));
  });
  it('defaults v2 fields and sanitizes Adventure and missions', () => {
    const fresh = defaultSave(); expect(sanitize(fresh)).toEqual(fresh);
    const bad = { ...fresh, adventure: { ...fresh.adventure, frontier: 300, boosters: { moves: 9, shuffle: -1, pop: 3 }, levels: { '0': { stars: 5, wins: 0, losses: 0, lossRun: 0, bestScore: 0 }, '121': { stars: 1, wins: 0, losses: 0, lossRun: 0, bestScore: 0 } } }, missions: { ...fresh.missions, slots: [{ id: 'unknown', pos: 0, progress: 4, claimed: false, issued: '' }] } };
    const clean = sanitize(bad as unknown as SaveV2); expect(clean.adventure.frontier).toBe(121); expect(clean.adventure.boosters).toEqual({ moves: 5, shuffle: 0, pop: 3 }); expect(clean.adventure.levels).toEqual({}); expect(clean.missions.slots).toEqual([]);
  });
  it('keeps mission slot positions when sanitizing a dropped middle slot', () => {
    const save = defaultSave();
    const dirty = { ...save, missions: { ...save.missions, slots: [
      { id: 'lines15', pos: 0, progress: 1, claimed: false, issued: '' },
      { id: 'unknown', pos: 1, progress: 0, claimed: false, issued: '' },
      { id: 'lines80', pos: 2, progress: 8, claimed: false, issued: '' },
    ] } } as SaveV2;
    const clean = sanitize(dirty);
    expect(clean.missions.slots).toHaveLength(3);
    expect(clean.missions.slots[0]?.id).toBe('lines15'); expect(clean.missions.slots[1]).toBeUndefined(); expect(clean.missions.slots[2]?.id).toBe('lines80');
  });
  it('applies the v2 clamps and board-mode validation from design §24.14', () => {
    const fresh = defaultSave();
    const savedAttempt = { ...migrate({ ...fixture, profile: { ...fixture.profile, level: 23 } }).inProgress!, mode: 'adventure' as const, adventure: { level: 1 } };
    const dirty = { ...fresh, missions: { ...fresh.missions, slots: [
      { id: 'lines15', pos: 0, progress: -4, claimed: false, issued: 'today' }, { id: 'pieces40', pos: 1, progress: 999, claimed: false, issued: 'today' },
    ] }, inProgress: { ...fresh.inProgress, v: 1, mode: 'classic', board: Array.from({ length: 64 }, (_, index): number => index === 0 ? 8 : 0), tray: [null, null, null] }, adventure: { ...fresh.adventure, frontier: 1, levels: { '9': { stars: 5, wins: 2, losses: 0, lossRun: 0, bestScore: 8 } }, inProgress: { ...savedAttempt, board: Array.from({ length: 64 }, (_, index): number => index === 0 ? 10 : 0), tray: [null, null, null] } } } as unknown as SaveV2;
    const clean = sanitize(dirty); expect(clean.adventure.levels['9']?.stars).toBe(3); expect(clean.adventure.frontier).toBe(10);
    expect(clean.missions.slots.map((slot) => slot.progress)).toEqual([0, 40]); expect(clean.inProgress).toBeNull(); expect(clean.adventure.inProgress).toBeNull();
const attempt = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state; attempt.board[0] = 8;
    expect(sanitize({ ...fresh, adventure: { ...fresh.adventure, inProgress: attempt } }).adventure.inProgress?.board[0]).toBe(8);
  });
  it('retains in-run target and mini progress through save sanitization', () => {
    const run = newGame('classic', 'goal-save', { goals: true, best: 40000 }).state;
    if (run.goals) { run.goals.targetsHit = 3; run.goals.mini.progress = 1; }
    const save = defaultSave(); save.inProgress = run;
    expect(sanitize(save).inProgress?.goals).toEqual(run.goals);
  });
  it('keeps the endless Level 50 star count, so stars are not paid out again on every load', () => {
    const save = defaultSave(); save.profile = { xp: 49_980 + 10 * 2500, level: 50, stars: 10, coins: 0, coinsEarned: 0 };
    const loaded = sanitize(save); expect(loaded.profile.stars).toBe(10);
    expect(grantXp(loaded, 10).save.profile.coins).toBe(0);
  });
  it('caps streak freezes at 2', () => { const save = defaultSave(); save.streak.freezes = 40; expect(sanitize(save).streak.freezes).toBe(2); });
  it('drops a saved run that would crash or stall the reducer', () => {
    const run = newGame('classic', 'corrupt-run').state; const daily = newGame('daily', '2026-10-25').state;
    const load = (patch: Record<string, unknown>) => sanitize({ ...defaultSave(), inProgress: { ...run, ...patch } }).inProgress;
    expect(load({})).not.toBeNull();
    for (const patch of [{ rng: null }, { rng: { a: 1, b: null, c: 1, d: 1 } }, { stats: undefined }, { stats: { ...run.stats, pops: null } }, { rescue: null }, { score: null }, { combo: 'x' }, { seed: 5 }, { status: 'over' }, { status: 'what' }, { tray: [null, null, null] }, { goals: {} }, { mode: 'adventure' }, { mode: 'daily' }]) expect(load(patch), JSON.stringify(patch)).toBeNull();
    const loadDaily = (patch: Record<string, unknown>) => sanitize({ ...defaultSave(), dailyInProgress: { ...daily, daily: { ...daily.daily, ...patch } } } as unknown as SaveV2).dailyInProgress;
    expect(loadDaily({})).not.toBeNull(); expect(loadDaily({ trays: [] })).toBeNull(); expect(loadDaily({ dayKey: 7 })).toBeNull();
  });
  it('drops a broken paused Adventure attempt but keeps a sound one', () => {
    const attempt = newAdventureGame(LEVELS[0]!, { bonusMoves: 0, boosters: { shuffle: 0, pop: 0 }, freeShuffle: false }).state;
    const load = (patch: Record<string, unknown>) => { const save = defaultSave(); return sanitize({ ...save, adventure: { ...save.adventure, inProgress: { ...attempt, adventure: { ...attempt.adventure, ...patch } } } } as unknown as SaveV2).adventure.inProgress; };
    expect(load({})).not.toBeNull(); expect(load({ movesLeft: null })).toBeNull(); expect(load({ goals: 'x' })).toBeNull(); expect(load({ boosters: null })).toBeNull();
  });
  it('keeps the rest of the save when one list has the wrong type', () => {
    const save = { ...defaultSave(), best: { classic: 900, expert: 0 }, recentClassic: 'oops' } as unknown as SaveV2;
    expect(sanitize(save).best.classic).toBe(900);
  });
});
