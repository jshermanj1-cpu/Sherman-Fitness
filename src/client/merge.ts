import type { Work } from './store';

/** What the server has for today. */
export interface Saved { level: 1 | 2 | 3 | null; revision: number; items: { alt: string | null; done?: boolean }[] }
/** `clash` is set when both devices changed the same thing. Until the person chooses, `work` stays as it was here. */
export interface Merged { work: Work; clash?: { mine: Work; theirs: Work } }

/**
 * Brings this device up to date, comparing both sides with the state they last agreed on. A line nobody touched here
 * takes the saved value, checked or not. A line changed only here is kept. A line changed on both sides is a clash.
 */
export function mergeWork(local: Work, saved: Saved): Merged {
  const { level, revision, items } = saved;
  if ((local.revision ?? 0) >= revision) return { work: local };
  if (!level || !items.length) return { work: { ...local, revision } }; // nothing was ever saved there
  const base = local.base ?? { level: local.level, checks: local.checks.map(() => false), subs: local.subs };
  const remote = { level, checks: items.map((i) => !!i.done), subs: items.map((i) => i.alt ?? null) };
  const settled = { revision, base: remote, finished: false, key: undefined, unsaved: false };
  type Lines = { checks: boolean[]; subs: (string | null)[] };
  const same = (a: Lines, b: Lines, n: number) => a.checks[n] === b.checks[n] && (a.subs[n] ?? null) === (b.subs[n] ?? null);
  const allSame = (a: Lines, b: Lines) => a.checks.length === b.checks.length && a.checks.every((_, n) => same(a, b, n));
  const theirs: Work = { ...local, ...settled, ...remote, started: true, timers: {} };

  const touched = local.started && (local.level !== base.level || !allSame(local, base));
  if (!touched) return { work: theirs };
  const mine: Work = { ...local, ...settled };
  if (local.level !== level || base.level !== level) {
    if (local.level === level && allSame(local, remote)) return { work: mine };
    if (level === base.level && allSame(remote, base)) return { work: mine }; // only this device changed level
    return { work: local, clash: { mine, theirs } };
  }
  const from = local.checks.map((_, n) => (same(local, base, n) ? 'theirs' : same(remote, base, n) || same(local, remote, n) ? 'mine' : 'clash'));
  const pick = (clash: 'mine' | 'theirs'): Work => {
    const keep = from.map((f) => (f === 'clash' ? clash : f) === 'mine');
    return {
      ...local, ...settled, checks: keep.map((k, n) => (k ? local : remote).checks[n]), subs: keep.map((k, n) => (k ? local : remote).subs[n]),
      timers: Object.fromEntries(Object.entries(local.timers).filter(([n]) => keep[+n] || same(local, remote, +n))),
    };
  };
  return from.includes('clash') ? { work: local, clash: { mine: pick('mine'), theirs: pick('theirs') } } : { work: pick('mine') };
}
