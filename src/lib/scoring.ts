import { addDays, mondayOf, type Day } from './time';

export interface Totals { week: number; all: number; streak: number; best: number }

/**
 * `credited` are finished team days. `paused` are days the whole team was paused:
 * they neither break nor extend a run for anyone without credit.
 */
export function totals(credited: Iterable<Day>, paused: ReadonlySet<Day>, today: Day): Totals {
  const done = new Set([...credited].filter((d) => d <= today)), days = [...done].sort(), monday = mondayOf(today);
  const gapIsPaused = (from: Day, to: Day) => {
    for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) if (!paused.has(d)) return false;
    return true;
  };
  let best = 0, run = 0;
  days.forEach((d, i) => { run = i && gapIsPaused(days[i - 1], d) ? run + 1 : 1; best = Math.max(best, run); });
  // Today is still open, so an unfinished today never breaks the streak.
  const last = days.at(-1);
  const streak = last && (last === today || gapIsPaused(last, today)) ? run : 0;
  return { week: days.filter((d) => d >= monday).length, all: days.length, streak, best };
}

/** Equal scores share a rank and the next rank skips the occupied places. Ties read alphabetically. */
export function rank<T extends { nickname: string }>(rows: T[], score: (r: T) => number): (T & { rank: number })[] {
  const sorted = rows.filter((r) => score(r) > 0).sort((a, b) => score(b) - score(a) || a.nickname.localeCompare(b.nickname, 'en', { sensitivity: 'base' }));
  let place = 0;
  return sorted.map((r, i) => { if (!i || score(sorted[i - 1]) !== score(r)) place = i + 1; return { ...r, rank: place }; });
}
