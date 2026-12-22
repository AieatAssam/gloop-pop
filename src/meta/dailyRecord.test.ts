import { chooseGreedyMove } from '../core/sim';
import { step } from '../core/game';
import { describe, expect, it } from 'vitest';
import { defaultSave } from './saveSchema';
import { dailyResult, recordDaily } from './dailyRecord';
import { newGame } from '../core/game';
import { migrate } from './migrate';

describe('daily record', () => {
  it('records a counted result once and returns a copy', () => {
    const state = newGame('daily', '2026-10-25').state;
    const first = recordDaily(defaultSave(), state, '2026-10-25');
    const second = recordDaily(first, state, '2026-10-25');
    expect(dailyResult(second, '2026-10-25')?.score).toBe(0);
    expect(second.daily.finished).toBe(1);
  });
  it('builds the tray grid from the saved run, so a resumed attempt keeps its earlier trays', () => {
    let state = newGame('daily', '2026-10-25').state; const lines: number[] = [];
    while (state.status === 'playing' && state.traysDealt < 8) {
      const move = chooseGreedyMove(state); if (!move) break; const tray = state.traysDealt - 1;
      const before = state.linesCleared; state = step(JSON.parse(JSON.stringify(state)) as typeof state, { type: 'place', slot: move.slot, row: move.row, col: move.col }).state;
      lines[tray] = (lines[tray] ?? 0) + state.linesCleared - before;
    }
    state = step(state, { type: 'endRun' }).state; const trays = dailyResult(recordDaily(defaultSave(), state, '2026-10-25'), '2026-10-25')!.trays;
    expect(trays).toHaveLength(8); expect(lines.some((count) => count > 0)).toBe(true);
    trays.forEach((value, index) => { if (value !== 7) expect(value).toBe(lines[index] ?? 0); });
  });
});

describe('all 30 trays placed', () => {
  it('is stored only when tray 30 was emptied, and survives a reload', () => {
    const run = { ...newGame('daily', 'daily-all-placed').state, traysDealt: 30, status: 'over' as const };
    const stuck = recordDaily(defaultSave(), run, '2026-12-20');
    const done = recordDaily(defaultSave(), { ...run, tray: [null, null, null] }, '2026-12-20');
    const reload = (save: typeof done): typeof done => migrate(JSON.parse(JSON.stringify(save)));
    expect(dailyResult(reload(stuck), '2026-12-20')?.allPlaced).toBe(false);
    expect(dailyResult(reload(done), '2026-12-20')?.allPlaced).toBe(true);
  });
});
