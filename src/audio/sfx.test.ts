import { afterEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  audioGraph: null as { context: { currentTime: number } } | null,
  playSegment: vi.fn((id: string, options?: { at?: number; variants?: number; group?: string; gain?: number }) => { void id; void options; return true; }),
  playCandyBar: vi.fn((rung: number, at: number, rate: number, body: number, tink: number, priority?: string) => { void rung; void at; void rate; void body; void tink; void priority; }),
  tone: vi.fn((options: { peak: number; frequency?: number; at?: number }) => { void options; }),
  noise: vi.fn((options: { peak: number }) => { void options; }),
}));
vi.mock('./engine', () => ({ getAudioGraph: () => fixture.audioGraph, scheduleAt: () => 0.005 }));
vi.mock('./loader', () => ({ playSegment: fixture.playSegment, getSegmentBuffer: () => null }));
vi.mock('./ladder', () => ({ playCandyBar: fixture.playCandyBar, rungFor: () => 0, rungRate: () => 1, voicedLineCount: (n: number) => n }));
vi.mock('./synth', () => ({ tone: fixture.tone, noise: fixture.noise }));

import { MEGA_MIX_DB, PENTATONIC, noteFor, popVoiceDue, sfx } from './sfx';

afterEach(() => {
  fixture.audioGraph = null;
  fixture.playSegment.mockClear();
  fixture.playCandyBar.mockClear(); fixture.tone.mockClear(); fixture.noise.mockClear();
  vi.resetModules();
});

