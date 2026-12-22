import { dayNumber } from '../core/daily';
import type { SaveV2 } from './saveSchema';

export interface StreakUpdate { save: SaveV2; freezeUsed: number; endedAt: number }
type Streak = SaveV2['streak'];
export function streakMilestone(days: number): boolean { return days >= 3 && ([3, 7, 14, 30, 50].includes(days) || days % 100 === 0); }

/** Design §11 "Applying freezes": covers missed days or ends the streak. Mutates the given copy. */
function applyGap(streak: Streak, today: number): { freezeUsed: number; endedAt: number } {
  if (!streak.lastDay || streak.current === 0) return { freezeUsed: 0, endedAt: 0 };
  const last = dayNumber(streak.lastDay); const missed = today - last - 1;
  if (missed < 1) return { freezeUsed: 0, endedAt: 0 };
  if (streak.freezes < missed) { const endedAt = streak.current; streak.current = 0; return { freezeUsed: 0, endedAt }; }
  streak.freezes -= missed; for (let offset = 1; offset <= missed; offset += 1) streak.frozenDays.push(dayKeyFromNumber(last + offset));
  streak.frozenDays = streak.frozenDays.slice(-60); streak.lastDay = dayKeyFromNumber(today - 1);
  return { freezeUsed: missed, endedAt: 0 };
}

/** The app-load check. */
export function settleStreak(save: SaveV2, dayKey: string): StreakUpdate {
  // spec-note: A started Daily from an earlier day still counts for that day (§10.1), so the check waits until it is finished.
  const pending = save.dailyInProgress; const pendingDay = pending?.daily?.dayKey;
  if (pending && pendingDay && pending.moves > 0 && pendingDay !== dayKey && !save.daily.records[pendingDay]) return { save, freezeUsed: 0, endedAt: 0 };
  const next = structuredClone(save); const result = applyGap(next.streak, dayNumber(dayKey));
  return result.freezeUsed || result.endedAt ? { save: next, ...result } : { save, ...result };
}

export function updateStreak(save: SaveV2, dayKey: string): StreakUpdate & { freezeEarned: boolean } {
  const next = structuredClone(save); const streak = next.streak; const today = dayNumber(dayKey); const { freezeUsed, endedAt } = applyGap(streak, today);
  if (streak.lastDay && today - dayNumber(streak.lastDay) === 1) streak.current += 1;
  else if (streak.lastDay !== dayKey) streak.current = 1;
  streak.lastDay = dayKey; streak.best = Math.max(streak.best, streak.current);
  const freezeEarned = streak.current % 7 === 0 && streak.freezes < 2; if (freezeEarned) streak.freezes += 1;
  return { save: next, freezeUsed, endedAt, freezeEarned };
}

function dayKeyFromNumber(day: number): string {
  const z = Math.floor((1_792_886_400_000 + (day - 1) * 86_400_000) / 86_400_000) + 719_468;
  const era = Math.floor(z / 146_097); const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1_460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  let year = yoe + era * 400; const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153); const date = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9); year += month <= 2 ? 1 : 0;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
}
