import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/lib/db';
import { LIBRARY } from '@/lib/library';
import { resolveLevel } from '@/lib/library/prefer';
import { setMailer, type Mail } from '@/lib/mail';
import { tick } from '@/lib/reminders';
import { SCHEMA } from '@/lib/schema';
import { at, freshDb, join, newTeam, Person, plusSeconds } from './helpers';

let db: Db;
beforeAll(async () => { db = await freshDb(); });
const today = async (p: Person, pid: string) => (await p.get(`t/${pid}/today`)).data;
const team = async (p: Person, pid: string) => (await p.get(`t/${pid}/team`)).data;
const me = (p: Person, pid: string, body: object) => p.post(`t/${pid}/me`, body);

describe('weekly rest day', () => {
  it('starts today, protects the streak, and appears in the calendar', async () => {
    at('2027-03-04T09:00:00Z'); const { captain, pid } = await newTeam(); // Thursday
    expect((await me(captain, pid, { restDay: 6 })).status).toBe(200);
    await captain.finish(pid); at('2027-03-05T09:00:00Z'); await captain.finish(pid);
    at('2027-03-06T09:00:00Z'); expect((await today(captain, pid)).member).toMatchObject({ weeklyRest: true, totals: { streak: 2 } });
    at('2027-03-07T09:00:00Z'); expect((await captain.finish(pid)).data.totals).toMatchObject({ streak: 3, best: 3, week: 1, all: 3 });
    expect((await today(captain, pid)).member.weeklyRest).toBe(false);
    expect((await captain.get(`t/${pid}/progress`)).data.days.slice(3, 7).map((d: any) => d.status)).toEqual(['complete', 'complete', 'weekly', 'complete']);
    await me(captain, pid, { visible: true }); expect((await team(captain, pid)).boards.streak[0].streak).toBe(3);
  });
  it('can’t be moved to cover a missed day', async () => {
    at('2027-03-08T09:00:00Z'); const { captain, pid } = await newTeam(); // Monday
    const rest = async () => (await captain.get(`t/${pid}/me`)).data.rest;
    await me(captain, pid, { restDay: 6 }); await me(captain, pid, { restDay: 5 }); expect(await rest()).toEqual({ now: 5, next: null }); // corrected the same day
    await captain.finish(pid); at('2027-03-10T09:00:00Z');
    await me(captain, pid, { restDay: 2 }); expect(await rest()).toEqual({ now: 5, next: { weekday: 2 } });
    expect((await today(captain, pid)).member.totals.streak).toBe(0);
    await me(captain, pid, { restDay: null }); await me(captain, pid, { restDay: 3 }); expect((await today(captain, pid)).member.weeklyRest).toBe(false);
    at('2027-03-14T09:00:00Z'); expect(await rest()).toEqual({ now: 3, next: null });
    expect((await me(captain, pid, { restDay: 8 })).status).toBe(400);
  });
  it('stops personal reminders on that day only', async () => {
    at('2027-03-04T09:00:00Z'); const own = await freshDb(), { invite, pid } = await newTeam(), ann = await join(invite, 'Ann'), sent: Mail[] = [];
    await me(ann, pid, { restDay: 5 }); await ann.post(`t/${pid}/reminder`, { enabled: true, days: [1, 2, 3, 4, 5, 6, 7], time: '08:00', zone: 'Europe/London' });
    setMailer(async (m) => { sent.push(m); });
    at('2027-03-05T08:01:00Z'); await tick(own); expect(sent).toHaveLength(0); at('2027-03-06T08:01:00Z'); await tick(own); expect(sent).toHaveLength(1);
    db = await freshDb();
  });
});

describe('cheers', () => {
  it('go once to a teammate on the board who finished today, and can be taken back', async () => {
    at('2027-03-09T09:00:00Z'); const { captain, invite, pid } = await newTeam(), ann = await join(invite, 'Ann', true), shy = await join(invite, 'Shy');
    const idOf = async (name: string) => (await team(captain, pid)).captain.members.find((m: any) => m.nickname === name).id;
    const annId = await idOf('Ann'), cheer = (p: Person, member: string, on = true) => p.post(`t/${pid}/cheer`, { member, on });
    expect((await cheer(captain, annId)).data.error.code).toBe('no_cheer'); // not finished yet
    await ann.finish(pid); await shy.finish(pid);
    expect((await team(shy, pid)).finished).toEqual([{ id: annId, nickname: 'Ann', cheerable: true, cheers: 0, mine: false, you: false }]);
    expect((await cheer(captain, annId)).data[0]).toMatchObject({ cheers: 1, mine: true }); expect((await cheer(captain, annId)).data[0].cheers).toBe(1);
    await cheer(shy, annId);
    expect((await today(ann, pid)).member.cheers).toEqual({ names: [], more: 2 }); // neither sender is on the board
    await me(captain, pid, { visible: true }); expect((await today(ann, pid)).member.cheers).toEqual({ names: ['Sam'], more: 1 });
    expect((await cheer(captain, annId, false)).data[0]).toMatchObject({ cheers: 1, mine: false });
    expect((await cheer(ann, annId)).status).toBe(409); expect((await cheer(captain, await idOf('Shy'))).status).toBe(409);
    await me(ann, pid, { cheerable: false });
    expect((await cheer(captain, annId)).status).toBe(409); expect((await team(captain, pid)).finished[0]).toMatchObject({ cheerable: false, cheers: 0 }); expect((await today(ann, pid)).member.cheers).toEqual({ names: [], more: 0 });
    const outsider = new Person(); await outsider.signIn(); expect((await cheer(outsider, annId)).status).toBe(403);
    at('2027-03-10T09:00:00Z'); expect((await team(captain, pid)).finished).toEqual([]);
  });
});

