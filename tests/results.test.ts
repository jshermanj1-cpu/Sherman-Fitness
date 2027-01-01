import { beforeAll, describe, expect, it } from 'vitest';
import { publishedCards, approveCard, withdrawCard } from '@/lib/challenge';
import { mergeWork } from '@/client/store';
import type { Db } from '@/lib/db';
import { LIBRARY } from '@/lib/library';
import { at, freshDb, join, newTeam, Person } from './helpers';

let db: Db;
beforeAll(async () => { db = await freshDb(); });

describe('finishing a workout', () => {
  it('follows the Sunny example through the API', async () => {
    at('2027-03-04T09:00:00Z');
    const { invite, pid } = await newTeam(), sunny = await join(invite, 'Sunny');
    for (const d of ['05', '06', '07']) { at(`2027-03-${d}T09:00:00Z`); expect((await sunny.finish(pid)).status).toBe(200); }
    at('2027-03-08T09:00:00Z');
    expect((await sunny.get(`t/${pid}/today`)).data.member.totals).toMatchObject({ week: 1, streak: 3 });
    expect((await sunny.finish(pid, 1)).data.totals).toMatchObject({ week: 2, streak: 4 });
    at('2027-03-09T09:00:00Z');
    const t = (await sunny.get(`t/${pid}/today`)).data;
    expect((await sunny.post(`t/${pid}/rest`, { day: t.day, revision: 0, key: 'rest-key-1' })).data.result.state).toBe('rest');
    at('2027-03-10T09:00:00Z');
    expect((await sunny.get(`t/${pid}/today`)).data.member.totals).toMatchObject({ week: 2, streak: 0, best: 4 });
  });
  it('gives one credit at any level, with substitutes, and remembers the level', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, invite, pid } = await newTeam(), b = await join(invite, 'Bo'), c = await join(invite, 'Cy');
    await captain.finish(pid, 1); await b.finish(pid, 3); await c.finish(pid, 2, true);
    const v = (await captain.get(`t/${pid}/today`)).data.member;
    expect(v.goal.done).toBe(3); expect(v.totals.all).toBe(1);
    expect((await b.get(`t/${pid}/today`)).data.member.level).toBe(3);
  });
  it('switches one exercise for another, for the same credit, and remembers it', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), body = await captain.finishBody(pid, 3), before = body.items.map((i: any) => i.alt);
    const line = (await captain.get(`t/${pid}/today`)).data.challenge.snapshot.levels[2][1], other = line.others[0];
    body.items[1].alt = 'not-an-exercise';
    expect((await captain.post(`t/${pid}/finish`, body)).status).toBe(400);
    body.items[1].alt = other.exerciseId; Object.assign(body, { key: 'switched-key' });
    const done = await captain.post(`t/${pid}/finish`, body);
    expect(done.data.totals.week).toBe(1);
    expect(done.data.result.items.map((i: any) => i.alt)).toEqual([before[0], other.exerciseId, before[2]]);
    const day = (await captain.get(`t/${pid}/progress?month=2027-04`)).data.days[5];
    expect(day.items.map((i: any) => i.swap)).toEqual([null, 'other', null]); expect(day.items[1].text).toBe(other.text);
  });
  it('adds the choices to an unreviewed workout saved without them, but never to a reviewed one', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), full = (await captain.get(`t/${pid}/today`)).data.challenge.snapshot;
    // As the version before pictures and preferences wrote it: no other choices, no pictures, and fewer moves marked as possible sitting.
    const before = ({ others, art, ...m }: any) => ({ ...m, seated: m.seated && m.setup.includes('chair') });
    const old = { ...full, levels: full.levels.map((l: any) => l.map((i: any) => ({ ...before(i), alternatives: i.alternatives.map(before) }))) };
    const save = (preview: boolean) => db.query('update daily_challenges set snapshot=$1, preview=$2 where team_id=(select id from teams where public_id=$3)', [JSON.stringify(old), preview, pid]);
    await save(true);
    expect((await captain.get(`t/${pid}/today`)).data.challenge.snapshot).toEqual(full);
    const body = await captain.finishBody(pid, 2); body.items[0].alt = full.levels[1][0].others[0].exerciseId;
    await save(false);
    expect((await captain.get(`t/${pid}/today`)).data.challenge.snapshot).toEqual(old);
    expect((await captain.post(`t/${pid}/finish`, body)).status).toBe(400);
    await save(true);
    expect((await captain.post(`t/${pid}/finish`, { ...body, key: 'second-key-1' })).status).toBe(200);
  });
  it('never double-counts a double tap, a retry or a second device', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), body = await captain.finishBody(pid);
    const all = await Promise.all([body, body, { ...body, key: 'another-device' }, { ...body, key: 'third-device' }].map((b) => captain.post(`t/${pid}/finish`, b)));
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(all.at(-1)!.data.totals.all).toBe(1); expect(all.at(-1)!.data.goal.done).toBe(1);
  });
  it('refuses an old save over a newer one, accepts a retry, and never lets a late Finish end a rest day', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), b = await captain.finishBody(pid, 2), key = () => crypto.randomUUID();
    const save = (done: boolean[], revision: number) => captain.post(`t/${pid}/partial`, { ...b, revision, items: b.items.map((i: any, n: number) => ({ ...i, done: done[n] })) });
    expect((await save([true, false], 0)).data.result).toMatchObject({ state: 'partial', revision: 1 });
    expect((await save([true, false], 0)).data.result.revision).toBe(1); // the same save, sent again
    const old = await save([false, false], 0);
    expect(old.status).toBe(409); expect(old.data.error).toMatchObject({ code: 'changed_elsewhere', message: 'האימון השתנה במכשיר אחר. הנה המצב העדכני.' });
    expect((await captain.get(`t/${pid}/today`)).data.member.result.items[0].done).toBe(true);
    const rest = { day: b.day, revision: 1, key: 'rest-key-1' };
    expect((await captain.post(`t/${pid}/rest`, rest)).data.result).toMatchObject({ state: 'rest', revision: 2 }); expect((await captain.post(`t/${pid}/rest`, rest)).status).toBe(200);
    for (const revision of [0, 1, 2]) expect((await captain.post(`t/${pid}/finish`, { ...b, revision, key: key() })).status).toBe(409);
    expect((await save([true, true], 2)).status).toBe(409);
    const back = (await captain.post(`t/${pid}/undo`, { day: b.day, revision: 2, key: key() })).data.result;
    expect(back).toMatchObject({ state: 'undone', level: 2, revision: 3 }); expect(back.items.map((i: any) => i.done)).toEqual([true, false]); // checks survive the rest
    const done = { ...b, revision: 3, key: key() };
    expect((await captain.post(`t/${pid}/finish`, done)).data.totals.all).toBe(1); expect((await captain.post(`t/${pid}/finish`, done)).data.totals.all).toBe(1);
  });
  it('keeps checks made before choosing to rest midway', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), b = await captain.finishBody(pid, 3), items = b.items.map((i: any, n: number) => ({ ...i, done: n < 2 }));
    expect((await captain.post(`t/${pid}/rest`, { ...b, items, key: 'rest-key-2' })).data.result.state).toBe('rest');
    const back = (await captain.post(`t/${pid}/undo`, { day: b.day, revision: 1, key: 'undo-key-2' })).data.result;
    expect(back.items.map((i: any) => i.done)).toEqual([true, true, false]); expect(back.level).toBe(3);
  });
  it('joins checks from two devices', () => {
    const local = { version: 'v', level: 2 as const, started: true, checks: [false, true], subs: [null, 'x'], timers: {}, finished: false, revision: 0 };
    const saved = { level: 2 as const, revision: 1, items: [{ alt: 'y', done: true }, { alt: null, done: false }] };
    expect(mergeWork(local, saved)).toMatchObject({ checks: [true, true], subs: ['y', 'x'], revision: 1 });
    expect(mergeWork({ ...local, revision: 1 }, saved).checks).toEqual([false, true]);
    expect(mergeWork(local, { ...saved, level: 1, items: [{ alt: null, done: true }] })).toMatchObject({ level: 1, checks: [true] });
    expect(mergeWork(local, { level: null, revision: 2, items: [] })).toMatchObject({ checks: [false, true], revision: 2 });
  });
  it('keeps an undone workout undone when an old request arrives late', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), body = await captain.finishBody(pid);
    await captain.post(`t/${pid}/finish`, body);
    const undone = await captain.post(`t/${pid}/undo`, { day: body.day, revision: 0, key: 'undo-key-1' });
    expect(undone.data).toMatchObject({ result: { state: 'undone', revision: 1, level: 1 }, totals: { week: 0, all: 0, streak: 0, best: 0 }, goal: { done: 0 } });
    expect(undone.data.result.items).toHaveLength(1);
    for (const late of [body, { ...body, key: 'never-arrived-before' }]) expect((await captain.post(`t/${pid}/finish`, late)).data.error.code).toBe('changed_elsewhere');
    expect((await captain.get(`t/${pid}/today`)).data.member.totals.all).toBe(0);
    expect((await captain.finish(pid)).data.totals.all).toBe(1);
    await captain.post(`t/${pid}/undo`, { day: body.day, revision: 0, key: 'undo-key-1' }); // late undo retry
    expect((await captain.get(`t/${pid}/today`)).data.member.totals.all).toBe(1);
  });
  it('checks the day, the version and every row', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), body = await captain.finishBody(pid, 3);
    const code = async (b: object) => (await captain.post(`t/${pid}/finish`, { ...body, ...b })).data.error.code;
    expect(await code({ items: body.items.slice(1) })).toBe('bad_items');
    expect(await code({ items: body.items.map((i: any) => ({ ...i, done: false })) })).toBe('not_finished');
    expect(await code({ items: body.items.map((i: any) => ({ ...i, alt: 'made-up' })) })).toBe('bad_items');
    expect(await code({ version: 'old' })).toBe('wrong_version');
    expect(await code({ day: '2027-04-07' })).toBe('day_closed');
    expect(await code({ day: 'soon' })).toBe('bad_day');
  });
  it('closes at team midnight but still honours a save accepted before it', async () => {
    at('2027-04-06T22:59:30Z'); // 23:59:30 in London
    const { captain, invite, pid } = await newTeam(), late = await join(invite, 'Late');
    const a = await captain.finishBody(pid), b = await late.finishBody(pid);
    expect((await captain.post(`t/${pid}/finish`, a)).status).toBe(200);
    at('2027-04-06T23:00:00Z');
    expect((await captain.post(`t/${pid}/finish`, a)).status).toBe(200);
    expect((await late.post(`t/${pid}/finish`, b)).data.error).toMatchObject({ code: 'day_closed' });
    const t = (await late.get(`t/${pid}/today`)).data;
    expect(t.day).toBe('2027-04-07'); expect(t.member.totals.all).toBe(0);
    expect((await captain.post(`t/${pid}/undo`, { day: a.day, revision: 0, key: 'undo-late-1' })).data.error.code).toBe('day_closed');
  });
  it('saves unfinished work without credit and shows it in the calendar', async () => {
    at('2027-04-06T09:00:00Z');
    const { captain, pid } = await newTeam(), body = await captain.finishBody(pid, 2);
    body.items[1].done = false;
    expect((await captain.post(`t/${pid}/partial`, body)).data).toMatchObject({ result: { state: 'partial' }, totals: { all: 0 } });
    at('2027-04-07T09:00:00Z'); await captain.finish(pid, 1, true);
    at('2027-04-09T09:00:00Z');
    const { days } = (await captain.get(`t/${pid}/progress`)).data;
    expect(days.slice(4, 10).map((d: any) => d.status)).toEqual(['none', 'unfinished', 'complete', 'missed', 'open', 'none']);
    expect(days[6].items[0].swap).toBe('easier');
  });
});

