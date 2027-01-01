import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { mergeWork } from '@/client/merge';
import { clearPrivate, dropOld, readWork, writeWork, type Work } from '@/client/store';
import { at, freshDb, newTeam, type Person } from './helpers';

beforeAll(async () => { await freshDb(); });

/** One phone: what it shows, and what it does when it opens the page or saves. Uses the same merge as the screen. */
class Phone {
  work!: Work; clash: ReturnType<typeof mergeWork>['clash'];
  constructor(private p: Person, private pid: string) {}
  async open() {
    const v = (await this.p.get(`t/${this.pid}/today`)).data, r = v.member.result, l = v.challenge.snapshot.levels;
    this.levels = l; this.day = v.day; this.version = v.challenge.version;
    const m = mergeWork(this.work ?? this.fresh(1, 0), r); this.work = m.work; this.clash = m.clash; return this;
  }
  private levels!: any[][]; private day!: string; private version!: string;
  private fresh(level: 1 | 2 | 3, revision: number): Work { const checks = this.levels[level - 1].map(() => false), subs = checks.map(() => null); return { version: this.version, level, started: false, checks, subs, timers: {}, finished: false, revision, base: { level, checks, subs } }; }
  level(level: 1 | 2 | 3) { this.work = { ...this.fresh(level, 0), started: true, revision: this.work.revision, base: this.work.base }; return this; }
  check(n: number, on = true) { this.work = { ...this.work, started: true, checks: this.work.checks.map((c, i) => (i === n ? on : c)) }; return this; }
  swap(n: number) { const alt = this.levels[this.work.level - 1][n].alternatives[0].exerciseId; this.work = { ...this.work, subs: this.work.subs.map((x, i) => (i === n ? alt : x)), checks: this.work.checks.map((c, i) => (i === n ? false : c)) }; return alt; }
  body() { const w = this.work; return { day: this.day, version: this.version, level: w.level, revision: w.revision, key: crypto.randomUUID(), items: this.levels[w.level - 1].map((i, n) => ({ exerciseId: i.exerciseId, alt: w.subs[n], done: w.checks[n] })) }; }
  async save() {
    const r = await this.p.post(`t/${this.pid}/partial`, this.body());
    if (r.status === 200) this.work = { ...this.work, revision: r.data.result.revision, base: { level: this.work.level, checks: this.work.checks, subs: this.work.subs } };
    return r;
  }
}
async function two() {
  at('2027-04-06T09:00:00Z'); const { captain, pid } = await newTeam(), a = new Phone(captain, pid), b = new Phone(captain, pid);
  await a.open(); await b.open(); const saved = async () => { const r = (await captain.get(`t/${pid}/today`)).data.member.result; return [r.level, r.items.map((i: any) => i.done), r.revision]; };
  return { captain, pid, a, b, saved };
}

describe('two devices', () => {
  it('never bring back an exercise that was unchecked on the other one', async () => {
    const { a, b, saved } = await two();
    a.level(2).check(0); expect((await a.save()).status).toBe(200);
    await b.open(); expect(b.work.checks).toEqual([true, false]); b.check(0, false); await b.save();
    await a.open(); expect(a.work.checks).toEqual([false, false]); expect(a.clash).toBeUndefined();
    a.check(1); await a.save(); expect(await saved()).toEqual([2, [false, true], 3]);
  });
  it('keep a new check here while taking a cleared one from there', async () => {
    const { a, b } = await two();
    a.level(3).check(0).check(1); await a.save(); await b.open(); b.check(0, false); await b.save();
    a.check(2); expect((await a.save()).status).toBe(409);
    await a.open(); expect(a.clash).toBeUndefined(); expect(a.work.checks).toEqual([false, true, true]); expect((await a.save()).status).toBe(200);
  });
  it('take over a switched exercise, and ask when both changed the same one', async () => {
    const { a, b, saved } = await two();
    a.level(2).check(0); await a.save(); await b.open(); const alt = b.swap(0); await b.save();
    a.check(1); await a.open(); expect(a.work).toMatchObject({ checks: [false, true], subs: [alt, null] });
    await a.save(); await b.open(); expect(b.work.checks).toEqual([false, true]);
    b.check(0); await b.save(); a.work = { ...a.work, subs: [null, null] }; const before = a.work;
    await a.open(); expect(a.work).toBe(before); // nothing is lost or sent until the person chooses
    expect((await a.save()).status).toBe(409);
    expect(a.clash!.mine).toMatchObject({ checks: [false, true], subs: [null, null] }); expect(a.clash!.theirs).toMatchObject({ checks: [true, true], subs: [alt, null] });
    a.work = a.clash!.mine; await a.save(); expect((await saved())[1]).toEqual([false, true]);
  });
  it('follow a level change, keep one made only here, and ask when both moved on', async () => {
    const { a, b } = await two();
    a.level(2).check(0); await a.save(); await b.open(); b.level(3).check(2); await b.save();
    await a.open(); expect(a.work).toMatchObject({ level: 3, checks: [false, false, true] });
    a.level(1); b.check(0); await b.save(); await a.open(); expect([a.clash!.mine.level, a.clash!.theirs.level]).toEqual([1, 3]);
    a.work = a.clash!.theirs; expect((await a.save()).status).toBe(200);
    await b.open(); b.level(1).check(0); await b.save(); await a.open(); expect(a.work).toMatchObject({ level: 1, checks: [true] });
  });
  it('still refuse a late Finish after rest', async () => {
    const { captain, pid, a } = await two(); a.level(1).check(0); const late = a.body();
    await captain.post(`t/${pid}/rest`, { day: late.day, revision: 0, key: 'rest-key-9' });
    for (const revision of [0, 1]) expect((await captain.post(`t/${pid}/finish`, { ...late, revision, key: crypto.randomUUID() })).status).toBe(409);
  });
  it('treat a list kept by an older version of the site as changed only where something is checked', () => {
    const old: Work = { version: 'v', level: 2, started: true, checks: [false, true], subs: [null, 'x'], timers: {}, finished: false };
    const { work, clash } = mergeWork(old, { level: 2, revision: 1, items: [{ alt: null, done: true }, { alt: 'x', done: false }] });
    expect(clash).toBeUndefined(); expect(work.checks).toEqual([true, true]);
  });
});

describe('a browser that refuses to store anything', () => {
  const g = globalThis as any; afterEach(() => { clearPrivate(); delete g.localStorage; });
  const draft: Work = { version: 'v', level: 1, started: true, checks: [true], subs: [null], timers: {}, finished: true, saveOnJoin: true };
  it.each([['throws on write', { getItem: () => null, setItem() { throw new Error('denied'); }, removeItem() {} }], ['throws on everything', new Proxy({}, { get() { throw new Error('denied'); } })], ['is missing', undefined]])('keeps the draft through joining when storage %s', (_, storage) => {
    Object.defineProperty(g, 'localStorage', { value: storage, configurable: true });
    expect(writeWork('guest', 'p', '2027-04-06', draft)).toBe(false); expect(readWork('guest', 'p', '2027-04-06')).toEqual(draft);
    writeWork('guest', 'p', '2027-04-06', null); expect(readWork('guest', 'p', '2027-04-06')).toBeNull();
    writeWork('me', 'p', '2027-04-05', { ...draft, finished: false }); expect(dropOld('me', 'p', '2027-04-06')).toBe(true); expect(readWork('me', 'p', '2027-04-05')).toBeNull();
  });
});
