import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '@/lib/db';
import { MailError, setMailer, type Mail } from '@/lib/mail';
import { tick } from '@/lib/reminders';
import { at, freshDb, join, newTeam, Person } from './helpers';

let db: Db, sent: Mail[];
const daily = { enabled: true, days: [1, 2, 3, 4, 5, 6, 7], time: '08:00', zone: 'Europe/London' };
const record = () => { sent = []; setMailer(async (m) => { sent.push(m); }); };
async function setup() {
  at('2027-03-02T09:00:00Z');
  const t = await newTeam(), names = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve'], people: Person[] = [];
  for (const n of names) people.push(await join(t.invite, n));
  return { ...t, people };
}
beforeEach(async () => { db = await freshDb(); });

describe('scheduled emails', () => {
  it('reach each willing person once, however often the job runs', async () => {
    const { captain, people: [ann, ben, cat, dan, eve], pid } = await setup();
    await captain.post(`t/${pid}/reminder`, { ...daily, purpose: 'captain' }); await captain.post(`t/${pid}/reminder`, daily);
    for (const p of [ann, ben, cat, dan]) expect((await p.post(`t/${pid}/reminder`, daily)).status).toBe(200);
    record(); await tick(db); expect(sent).toEqual([]); // saved after 8 am, so it starts tomorrow
    at('2027-03-03T07:59:00Z'); await tick(db); expect(sent).toEqual([]);
    await ben.finish(pid); await cat.post(`t/${pid}/rest`, { day: '2027-03-03', revision: 0, key: 'rest-key-1' }); await dan.post(`t/${pid}/leave`);
    at('2027-03-03T08:00:00Z'); await Promise.all([tick(db), tick(db)]);
    at('2027-03-03T08:05:00Z'); await tick(db);
    expect(sent.map((m) => m.to).sort()).toEqual([captain.email, ann.email].sort());
    expect(sent.find((m) => m.to === captain.email)!.text).toContain(`/t/${pid}/share?day=2027-03-03`);
    expect(sent.some((m) => m.to === eve.email)).toBe(false);
    const log = await db.query('select status, reason from delivery_log order by reason');
    expect(log.filter((l) => l.status === 'skipped').map((l) => l.reason).sort()).toEqual(['captain_prompt', 'complete', 'rest']);
  });
  it('stop after unsubscribing', async () => {
    const { people: [ann], pid } = await setup(); await ann.post(`t/${pid}/reminder`, daily);
    record(); at('2027-03-03T08:00:00Z'); await tick(db);
    const token = new URL(sent[0].unsubscribe!).searchParams.get('token');
    const visitor = new Person();
    expect((await visitor.call('POST', `unsubscribe?token=${token}x`, {})).status).toBe(400);
    expect((await visitor.call('POST', `unsubscribe?token=${token}`, {}, { 'sec-fetch-site': 'cross-site' })).status).toBe(200);
    at('2027-03-04T08:00:00Z'); await tick(db); expect(sent).toHaveLength(1);
  });
  it('retry temporary failures the same day, never unclear ones, and tell the captain', async () => {
    const { captain, people: [ann], pid } = await setup();
    await captain.post(`t/${pid}/reminder`, { ...daily, purpose: 'captain' }); await ann.post(`t/${pid}/reminder`, daily);
    let tries: string[] = [];
    setMailer(async (m) => { tries.push(m.to); throw new MailError('down', m.to === ann.email); });
    at('2027-03-03T08:00:00Z'); await tick(db); at('2027-03-03T08:05:00Z'); await tick(db); expect(tries).toHaveLength(2);
    expect((await captain.get(`t/${pid}/team`)).data.captain.failed).toBe('2027-03-03');
    record(); at('2027-03-03T08:11:00Z'); await tick(db); expect(sent.map((m) => m.to)).toEqual([ann.email]);
  });
  it('don’t carry a failure into the next day', async () => {
    const { people: [ann], pid } = await setup(); await ann.post(`t/${pid}/reminder`, { ...daily, time: '23:55' });
    setMailer(async () => { throw new MailError('down', true); }); at('2027-03-02T23:56:00Z'); await tick(db);
    record(); at('2027-03-03T00:10:00Z'); await tick(db); expect(sent).toEqual([]);
  });
  it('needs the job secret', async () => {
    const p = new Person(); expect((await p.get('cron')).status).toBe(401);
    expect((await p.call('GET', 'cron', undefined, { authorization: 'Bearer development-only-CRON_SECRET' })).status).toBe(200);
  });
});

describe('sharing by hand', () => {
  it('builds today’s text and records only a confirmed share', async () => {
    const { captain, pid } = await setup(), t = (await captain.get(`t/${pid}/today`)).data, s = (await captain.get(`t/${pid}/share`)).data;
    expect(s.text.split('\n')[0]).toBe(`Tuesday’s challenge · ${t.challenge.snapshot.title}`);
    t.challenge.snapshot.levels.forEach((l: any, i: number) => expect(s.text).toContain(`Level ${i + 1} — ${l.map((x: any) => x.text).join(' + ')}`));
    expect(s.text).toContain(`https://team.test/t/${pid}`); expect(s.text).not.toContain('/join/');
    expect(decodeURIComponent(s.whatsapp.split('text=')[1])).toBe(s.text); expect(s.shared).toBeNull();
    expect((await captain.post(`t/${pid}/shared`, { day: '2027-03-02' })).data.shared).toEqual({ by: 'Sam', at: '9:00 am' });
    at('2027-03-03T09:00:00Z');
    expect((await captain.post(`t/${pid}/shared`, { day: '2027-03-02' })).data.error.code).toBe('day_closed');
    expect((await captain.get(`t/${pid}/share`)).data).toMatchObject({ dayName: 'Wednesday', shared: null });
  });
});