it('counts the same cheers on the board and for the person, whoever leaves or comes back', async () => {
  at('2027-03-09T09:00:00Z'); const { captain, invite, pid } = await newTeam(), ann = await join(invite, 'Ann', true), bo = await join(invite, 'Bo', true), cy = await join(invite, 'Cy');
  await ann.finish(pid); const id = (await team(captain, pid)).finished[0].id;
  const totals = async () => { const c = (await today(ann, pid)).member.cheers, board = (await team(captain, pid)).finished[0].cheers; expect(c.names.length + c.more).toBe(board); return [c.names, c.more]; };
  for (const p of [bo, cy]) await p.post(`t/${pid}/cheer`, { member: id });
  expect(await totals()).toEqual([['Bo'], 1]);
  await me(cy, pid, { visible: true }); expect((await totals())[1]).toBe(0);
  plusSeconds(60); await bo.post(`t/${pid}/leave`); expect(await totals()).toEqual([['Cy'], 0]);
  const cyId = (await team(captain, pid)).captain.members.find((m: any) => m.nickname === 'Cy').id;
  await captain.post(`t/${pid}/remove`, { member: cyId }); expect(await totals()).toEqual([[], 0]);
  plusSeconds(60); await bo.post('join', { token: invite, nickname: 'Bo', visible: true }); expect(await totals()).toEqual([['Bo'], 0]);
});

it('finds seated exercises in a workout saved before preferences existed', async () => {
  at('2027-03-09T09:00:00Z'); const { captain, pid } = await newTeam();
  const before = ({ others, art, ...m }: any) => ({ ...m, seated: m.seated && m.setup.includes('chair') });
  await today(captain, pid); await me(captain, pid, { prefer: 'seated' });
  for (const c of LIBRARY) {
    const levels = c.levels.map((l) => l.map((i) => ({ ...before(i), alternatives: i.alternatives.map(before) })));
    await db.query('update daily_challenges set snapshot=$1 where team_id=(select id from teams where public_id=$2)', [JSON.stringify({ title: c.title, levels }), pid]);
    const saved = (await today(captain, pid)).challenge.snapshot.levels;
    expect(saved.map((l: any) => resolveLevel(l, 'seated').missing), c.id).toEqual([[], [], []]);
  }
  const body = await captain.finishBody(pid, 3), level = (await today(captain, pid)).challenge.snapshot.levels[2];
  resolveLevel(level, 'seated').subs.forEach((alt, n) => { body.items[n].alt = alt; });
  expect((await captain.post(`t/${pid}/finish`, body)).data.totals.all).toBe(1);
});

it('finds different seated exercises in the workouts that really ran before the upgrade, and leaves reviewed ones alone', async () => {
  at('2027-03-09T09:00:00Z'); const { captain, pid } = await newTeam(); await me(captain, pid, { prefer: 'seated' }); await today(captain, pid);
  const old = JSON.parse(readFileSync('tests/fixtures/pre-upgrade.json', 'utf8')) as Record<string, { title: string; levels: any[][] }>;
  const store = (snapshot: object, preview: boolean) => db.query('update daily_challenges set snapshot=$1, preview=$2 where team_id=(select id from teams where public_id=$3)', [JSON.stringify(snapshot), preview, pid]);
  expect(Object.keys(old).sort()).toEqual(['bridge-builder', 'core-control', 'side-to-side']);
  for (const [id, snapshot] of Object.entries(old)) {
    await store(snapshot, true);
    const levels = (await today(captain, pid)).challenge.snapshot.levels;
    levels.forEach((l: any[], n: number) => {
      const { subs, missing } = resolveLevel(l, 'seated'), ids = l.map((i, k) => subs[k] ?? i.exerciseId);
      expect(missing).toEqual([]); expect(new Set(ids).size, `${id} ${n + 1}: ${ids}`).toBe(ids.length);
      l.forEach((i, k) => expect(i.others.map((m: any) => m.exerciseId)).toEqual(expect.arrayContaining(snapshot.levels[n][k].others.map((m: any) => m.exerciseId)))); // earlier picks stay valid
    });
  }
  // Checks saved against the old list survive, including a choice that only the old list offered first.
  const body = await captain.finishBody(pid, 3), alt = old['side-to-side'].levels[2][0].others[0].exerciseId; await store(old['side-to-side'], true);
  const items = old['side-to-side'].levels[2].map((i, n) => ({ exerciseId: i.exerciseId, alt: n ? null : alt, done: n < 2 }));
  expect((await captain.post(`t/${pid}/partial`, { ...body, items })).status).toBe(200);
  expect((await today(captain, pid)).member.result.items).toMatchObject([{ alt, done: true }, { done: true }, { done: false }]);
  await store(old['core-control'], false); expect((await today(captain, pid)).challenge.snapshot).toEqual(old['core-control']);
});

