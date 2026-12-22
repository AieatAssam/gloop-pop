import { describe, expect, it } from 'vitest';
import { BLOB_MS, burstFrame, createBurstGloops, groupLeaving, planFace } from './burstGloops';

const row = (flavours: readonly number[]) => flavours.map((flavour, cell) => ({ cell, flavour, burstAt: 100 + cell * 30, line: true }));

describe('bursting gloops', () => {
  it('groups touching cells of one flavour and does not wrap round the board edge', () => {
    expect(groupLeaving(row([1, 1, 2, 1])).map((group) => group.map((item) => item.cell))).toEqual([[0, 1], [2], [3]]);
    expect(groupLeaving([{ cell: 7, flavour: 1, burstAt: 0 }, { cell: 8, flavour: 1, burstAt: 0 }])).toHaveLength(2);
  });
  it('is whole before the first burst, then loses cells in order and keeps one face to the end', () => {
    const bursting = createBurstGloops(); bursting.add(row([1, 1, 1, 1]), 0, false); const item = bursting.items[0]!;
    expect(burstFrame(item, 90)).toMatchObject({ left: [0, 1, 2, 3], blobs: [] });
    const middle = burstFrame(item, 170); expect(middle.left).toEqual([2, 3]); expect(middle.blobs.map((blob) => blob.cell)).toEqual([0, 1]); expect(middle.square).toBeDefined();
    expect(burstFrame(item, 215).square).toMatchObject({ row: 0, col: 3, size: 1 });
    bursting.step(190 + BLOB_MS); expect(bursting.items).toHaveLength(0);
  });
  it('keeps a giant\'s face as big as the jelly that is left allows', () => {
    const cells = Array.from({ length: 32 }, (_, i) => i); const burstAt = new Map(cells.map((cell) => [cell, cell % 8 >= 5 && cell >= 8 ? cell === 22 ? 430 : 383 : 100 + cell % 8 * 47])); const stops = planFace({ row: 0, col: 0, size: 4 }, burstAt, 22);
    expect(stops[0]!.size).toBeGreaterThanOrEqual(3); expect(stops[stops.length - 1]).toMatchObject({ row: 2, col: 6, size: 1 });
    for (let i = 1; i < stops.length; i += 1) { expect(stops[i]!.at).toBeGreaterThan(stops[i - 1]!.at); expect(stops[i]!.size).toBeLessThanOrEqual(stops[i - 1]!.size); }
    const bursting = createBurstGloops(); bursting.add(cells.map((cell) => ({ cell, flavour: 1, burstAt: burstAt.get(cell)! })), 0, false); const item = bursting.items[0]!;
    for (let now = 0; now < 440; now += 10) { const frame = burstFrame(item, now); if (frame.left.includes(item.last)) expect(frame.square).toBeDefined(); }
    expect(burstFrame(item, 250).square!.size).toBeGreaterThan(2);
  });
  it('fades as a whole with reduced motion', () => {
    const bursting = createBurstGloops(); bursting.add([{ cell: 0, flavour: 1, burstAt: 230 }], 0, true); const item = bursting.items[0]!; bursting.step(16); expect(item.body.awake).toBe(false);
    expect(burstFrame(item, 60).alpha).toBe(1); expect(burstFrame(item, 155).alpha).toBeCloseTo(0.5); expect(burstFrame(item, 230).alpha).toBe(0);
  });
});
