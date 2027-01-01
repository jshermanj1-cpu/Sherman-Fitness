import type { Item, Move, Setup } from './types';

/** Remembered once, applied to every workout. Null means the workout as written. */
export type Prefer = 'no_floor' | 'seated' | null;
export const fits = (m: Move, p: Prefer) => p === null || (p === 'seated' ? m.seated : !m.setup.includes('floor'));

/** `missing` lists lines with nothing suitable, which must be said out loud: null alone means "as written". */
export interface Resolved { subs: (string | null)[]; missing: number[] }
/**
 * Picks reviewed switches that suit this person, for the whole level at once so that no exercise comes up twice
 * when it can be avoided. Earlier options win, because they are listed from the closest match on.
 */
export function resolveLevel(level: Item[], p: Prefer): Resolved {
  const options = level.map((i) => [i as Move, ...i.alternatives, ...(i.others ?? [])].filter((m) => fits(m, p)).map((m) => m.exerciseId));
  let best: (string | null)[] = [], least = Infinity;
  const walk = (n: number, picked: string[], cost: number) => {
    if (cost >= least) return;
    if (n === level.length) { best = picked; least = cost; return; }
    if (!options[n].length) return walk(n + 1, [...picked, level[n].exerciseId], cost);
    options[n].forEach((id, rank) => walk(n + 1, [...picked, id], cost + rank + (picked.includes(id) ? 100 : 0)));
  };
  walk(0, [], 0);
  return { subs: best.map((id, n) => (id === level[n].exerciseId ? null : id)), missing: options.flatMap((o, n) => (o.length ? [] : [n])) };
}

/** How a move is actually done by this person. The picture and the equipment line both come from here. */
export function variant(m: Move, p: Prefer): { seated: boolean; setup: Setup[] } {
  const seated = p === 'seated' && m.seated;
  return { seated, setup: seated && !m.setup.includes('chair') ? [...m.setup, 'chair'] : m.setup };
}
