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
  /** What that revision held, so changes made since can be told apart. */
  base?: { level: 1 | 2 | 3; checks: boolean[]; subs: (string | null)[] };
}
const PREFIX = 'td:w:';
const name = (who: string, pid: string, day: string) => `${PREFIX}${who}:${pid}:${day}`;
const safely = <T,>(fn: () => T, other: T): T => { try { return fn(); } catch { return other; } };
/** Some browsers refuse to keep anything. The list then lives in memory, which still carries it through signing in and joining. */
const memory = new Map<string, string>();
const keys = () => [...new Set([...memory.keys(), ...safely(() => Object.keys(localStorage), [])])];
const get = (k: string) => memory.get(k) ?? safely(() => localStorage.getItem(k), null);
const remove = (k: string) => { memory.delete(k); safely(() => localStorage.removeItem(k), undefined); };

export const readWork = (who: string, pid: string, day: string) => safely<Work | null>(() => JSON.parse(get(name(who, pid, day)) ?? 'null'), null);
/** False when the list is only in memory and won't survive closing the page, so the screen can say so. */
export function writeWork(who: string, pid: string, day: string, work: Work | null): boolean {
  const k = name(who, pid, day);
  if (!work) { remove(k); return true; }
  const text = JSON.stringify(work);
  if (safely(() => { localStorage.setItem(k, text); return true; }, false)) { memory.delete(k); return true; }
  memory.set(k, text); return false;
}
/** Checklists from closed days have no further use. Returns true if this person had one under way. */
export const dropOld = (who: string, pid: string, today: string) => {
  let unfinished = false;
  for (const k of keys()) if (k.startsWith(`${PREFIX}${who}:${pid}:`) && k.slice(-10) < today) {
    const w = safely<Work | null>(() => JSON.parse(get(k)!), null);
    unfinished ||= !!w?.started && (!w.finished || !!w.unsaved); remove(k);
  }
  return unfinished;
};
export const clearPrivate = () => {
  for (const k of keys()) if (k.startsWith('td:')) remove(k);
  safely(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('td:')) sessionStorage.removeItem(k); }, undefined);
};
export const note = {
  get: <T,>(k: string) => safely<T | null>(() => JSON.parse(sessionStorage.getItem(`td:${k}`) ?? 'null'), null),
  set: (k: string, v: unknown) => safely(() => { if (v === null) sessionStorage.removeItem(`td:${k}`); else sessionStorage.setItem(`td:${k}`, JSON.stringify(v)); }, undefined),
};
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
