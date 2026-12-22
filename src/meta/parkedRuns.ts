import type { GameState, ModeId } from '../core/types';
import type { SaveV2 } from './saveSchema';

// spec-note: Classic, Zen and Expert used to share the `inProgress` slot, so opening one threw away a paused run in another.
// `inProgress` is still the run in use (and the one resumed on load); the other two modes wait in `parked`.
export type EndlessMode = 'classic' | 'zen' | 'expert';
export const ENDLESS_MODES: readonly EndlessMode[] = ['classic', 'zen', 'expert'];

/** The tutorial is a new player's Classic run, so it uses the Classic slot. */
export function endlessSlot(mode: ModeId): EndlessMode | null {
  return mode === 'tutorial' ? 'classic' : mode === 'classic' || mode === 'zen' || mode === 'expert' ? mode : null;
}

/** Makes `mode` the run in use: parks a paused run of another endless mode and brings back this mode's own one. */
export function switchEndlessRun(save: SaveV2, mode: ModeId): SaveV2 {
  const target = endlessSlot(mode); if (!target) return save;
  const current = save.inProgress ? endlessSlot(save.inProgress.mode) : null;
  if (current === target) return save;
  const parked = { ...save.parked }; if (current && save.inProgress) parked[current] = save.inProgress;
  const inProgress = parked[target] ?? null; delete parked[target];
  return { ...save, inProgress, parked };
}

/** A paused run with at least one move, for the mode cards on Home. */
export function pausedRun(save: SaveV2, mode: EndlessMode): GameState | null {
  const run = save.inProgress && endlessSlot(save.inProgress.mode) === mode ? save.inProgress : save.parked[mode];
  return run && run.stats.placements > 0 ? run : null;
}
