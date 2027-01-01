import type { Item, Move } from './types';

/** Remembered once, applied to every workout. Null means the workout as written. */
export type Prefer = 'no_floor' | 'seated' | null;
export const fits = (m: Move, p: Prefer) => p === null || (p === 'seated' ? m.seated : !m.setup.includes('floor'));
/** The reviewed switch that suits this person, or null to keep the original. */
export const preferred = (i: Item, p: Prefer): string | null =>
  fits(i, p) ? null : [...i.alternatives, ...(i.others ?? [])].find((m) => fits(m, p))?.exerciseId ?? null;