describe('the daily workout', () => {
  it('is the same for simultaneous first visitors and stays put', async () => {
    at('2027-05-04T09:00:00Z');
    const { pid } = await newTeam();
    at('2027-05-05T09:00:00Z');
    const versions = await Promise.all(Array.from({ length: 12 }, async () => (await new Person().get(`t/${pid}/today`)).data.challenge.version));
    expect(new Set([...versions, (await new Person().get(`t/${pid}/today`)).data.challenge.version]).size).toBe(1);
    at('2027-05-06T09:00:00Z');
    expect((await new Person().get(`t/${pid}/today`)).data.challenge.version).not.toBe(versions[0]);
  });
  it('withdraws unsafe content, keeping earned credit and everyone’s streak', async () => {
    at('2027-06-01T09:00:00Z');
    const { captain, invite, pid } = await newTeam(), other = await join(invite, 'Other');
    await captain.finish(pid); await other.finish(pid);
    at('2027-06-02T09:00:00Z');
    await captain.finish(pid);
    const waiting = await other.finishBody(pid), [{ card_id }] = await db.query(`select card_id from daily_challenges c join teams t on t.id=c.team_id where t.public_id=$1 and day='2027-06-02'`, [pid]);
    await withdrawCard(db, card_id, 'Tester', 'unsafe');
    expect((await other.get(`t/${pid}/today`)).data.challenge).toMatchObject({ state: 'withdrawn', snapshot: null });
    expect((await other.post(`t/${pid}/finish`, waiting)).data.error.code).toBe('withdrawn');
    at('2027-06-03T09:00:00Z');
    expect((await captain.get(`t/${pid}/today`)).data.member.totals).toMatchObject({ all: 2, streak: 2 });
    expect((await other.get(`t/${pid}/today`)).data.member.totals).toMatchObject({ all: 1, streak: 1 });
    expect((await publishedCards(db)).some((c) => c.id === card_id)).toBe(false);
  });
  it('serves only approved content in approved mode, and rests with an alert when there is none', async () => {
    process.env.CONTENT_MODE = 'approved';
    try {
      at('2027-07-06T09:00:00Z');
      const { pid, captain } = await newTeam();
      expect((await captain.get(`t/${pid}/today`)).data.challenge.state).toBe('rest_day');
      expect((await db.query(`select * from operator_alerts where kind='no_workout'`)).length).toBeGreaterThan(0);
      const card = LIBRARY.find((c) => c.id === 'mobility')!;
      await approveCard(db, card.id, 'Dr Test');
      expect((await publishedCards(db)).map((c) => c.id)).toEqual(['mobility']);
      const edited = structuredClone(card); edited.levels[0][0].target = 99;
      expect(await publishedCards(db, [edited])).toEqual([]);
      at('2027-07-07T09:00:00Z');
      expect((await captain.get(`t/${pid}/today`)).data.challenge).toMatchObject({ state: 'active', preview: false, snapshot: { title: 'תנועתיות' } });
    } finally { process.env.CONTENT_MODE = 'preview'; }
  });
});
