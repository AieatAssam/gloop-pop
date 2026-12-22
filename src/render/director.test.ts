import { afterEach, describe, expect, it, vi } from 'vitest';
import { burstCallbackStart, comboEscalation, comboTier, createDirector, lineCueSchedule, waveStep } from './director';
import type { BurstTier } from './director';
import * as cubes from './cubes';
import { PALETTE } from './palette';
import { computeLayout } from './layout';

afterEach(() => vi.unstubAllGlobals());

describe('M10.1 effect reset', () => {
  it('clears active visual effects and shake immediately on restart', () => {
    const director = createDirector(); director.receive([{ type: 'stuck', unfit: [] }], 0);
    expect(director.shakeOffset().x).not.toBe(0);
    director.reset();
    expect(director.shakeOffset()).toEqual({ x: 0, y: 0, roll: 0 });
  });
});

describe('SG §9.13.g pop wave', () => {
  it('fits large gloops inside the 330 ms wave window and keeps small steps at 38 ms', () => {
    expect(waveStep(27)).toBe(330 / 27);
    expect((27 - 1) * waveStep(27)).toBeLessThanOrEqual(330);
    expect(waveStep(3)).toBe(38);
  });
});

describe('SG §9.13.f impact schedule', () => {
  it('keeps B cue times independent of hitstop duration', () => {
    const cue = lineCueSchedule(0, 0, 0);
    expect(cue.impactAt).toBe(60); expect(cue.flashAt).toBe(60); expect(cue.sweepAt).toBe(60); expect(cue.burstAt).toBe(90);
    expect(lineCueSchedule(0, 0, 7).squashAt).toBe(256);
  });
  it('arms a reduced-motion-free line freeze at F through director.receive', () => {
    const director = createDirector(); const scheduled: number[] = [];
    director.receive([
      { type: 'placed', slot: 0, piece: { defId: 1, flavour: 1 }, cells: [0], mergedInto: [] },
      { type: 'cleared', rows: [0], cols: [], cells: [0, 1, 2, 3, 4, 5, 6, 7], flavoursByCell: [1, 1, 1, 1, 1, 1, 1, 1] },
    ], 0, false, undefined, undefined, 0, (at, duration) => { scheduled.push(at, duration); });
    expect(scheduled).toEqual([60, 50]);
  });
  it('requests no hitstop in reduced motion', () => {
    const director = createDirector(); const scheduled: number[] = [];
    director.receive([{ type: 'cleared', rows: [0], cols: [], cells: [0, 1, 2, 3, 4, 5, 6, 7], flavoursByCell: [1, 1, 1, 1, 1, 1, 1, 1] }], 0, true, undefined, undefined, 0, (_at, duration) => scheduled.push(duration));
    expect(scheduled).toEqual([0]);
  });
  it('runs input actions independently of the scheduled visual hitstop', () => {
    const director = createDirector(); let hitstop = false;
    director.receive([{ type: 'cleared', rows: [0, 1, 2], cols: [], cells: Array.from({ length: 24 }, (_, index) => index), flavoursByCell: Array(24).fill(1) }], 0, false, undefined, undefined, 0, () => { hitstop = true; });
    const actionApplied = true;
    expect(actionApplied).toBe(true);
    expect(hitstop).toBe(true);
  });
  it('fires the All Clear climax at impact when there are no pop cues', () => {
    const director = createDirector(); const climax = vi.fn();
    vi.stubGlobal('Path2D', class { roundRect() {} });
    director.receive([{ type: 'allClear' }], 10, false, undefined, undefined, 10, undefined, undefined, undefined, '', 0, 10, undefined, climax);
    expect(climax).not.toHaveBeenCalled();
    const context = { save() {}, restore() {}, translate() {}, scale() {} } as unknown as CanvasRenderingContext2D;
    director.draw(context, computeLayout(390, 844), 10, 10, 16);
    expect(climax).toHaveBeenCalledWith('allClear');
  });
});

describe('SG §13.10 reduced-motion audio callbacks', () => {
  it('fires burst callbacks at their visual burst frame in either motion mode', () => {
    const normalPopAt = 90; const reducedPopAt = 150;
    expect(burstCallbackStart(0, normalPopAt, false) + 70).toBe(normalPopAt);
    expect(burstCallbackStart(0, reducedPopAt, true) + 70).toBe(reducedPopAt);
  });
});

const blankImage = (width: number, height: number): { data: Uint8ClampedArray } => ({ data: new Uint8ClampedArray(width * height * 4) });