describe('sample event mapping', () => {
  it('pins the director-approved Mega mix table', () => {
    expect(MEGA_MIX_DB).toEqual({
      goo: -10, sub: -14, popCell: -14, lineBody: -12, lineTink: -16, fizz: -26,
      comboHarmony: -22, sparkle: -22, stingerBody: -9, stingerTink: -13,
      held: -7, heldAtMs: 270, bloom: -14, bloomAtMs: 315,
      allClearBody: -10, allClearTink: -14, allClearBloom: -10,
      allClearBloomAtMs: 330, allClearBloomRollMs: 60,
    });
  });

  it('maps combo to the capped C major pentatonic ladder and rate limits gloop pops', () => {
    expect(noteFor(1)).toBe(523.25);
    expect(noteFor(2)).toBe(587.33);
    expect(noteFor(11)).toBe(2093);
    expect(noteFor(19)).toBe(2093);
    expect(popVoiceDue(2, 2.024)).toBe(false);
    expect(popVoiceDue(2, 2.025)).toBe(true);
  });

  it('coalesces simultaneous achievement unlocks to one segment and rate limits reward cues', () => {
    vi.useFakeTimers();
    sfx.levelUp();
    for (let unlock = 0; unlock < 14; unlock += 1) sfx.achievement();
    expect(fixture.playSegment).toHaveBeenNthCalledWith(1, 'level', {
      group: 'ladder', priority: 'ladder', gain: 10 ** (-8 / 20),
    });
    expect(fixture.playSegment).toHaveBeenNthCalledWith(2, 'ach', {
      group: 'ladder', priority: 'ladder', gain: 10 ** (-10 / 20),
    });
    expect(fixture.playSegment.mock.calls.filter(([id]) => id === 'ach')).toHaveLength(1);
    vi.advanceTimersByTime(1499);
    sfx.achievement();
    expect(fixture.playSegment.mock.calls.filter(([id]) => id === 'ach')).toHaveLength(1);
    vi.advanceTimersByTime(1);
    sfx.achievement();
    expect(fixture.playSegment.mock.calls.filter(([id]) => id === 'ach')).toHaveLength(2);
  });
  it('plays target and mini-goal cues at their specified gains', () => {
    sfx.coinTick({ gainDb: -6 }); sfx.chime({ gainDb: -14 });
    expect(fixture.playSegment).toHaveBeenNthCalledWith(1, 'coin1', expect.objectContaining({ gain: 10 ** (-6 / 20), group: 'coin' }));
    expect(fixture.playSegment).toHaveBeenNthCalledWith(2, 'chime', expect.objectContaining({ gain: 10 ** (-14 / 20), group: 'ladder' }));
  });

  it('plays the cube crack and removal at their SG §20.1 rates and gains without cutting the placement thud', () => {
    sfx.cubeCrack();
    expect(fixture.playSegment).toHaveBeenNthCalledWith(1, 'place1', expect.objectContaining({ rate: 1.4, gain: 10 ** (-14 / 20), priority: 'coin' }));
    sfx.cubePop();
    expect(fixture.playSegment).toHaveBeenNthCalledWith(2, 'pop1', expect.objectContaining({ gain: 10 ** (-12 / 20), group: 'pop', priority: 'pop' }));
    expect((fixture.playSegment.mock.calls[1]?.[1] as { rate: number }).rate).toBeCloseTo(1.2);
  });

  it('deals three no-repeat variants in tray timing order', () => {
    sfx.deal();
    expect(fixture.playSegment).toHaveBeenCalledTimes(3);
    expect(fixture.playSegment.mock.calls.map(([id, options]) => [id, options?.at, options?.variants, options?.group])).toEqual([
      ['deal1', 0.005, 3, 'deal'],
      ['deal1', 0.065, 3, 'deal'],
      ['deal1', 0.125, 3, 'deal'],
    ]);
  });

  it('uses the Mega Pop mix gains while preserving Huge Pop levels', () => {
    sfx.gooPop({ gainDb: MEGA_MIX_DB.goo, sub: true, subGainDb: MEGA_MIX_DB.sub });
    expect(fixture.playSegment).toHaveBeenNthCalledWith(1, 'sub', expect.objectContaining({ gain: 10 ** (MEGA_MIX_DB.sub / 20) }));
    expect(fixture.playSegment).toHaveBeenNthCalledWith(2, 'goo', expect.objectContaining({ gain: 10 ** (MEGA_MIX_DB.goo / 20) }));
    sfx.gloopPop({ gainDb: MEGA_MIX_DB.popCell });
    expect(fixture.playSegment).toHaveBeenNthCalledWith(3, 'pop1', expect.objectContaining({ gain: 10 ** (MEGA_MIX_DB.popCell / 20) }));
    sfx.gooPop({ gainDb: -9 }); sfx.gloopPop({ gainDb: -12 });
    expect(fixture.playSegment).toHaveBeenNthCalledWith(4, 'goo', expect.objectContaining({ gain: 10 ** (-9 / 20) }));
    expect(fixture.playSegment).toHaveBeenNthCalledWith(5, 'pop1', expect.objectContaining({ gain: 10 ** (-12 / 20) }));
  });

  it('plays the Mega stinger at the director gains and staggered times', () => {
    sfx.megaStinger({ combo: 1 });
    expect(fixture.playCandyBar).toHaveBeenCalledTimes(6);
    for (const [i, call] of fixture.playCandyBar.mock.calls.entries()) {
      expect(call.slice(3, 5)).toEqual([MEGA_MIX_DB.stingerBody, MEGA_MIX_DB.stingerTink]);
      expect(call[1]).toBe(0.005 + i * 0.045);
    }
    expect(fixture.tone.mock.calls.map(([options]) => options.peak)).toEqual([10 ** (-7 / 20), 10 ** (-14 / 20), 10 ** (-14 / 20)]);
    expect(fixture.tone.mock.calls.map(([options]) => options.at)).toEqual([0.275, 0.32, 0.32]);
    expect(fixture.tone.mock.calls[0]?.[0].frequency).toBe(PENTATONIC[fixture.playCandyBar.mock.calls[5]?.[0] ?? -1]);
  });

  it('staggered All Clear bloom follows its ladder at the director times', () => {
    sfx.allClearStinger();
    expect(fixture.playCandyBar).toHaveBeenCalledTimes(11);
    expect(fixture.playCandyBar.mock.calls.map((call) => [call[0], call[1], ...call.slice(3, 5)])).toEqual(
      Array.from({ length: 11 }, (_, rung) => [rung, 0.005 + rung * 0.03, MEGA_MIX_DB.allClearBody, MEGA_MIX_DB.allClearTink]),
    );
    expect(fixture.tone.mock.calls.map(([options]) => options.peak)).toEqual(Array(3).fill(10 ** (-10 / 20)));
    expect(fixture.tone.mock.calls.map(([options]) => options.at)).toEqual([0.335, 0.395, 0.455]);
    expect(fixture.tone.mock.calls.map(([options]) => options.frequency)).toEqual([1046.5, 1318.51, 1567.98]);
  });

  it('trims Mega impact layers while leaving normal line clears unchanged', () => {
    fixture.audioGraph = { context: { currentTime: 0 } };
    sfx.lineClear({ combo: 12, lines: 2 });
    expect(fixture.playCandyBar.mock.calls.map((call) => call.slice(3, 5))).toEqual([[-10, -14], [-10, -14]]);
    fixture.playCandyBar.mockClear();
    sfx.lineClear({ combo: 12, lines: 2, mega: true });
    expect(fixture.playCandyBar.mock.calls.map((call) => call.slice(3, 5))).toEqual([[MEGA_MIX_DB.lineBody, MEGA_MIX_DB.lineTink], [MEGA_MIX_DB.lineBody, MEGA_MIX_DB.lineTink]]);
    sfx.comboHarmony({ combo: 12, mega: true });
    expect(fixture.tone.mock.calls[fixture.tone.mock.calls.length - 1]?.[0].peak).toBe(10 ** (MEGA_MIX_DB.comboHarmony / 20));
    fixture.playSegment.mockClear(); sfx.sparkle({ combo: 12, mega: true });
    expect(fixture.playSegment.mock.calls.map(([, options]) => options?.gain)).toEqual(Array(4).fill(10 ** (MEGA_MIX_DB.sparkle / 20)));
    fixture.audioGraph = null; fixture.tone.mockClear(); fixture.noise.mockClear();
    sfx.lineClear({ combo: 12, lines: 1, mega: true });
    expect(fixture.tone.mock.calls.map(([options]) => options.peak)).toEqual([0.3 * 10 ** (-2 / 20), 0.08 * 10 ** (-2 / 20)]);
    expect(fixture.noise.mock.calls[0]?.[0].peak).toBe(0.063 * 10 ** ((MEGA_MIX_DB.fizz + 24) / 20));
  });
});
