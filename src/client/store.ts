/** The checklist kept on this phone. One per person (or guest), team and day. */
export interface Timer { elapsed: number; since: number | null }
export interface Work {
  version: string; level: 1 | 2 | 3; started: boolean; checks: boolean[]; subs: (string | null)[]; timers: Record<number, Timer>;
  /** Finished as a guest, so it lives only here. */
  finished: boolean;
  /** The guest asked for this to be added to the team once they join. */
  saveOnJoin?: boolean;
  /** Identifies one Finish tap through every retry. */
  key?: string;
  unsaved?: boolean;
  /** The exercise preference these switches came from. */
  prefer?: string | null;
  /** The server's revision this list last agreed with. */
  revision?: number;
}
/** Brings in newer checks from another device without losing the ones made here. */
export function mergeWork(local: Work, saved: { level: 1 | 2 | 3 | null; revision: number; items: { alt: string | null; done?: boolean }[] }): Work {
  const { items, level, revision } = saved;
  if ((local.revision ?? 0) >= revision) return local;
  if (!level || !items.some((i) => i.done)) return { ...local, revision };
  const both = { ...local, revision, finished: false, key: undefined, unsaved: false };
  if (!local.started || level !== local.level || items.length !== local.checks.length) return { ...both, level, started: true, timers: {}, checks: items.map((i) => !!i.done), subs: items.map((i) => i.alt) };
  return { ...both, checks: local.checks.map((c, n) => c || !!items[n].done), subs: local.subs.map((s, n) => (items[n].done && !local.checks[n] ? items[n].alt : s)) };
}
const PREFIX = 'td:w:';
const name = (who: string, pid: string, day: string) => `${PREFIX}${who}:${pid}:${day}`;
const safely = <T,>(fn: () => T, other: T): T => { try { return fn(); } catch { return other; } };

export const readWork = (who: string, pid: string, day: string) => safely<Work | null>(() => JSON.parse(localStorage.getItem(name(who, pid, day)) ?? 'null'), null);
/** False when this browser refuses to keep anything, so the screen can say so. */
export const writeWork = (who: string, pid: string, day: string, work: Work | null) => safely(() => {
  if (work) localStorage.setItem(name(who, pid, day), JSON.stringify(work)); else localStorage.removeItem(name(who, pid, day));
  return true;
}, false);
/** Checklists from closed days have no further use. Returns true if this person had one under way. */
export const dropOld = (who: string, pid: string, today: string) => safely(() => {
  let unfinished = false;
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith(PREFIX)) continue;
    const day = k.slice(-10);
    if (k.startsWith(`${PREFIX}${who}:${pid}:`) && day < today) { const w = JSON.parse(localStorage.getItem(k)!) as Work; unfinished ||= w.started && (!w.finished || !!w.unsaved); localStorage.removeItem(k); }
  }
  return unfinished;
}, false);
export const clearPrivate = () => safely(() => {
  for (const k of Object.keys(localStorage)) if (k.startsWith('td:')) localStorage.removeItem(k);
  for (const k of Object.keys(sessionStorage)) if (k.startsWith('td:')) sessionStorage.removeItem(k);
}, undefined);
export const note = {
  get: <T,>(k: string) => safely<T | null>(() => JSON.parse(sessionStorage.getItem(`td:${k}`) ?? 'null'), null),
  set: (k: string, v: unknown) => safely(() => { if (v === null) sessionStorage.removeItem(`td:${k}`); else sessionStorage.setItem(`td:${k}`, JSON.stringify(v)); }, undefined),
};
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
