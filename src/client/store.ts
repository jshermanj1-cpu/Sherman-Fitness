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
}
const PREFIX = 'td:w:';
const name = (who: string, pid: string, day: string) => `${PREFIX}${who}:${pid}:${day}`;
const safely = <T,>(fn: () => T, other: T): T => { try { return fn(); } catch { return other; } };

export const readWork = (who: string, pid: string, day: string) => safely<Work | null>(() => JSON.parse(localStorage.getItem(name(who, pid, day)) ?? 'null'), null);
export const writeWork = (who: string, pid: string, day: string, work: Work | null) => safely(() => {
  if (work) localStorage.setItem(name(who, pid, day), JSON.stringify(work)); else localStorage.removeItem(name(who, pid, day));
}, undefined);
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
