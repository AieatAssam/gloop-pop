import type { GameState } from '../core/types';
import type { SaveV2 } from './saveSchema';

export interface DailyResult { dayKey: string; score: number; trays: number[]; bestCombo: number; lines: number; biggestPop: number; allClears: number; freezeUsed: number; allPlaced: boolean }

export function recordDaily(save: SaveV2, state: GameState, dayKey: string): SaveV2 {
  const next = structuredClone(save);
  if (next.daily.records[dayKey]) return next;
  // The run carries its own per-tray results, so a resumed attempt still has the trays placed before the app closed.
  // spec-note: 7 is reserved for the purple special tray; 6 remains the red 6+ lines bucket.
  const trays = Array.from({ length: Math.min(30, state.traysDealt) }, (_, tray) => state.daily?.traySpecial?.[tray] ? 7 : state.daily?.trayLines?.[tray] ?? 0);
  // Only the last piece of tray 30 leaves a finished Daily with an empty tray.
  const allPlaced = state.traysDealt >= 30 && state.tray.every((piece) => piece === null);
  const result: DailyResult = { dayKey, score: state.score, trays, bestCombo: state.bestCombo, lines: state.linesCleared, biggestPop: state.stats.biggestPop, allClears: state.stats.allClears, freezeUsed: 0, allPlaced };
  next.daily.records[dayKey] = { score: result.score, finished: true, trays: result.trays, bestCombo: result.bestCombo, lines: result.lines, biggestPop: result.biggestPop, allClears: result.allClears, freezeUsed: 0, ...(allPlaced ? { allPlaced } : {}) };
  next.daily.finished += 1; next.daily.best = Math.max(next.daily.best, result.score); return next;
}

export function dailyResult(save: SaveV2, dayKey: string): DailyResult | null {
  const result = save.daily.records[dayKey];
  return result ? { dayKey, score: result.score, trays: [...result.trays], bestCombo: result.bestCombo, lines: result.lines, biggestPop: result.biggestPop, allClears: result.allClears, freezeUsed: result.freezeUsed, allPlaced: result.allPlaced === true } : null;
}
