import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '@/lib/db';
import { MailError, setMailer, type Mail } from '@/lib/mail';
import { dueDay, tick } from '@/lib/reminders';
import { slotFor } from '@/lib/slots';
import { addDays } from '@/lib/time';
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
    const { people: [ann], pid } = await setup(); await ann.post(`t/${pid}/reminder`, { ...daily, time: '23:00' });
    setMailer(async () => { throw new MailError('down', true); }); at('2027-03-02T23:30:00Z'); await tick(db);
    record(); at('2027-03-03T00:10:00Z'); await tick(db); expect(sent).toEqual([]);
  });
  it('offers only times a half-hourly job can serve on the same day', async () => {
    const { captain, pid } = await setup(), save = (r: object) => captain.post(`t/${pid}/reminder`, { ...daily, ...r });
    for (const time of ['08:01', '23:30', '23:45', '24:00', '8:00']) expect((await save({ time })).data.error.code, time).toBe('bad_time');
    for (const zone of ['Asia/Jerusalem', 'Asia/Kathmandu', 'America/New_York']) for (const time of ['00:00', '08:30', '23:00', '23:45']) {
      const r = { days: [1, 2, 3, 4, 5, 6, 7], time, zone, effective_from: new Date(0) }, start = Date.parse('2027-03-20T00:00:00Z'), days = new Set<string>();
      for (let t = start; t < start + 20 * 86_400_000; t += 1_800_000) { const d = dueDay(r, zone, new Date(t + 14 * 60_000)); if (d) days.add(d); } // always 14 minutes late, over a clock change
      expect(days.size, `${zone} ${time}`).toBeGreaterThanOrEqual(20);
    }
    expect(slotFor('08:01')).toBe('08:30'); expect(slotFor('23:45')).toBe('23:00');
  });
  it('serves every zone and hour once a day through the clock changes', () => {
    const starts = ['2027-01-10', '2027-03-12', '2027-03-26', '2027-07-08', '2027-10-29'];
    for (const zone of ['Asia/Kathmandu', 'America/New_York', 'Pacific/Chatham', 'Asia/Jerusalem']) for (const time of ['00:00', '04:30', '18:30', '23:00']) for (const start of starts) {
      const r = { days: [1, 2, 3, 4, 5, 6, 7], time, zone, effective_from: new Date(0) }, days = new Set<string>();
      for (let t = Date.parse(`${start}T00:00:00Z`); t < Date.parse(`${start}T00:00:00Z`) + 5 * 86_400_000; t += 1_800_000) { const d = dueDay(r, 'Europe/London', new Date(t + 14 * 60_000)); if (d) days.add(d); } // always 14 minutes late
      for (const n of [1, 2, 3]) expect(days, `${zone} ${time} ${start}+${n}`).toContain(addDays(start, n));
    }
  });
  it('sends a January choice in July too, once, says when it will be early, and can always be switched off', async () => {
    at('2027-01-10T09:00:00Z'); const { invite, pid } = await newTeam(), ann = await join(invite, 'Ann');
    const save = (r: object) => ann.post(`t/${pid}/reminder`, { ...daily, time: '04:30', zone: 'Asia/Kathmandu', ...r });
    expect((await save({})).data).toMatchObject({ enabled: true, early: true }); expect((await save({ time: '12:00' })).data.early).toBe(false); await save({});
    let tries = 0; setMailer(async () => { tries++; throw new MailError('down', true); });
    at('2027-07-09T21:30:00Z'); await tick(db); expect(tries).toBe(0); // 22:30 in London
    at('2027-07-09T22:00:00Z'); await tick(db); expect(tries).toBe(1); // 23:00, before the chosen 23:45
    record(); for (const m of ['22:14', '22:30', '22:44', '22:59', '23:00', '23:30']) { at(`2027-07-09T${m}:00Z`); await tick(db); }
    expect(sent).toHaveLength(1);
    await db.query(`update reminders set time='23:45', zone='Europe/London'`); // saved before the list of times existed
    at('2027-07-11T22:14:00Z'); await tick(db); expect(sent).toHaveLength(2);
    setMailer(); await ann.signIn(); record(); // half a year on, the old session has ended
    const stored = (await ann.get(`t/${pid}/me`)).data.reminder; expect(stored).toMatchObject({ time: '23:45', early: true });
    expect((await ann.post(`t/${pid}/reminder`, { ...stored, enabled: false, purpose: 'personal' })).data.enabled).toBe(false);
    at('2027-07-12T22:14:00Z'); await tick(db); expect(sent).toHaveLength(0);
    expect((await new Person().post(`t/${pid}/reminder`, { enabled: false })).status).toBe(401); expect((await ann.post(`t/${pid}/reminder`, { enabled: false, purpose: 'captain' })).data.error.code).toBe('captain_only');
  });
  it('carry on when one reminder breaks, and report a long silence once', async () => {
    const { people: [ann, ben], pid } = await setup(); await ann.post(`t/${pid}/reminder`, daily); await ben.post(`t/${pid}/reminder`, daily);
    await tick(db); await db.query(`update reminders set zone='Nowhere/Oops' where account_id=(select id from accounts where email=$1)`, [ann.email]);
    record(); at('2027-03-03T08:00:00Z'); expect(await tick(db)).toMatchObject({ sent: 1 }); expect(sent.map((m) => m.to)).toEqual([ben.email]);
    at('2027-03-03T08:30:00Z'); await tick(db);
    expect((await db.query(`select detail from operator_alerts where kind='job_gap'`)).map((r) => r.detail)).toEqual([expect.stringContaining('23 hours')]);
  });
  it('needs the job secret', async () => {
    const p = new Person(); expect((await p.get('cron')).status).toBe(401);
    expect((await p.call('GET', 'cron', undefined, { authorization: 'Bearer development-only-CRON_SECRET' })).status).toBe(200);
  });
});

describe('sharing by hand', () => {
  it('builds today’s text and records only a confirmed share', async () => {
    const { captain, pid } = await setup(), t = (await captain.get(`t/${pid}/today`)).data, s = (await captain.get(`t/${pid}/share`)).data;
    expect(s.text.split('\n')[0]).toBe(`האתגר של יום שלישי · ${t.challenge.snapshot.title}`);
    t.challenge.snapshot.levels.forEach((l: any, i: number) => expect(s.text).toContain(`רמה ${i + 1}: ${l.map((x: any) => x.text).join(' + ')}`));
    expect(s.text).toContain(`https://team.test/t/${pid}`); expect(s.text).not.toContain('/join/');
    expect(decodeURIComponent(s.whatsapp.split('text=')[1])).toBe(s.text); expect(s.shared).toBeNull();
    expect((await captain.post(`t/${pid}/shared`, { day: '2027-03-02' })).data.shared).toEqual({ by: 'Sam', at: '9:00' });
    at('2027-03-03T09:00:00Z');
    expect((await captain.post(`t/${pid}/shared`, { day: '2027-03-02' })).data.error.code).toBe('day_closed');
    expect((await captain.get(`t/${pid}/share`)).data).toMatchObject({ dayName: 'יום רביעי', shared: null });
  });
});