it('remembers preferences and celebrations, also after leaving and coming back', async () => {
  at('2027-03-09T09:00:00Z'); const { invite, pid } = await newTeam(), ann = await join(invite, 'Ann');
  expect((await ann.finish(pid)).data.milestone).toEqual({ kind: 'first', all: 1 });
  expect((await me(ann, pid, { prefer: 'handstands' })).status).toBe(400);
  await me(ann, pid, { prefer: 'seated', celebrate: false });
  expect((await today(ann, pid)).member).toMatchObject({ prefer: 'seated', milestone: null });
  plusSeconds(60); await ann.post(`t/${pid}/leave`); plusSeconds(60); await ann.post('join', { token: invite, nickname: 'Ann' });
  expect((await ann.get(`t/${pid}/me`)).data).toMatchObject({ prefer: 'seated', celebrate: false, cheerable: true });
});

it('prepares last week’s summary for the captain, without names', async () => {
  at('2027-03-04T09:00:00Z'); const { captain, invite, pid } = await newTeam(), ann = await join(invite, 'Ann', true);
  await ann.finish(pid); at('2027-03-06T09:00:00Z'); await ann.finish(pid); await captain.finish(pid);
  expect((await team(captain, pid)).captain.lastWeek).toBeNull();
  at('2027-03-07T09:00:00Z'); const w = (await team(captain, pid)).captain.lastWeek;
  expect(w.start).toBe('2027-02-28'); expect(w.text).toContain('עשינו יחד 3 אימונים. היעד שלנו היה 3.'); expect(w.text).toContain('★ הגענו ליעד!'); expect(w.text).toContain(`/t/${pid}`); expect(w.text).not.toContain('Ann');
  expect((await team(ann, pid)).captain).toBeNull();
  at('2027-03-14T09:00:00Z'); expect((await team(captain, pid)).captain.lastWeek.text).toContain('שבוע חדש, התחלה חדשה');
});

it('moves goals saved for Monday weeks to Sunday, once', async () => {
  at('2027-03-02T09:00:00Z'); const { captain, pid } = await newTeam();
  const id = (await db.query<{ id: string }>('select id from teams where public_id=$1', [pid]))[0].id;
  await db.query(`insert into weekly_goals(team_id, monday, target, member_count) values ($1,'2027-03-08',7,1),($1,'2027-03-15',8,1)`, [id]);
  await db.query(`update teams set next_target=9, next_target_week='2027-03-22' where id=$1`, [id]);
  for (const _ of [1, 2]) for (const s of SCHEMA.split(';').filter((x) => x.trim())) await db.query(s);
  expect((await db.query('select monday, target from weekly_goals where team_id=$1 order by monday', [id])).map((r) => [r.monday, r.target])).toEqual([['2027-03-07', 7], ['2027-03-14', 8]]);
  at('2027-03-16T09:00:00Z'); expect((await today(captain, pid)).member.goal.target).toBe(8);
  at('2027-03-22T09:00:00Z'); expect((await today(captain, pid)).member.goal.target).toBe(9);
});

it('shows today’s saved checks in the calendar, and takes down an unreviewed workout when review becomes required', async () => {
  at('2027-03-09T09:00:00Z'); const { captain, pid } = await newTeam(), b = await captain.finishBody(pid, 2), day = async () => (await captain.get(`t/${pid}/progress`)).data.days[8];
  expect(await day()).toMatchObject({ status: 'open', items: [] });
  await captain.post(`t/${pid}/partial`, { ...b, items: b.items.map((i: any, n: number) => ({ ...i, done: n === 0 })) });
  expect(await day()).toMatchObject({ status: 'started', items: [{ done: true }, { done: false }] }); expect((await today(captain, pid)).member.totals.all).toBe(0);
  process.env.CONTENT_MODE = 'approved';
  try { expect((await today(captain, pid)).challenge).toMatchObject({ state: 'withdrawn', snapshot: null }); } finally { process.env.CONTENT_MODE = 'preview'; }
  at('2027-03-10T09:00:00Z'); expect((await day()).status).toBe('paused');
});
