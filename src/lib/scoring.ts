import type { DaySet } from './rest';
import { addDays, weekStart, type Day } from './time';

export interface Totals { week: number; all: number; streak: number; best: number }

/**
 * `credited` are finished team days. `paused` are team pauses and the person's weekly rest day:
 * they neither break nor extend a run for anyone without credit.
 */
export function totals(credited: Iterable<Day>, paused: DaySet, today: Day): Totals {
  const done = new Set([...credited].filter((d) => d <= today)), days = [...done].sort(), start = weekStart(today);
  const gapIsPaused = (from: Day, to: Day) => {
    for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) if (!paused.has(d)) return false;
    return true;
  };
  let best = 0, run = 0;
  days.forEach((d, i) => { run = i && gapIsPaused(days[i - 1], d) ? run + 1 : 1; best = Math.max(best, run); });
  // Today is still open, so an unfinished today never breaks the streak.
  const last = days.at(-1);
  const streak = last && (last === today || gapIsPaused(last, today)) ? run : 0;
  return { week: days.filter((d) => d >= start).length, all: days.length, streak, best };
}

export type Milestone = { kind: 'first' | 'total' | 'back'; all: number };
const ROUND = new Set([10, 25, 50, 75, 100, 150, 200, 250, 300, 365]), BREAK = 7;
/** Something worth celebrating about today's finished workout, if anything. */
export function milestone(credited: Iterable<Day>, paused: DaySet, today: Day): Milestone | null {
  const days = [...new Set(credited)].filter((d) => d <= today).sort(), all = days.length;
  if (days.at(-1) !== today) return null;
  if (all === 1) return { kind: 'first', all };
  if (ROUND.has(all) || (all > 365 && all % 100 === 0)) return { kind: 'total', all };
  let away = 0;
  for (let d = addDays(days[all - 2], 1); d < today && away < BREAK; d = addDays(d, 1)) if (!paused.has(d)) away++;
  return away >= BREAK ? { kind: 'back', all } : null;
}

/** Equal scores share a rank and the next rank skips the occupied places. Ties read alphabetically. */
export function rank<T extends { nickname: string }>(rows: T[], score: (r: T) => number): (T & { rank: number })[] {
  const sorted = rows.filter((r) => score(r) > 0).sort((a, b) => score(b) - score(a) || a.nickname.localeCompare(b.nickname, 'he', { sensitivity: 'base' }));
  let place = 0;
  return sorted.map((r, i) => { if (!i || score(sorted[i - 1]) !== score(r)) place = i + 1; return { ...r, rank: place }; });
}