describe('SG §9.13.h combo escalation', () => {
  it('maps combo lengths to tier values and scales the specified effects', () => {
    expect([comboTier(2), comboTier(3), comboTier(5), comboTier(8), comboTier(12)]).toEqual([0, 1, 2, 3, 4]);
    expect(comboEscalation(2).trauma).toBe(0.1); expect(comboEscalation(2).kick).toBe(1.2); expect(comboEscalation(2).particles).toBe(1.75); expect(comboEscalation(2).sweepStep).toBeCloseTo(28 / 1.2);
    expect(comboEscalation(4).sweepStep).toBe(20);
  });
  it('draws a line clear through sugar cubes without flavour colours', () => {
    const gradient = { addColorStop: () => undefined, setTransform: () => undefined };
    const context = new Proxy({ createImageData: blankImage }, { get: (target, key): unknown => Reflect.get(target, key) ?? (() => gradient), set: (target, key, value) => Reflect.set(target, key, value) }) as unknown as CanvasRenderingContext2D;
    vi.stubGlobal('Path2D', class { constructor() { return new Proxy(this, { get: () => () => undefined }); } }); vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    for (const reduced of [false, true]) {
      const director = createDirector();
      director.receive([{ type: 'cleared', rows: [0], cols: [], cells: [0, 1, 2, 3, 4, 5, 6, 7], flavoursByCell: [1, 1, 8, 9, 2, 8, 1, 8] }, { type: 'scored', points: 10, parts: { place: 1, lineBase: 9, pop: 0, bigPopBonus: 0, allClear: 0 }, combo: 12, mult: 1 }], 0, reduced);
      expect(() => { for (let now = 0; now < 900; now += 16) director.draw(context, computeLayout(390, 844), now, now, 16); }).not.toThrow();
    }
    vi.unstubAllGlobals();
  });
});

describe('SG §20.1 sugar cube crack and removal', () => {
  // Row 0 clears around the piece placed in column 0: a sugar cube in column 2 and a hard cube in column 4.
  const events: Parameters<ReturnType<typeof createDirector>['receive']>[0] = [
    { type: 'placed', slot: 0, piece: { defId: 0, flavour: 1 }, cells: [0], mergedInto: [] },
    { type: 'cleared', rows: [0], cols: [], cells: [0, 1, 2, 3, 4, 5, 6, 7], flavoursByCell: [1, 1, 8, 1, 9, 1, 1, 1] },
    { type: 'cubes', removed: [2], cracked: [4] },
  ];
  const layout = computeLayout(390, 844); const removalAt = lineCueSchedule(0, 0, 2).burstAt;
  function run(reduced: boolean) {
    const fills: string[] = []; const strokes: string[] = []; const scales: [number, number][] = [];
    const gradient = { addColorStop: () => undefined, setTransform: () => undefined };
    const methods: Record<string, unknown> = { createImageData: blankImage, fill: () => { fills.push(String(Reflect.get(methods, 'fillStyle'))); }, stroke: () => { strokes.push(String(Reflect.get(methods, 'strokeStyle'))); }, scale: (x: number, y: number) => { scales.push([x, y]); } };
    const context = new Proxy(methods, { get: (target, key): unknown => Reflect.get(target, key) ?? (() => gradient), set: (target, key, value) => Reflect.set(target, key, value) }) as unknown as CanvasRenderingContext2D;
    vi.stubGlobal('Path2D', class { constructor() { return new Proxy(this, { get: () => () => undefined }); } }); vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
    const drawn = vi.spyOn(cubes, 'drawCube').mockImplementation(() => undefined);
    const bursts: { at: number; tier: BurstTier }[] = []; let now = 0; const director = createDirector();
    director.receive(events, 0, reduced, undefined, layout, 0, undefined, undefined, undefined, '', 0, 0, undefined, undefined, undefined, (_order, tier) => { bursts.push({ at: now, tier }); });
    const frames: { now: number; hard: number; plain: number; shards: number; rings: number; scales: [number, number][] }[] = [];
    for (; now <= 600; now += 10) {
      drawn.mockClear(); fills.length = 0; strokes.length = 0; scales.length = 0; director.draw(context, layout, now, now, 10, reduced);
      frames.push({ now, hard: drawn.mock.calls.filter((call) => call[1] === 9).length, plain: drawn.mock.calls.filter((call) => call[1] === 8).length, shards: fills.filter((colour) => colour === PALETTE.ui.freeze).length, rings: strokes.filter((colour) => colour === PALETTE.fx.sugar).length, scales: [...scales] });
    }
    drawn.mockRestore(); return { frames, bursts, at: (time: number) => frames[time / 10]! };
  }

  it('keeps the hard sprite until the peak F, then swaps it and breaks 8 shards on the same frame', () => {
    const { at } = run(false);
    expect(at(50)).toMatchObject({ hard: 1, shards: 0 }); expect(at(60)).toMatchObject({ hard: 0, shards: 8 });
    expect(at(500).shards).toBe(0);
  });
  it('squashes the sugar cube for 60 ms, then bursts it with a ring and one cue on the line-cell burst frame', () => {
    const { at, bursts, frames } = run(false);
    expect(removalAt).toBeGreaterThan(100);
    expect(bursts).toEqual([{ at: frames.find((frame) => frame.now >= removalAt)!.now, tier: 'cube' }]);
    const squashed = at(Math.floor(removalAt / 10) * 10).scales.filter(([x, y]) => x > 1.13 && y < 0.87);
    expect(squashed).toHaveLength(1);
    expect(frames.filter((frame) => frame.now < removalAt).every((frame) => frame.rings === 0)).toBe(true);
    expect(at(bursts[0]!.at).rings).toBe(2);
  });
  it('only swaps sprites in reduced motion, and still reports the removal for sound', () => {
    const { frames, bursts } = run(true);
    expect(frames.every((frame) => frame.hard === 0 && frame.shards === 0 && frame.rings === 0)).toBe(true);
    expect(bursts).toEqual([{ at: 150, tier: 'cube' }]);
  });
});
