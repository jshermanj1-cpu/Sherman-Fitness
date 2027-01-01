import { alertOperator, previewMode, todaysChallenge } from './challenge';
import { now } from './clock';
import type { Db, Q } from './db';
import { AppError } from './errors';
import { ensureGoal } from './goals';
import { buttonMail, MailError, sendMail } from './mail';
import { groupMessage, todayUrl } from './message';
import { isRestDay, restRows } from './rest';
import { readResult } from './results';
import { appUrl, same, sign } from './secrets';
import { requireMember, type Team } from './teams';
import { LAST_SLOT, SLOTS } from './slots';
import { addDays, clockTime, dayName, endOfDay, isZone, localDay, scheduledInstant, weekday, type Day } from './time';

export type Purpose = 'captain' | 'personal';
/** `early` means that on some days of the coming year the email goes out before the chosen time. See `sendAt`. */
export interface Reminder { enabled: boolean; days: number[]; time: string; zone: string; early?: boolean }
const MAX_ATTEMPTS = 5, RETRY_MINUTES = 10, GAP_HOURS = 3;

export async function readReminder(q: Q, team: Team, accountId: string, purpose: Purpose): Promise<Reminder> {
  const [r] = await q.query<Reminder>('select enabled, days, time, zone from reminders where team_id=$1 and account_id=$2 and purpose=$3', [team.id, accountId, purpose]);
  if (r) return { ...r, early: sometimesEarly(r, team.zone) };
  return { enabled: false, days: [1, 2, 3, 4, 5, 6, 7], time: '08:00', zone: team.zone };
}
export async function saveReminder(db: Db, pid: string, accountId: string | undefined, purpose: Purpose, input: Partial<Record<keyof Reminder, unknown>>) {
  const { team } = await requireMember(db, pid, accountId, { captain: purpose === 'captain' });
  // Switching off always works, whatever time was stored.
  if (input.enabled !== true) { await db.query('update reminders set enabled=false where team_id=$1 and account_id=$2 and purpose=$3', [team.id, accountId, purpose]); return readReminder(db, team, accountId!, purpose); }
  const days = [...new Set(Array.isArray(input.days) ? input.days : [])].sort();
  const zone = purpose === 'captain' ? team.zone : input.zone;
  if (!days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) || !days.length) throw new AppError(400, 'bad_days', 'בחרו לפחות יום אחד.');
  if (typeof input.time !== 'string' || !SLOTS.includes(input.time)) throw new AppError(400, 'bad_time', 'בחרו שעה מהרשימה.');
  if (!isZone(zone as string)) throw new AppError(400, 'bad_zone', 'בחרו אזור זמן מהרשימה.');
  await db.query(
    `insert into reminders(team_id, account_id, purpose, enabled, days, time, zone, effective_from) values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (team_id, account_id, purpose) do update set enabled=excluded.enabled, days=excluded.days, time=excluded.time, zone=excluded.zone,
       effective_from=excluded.effective_from, unsubscribed_at=null`, [team.id, accountId, purpose, true, JSON.stringify(days), input.time, zone, now()]);
  return readReminder(db, team, accountId!, purpose);
}

const unsubscribeToken = (id: string) => `${id}.${sign('unsubscribe', id)}`;
export async function unsubscribe(q: Q, raw: unknown) {
  const [id, mac] = String(raw ?? '').split('.');
  if (!id || !mac || !same(mac, sign('unsubscribe', id))) throw new AppError(400, 'bad_link', 'הקישור לא עובד. אפשר לכבות תזכורות במסך ”אני“.');
  await q.query('update reminders set enabled=false, unsubscribed_at=$2 where id::text=$1', [id, now()]);
}

interface Due extends Reminder { id: string; account_id: string; purpose: Purpose; email: string; role: string; effective_from: Date; team: Team }

/**
 * When the email for this day goes out: at the chosen time, but never in the last hour of the team's day, where a
 * half-hourly job could miss it. Clock changes move this by themselves, so a time that is fine in January still works in July.
 */
export function sendAt(day: Day, time: string, zone: string, teamZone: string): Date {
  const when = scheduledInstant(day, time, zone), latest = endOfDay(localDay(when, teamZone), teamZone).getTime() - 60 * 60_000;
  return when.getTime() > latest ? new Date(latest) : when;
}
function sometimesEarly({ time, zone }: Pick<Reminder, 'time' | 'zone'>, teamZone: string) {
  if (zone === teamZone) return time > LAST_SLOT;
  const today = localDay(now(), zone);
  for (let n = 0; n < 366; n += 3) { const day = addDays(today, n); if (sendAt(day, time, zone, teamZone) < scheduledInstant(day, time, zone)) return true; }
  return false;
}

/** The team day a reminder should go out for right now, or null if it isn't time. */
export function dueDay(r: Pick<Due, 'days' | 'time' | 'zone' | 'effective_from'>, teamZone: string, at: Date): Day | null {
  const today = localDay(at, r.zone), open = localDay(at, teamZone);
  // The person's date can already be, or not yet be, the one the reminder belongs to while the team's day is still open.
  for (const n of [-1, 0, 1]) {
    const day = addDays(today, n);
    if (!r.days.includes(weekday(day))) continue;
    const when = sendAt(day, r.time, r.zone, teamZone);
    if (at >= when && when >= r.effective_from && localDay(when, teamZone) === open) return open;
  }
  return null;
}

async function current(q: Q, id: string): Promise<Due | null> {
  const [r] = await q.query<any>(
    `select r.*, a.email, m.role, row_to_json(t) as team from reminders r join accounts a on a.id=r.account_id join teams t on t.id=r.team_id
     join memberships m on m.team_id=r.team_id and m.account_id=r.account_id and m.left_at is null where r.id=$1 and r.enabled and t.status='active'`, [id]);
  return r ? { ...r, team: { ...r.team, created_at: new Date(r.team.created_at) } } : null;
}

async function skipReason(q: Q, r: Due, day: Day, challengeState: string): Promise<string | null> {
  if (challengeState !== 'active') return 'rest_day';
  if (r.purpose === 'captain') return r.role === 'captain' ? null : 'not_captain';
  const { state } = await readResult(q, r.team.id, r.account_id, day);
  if (state === 'complete' || state === 'rest') return state;
  if (isRestDay((await restRows(q, r.team.id, r.account_id)).get(r.account_id), day)) return 'weekly_rest';
  const own = r.role === 'captain' ? await readReminder(q, r.team, r.account_id, 'captain') : null;
  return own?.enabled && own.days.includes(weekday(day)) ? 'captain_prompt' : null;
}

/** Sends one reminder at most once per person, purpose and team day, however often or concurrently it runs. */
async function deliver(db: Db, id: string, seen: Date) {
  const r = await current(db, id);
  const day = r && dueDay(r, r.team.zone, seen);
  if (!r || !day) return null;
  const id4 = [r.team.id, r.account_id, r.purpose, day];
  const claimed = await db.query<{ attempts: number }>(
    `insert into delivery_log(team_id, account_id, purpose, day, status, attempts, updated_at) values ($1,$2,$3,$4,'pending',1,$5)
     on conflict (team_id, account_id, purpose, day) do update set status='pending', attempts=delivery_log.attempts+1, updated_at=excluded.updated_at
       where delivery_log.status='failed' and delivery_log.retry_at <= $5 returning attempts`, [...id4, now()]);
  if (!claimed.length) return null;
  const log = (status: string, reason: string | null, retryAt: Date | null = null) =>
    db.query('update delivery_log set status=$5, reason=$6, retry_at=$7, updated_at=$8 where team_id=$1 and account_id=$2 and purpose=$3 and day=$4', [...id4, status, reason, retryAt, now()]);
  try {
    const c = await todaysChallenge(db, r.team);
    // Preferences may have changed since this run began, so read them again at the last moment.
    const fresh = await current(db, id);
    const skip = !fresh ? 'switched_off' : await skipReason(db, fresh, day, c.state);
    if (skip) { await log('skipped', skip); return 'skipped'; }
    const token = unsubscribeToken(id), link = `${appUrl()}/unsubscribe/${token}`, off: [string, string] = ['להפסקת המיילים האלה', link];
    const captain = r.purpose === 'captain';
    const body = captain
      ? buttonMail([`ההודעה של היום עבור ${r.team.name} מוכנה.`, ...groupMessage(c, r.team.public_id).split('\n').slice(0, 4)], 'שיתוף האימון של היום', `${todayUrl(r.team.public_id)}/share?day=${day}`, off)
      : buttonMail([`האימון של ${dayName(day)} מוכן: ${c.snapshot!.title}.`, 'בחרו רמה והתקדמו בקצב שלכם.'], 'לאימון של היום', todayUrl(r.team.public_id), off);
    await sendMail({ to: r.email, subject: captain ? `לשתף את האימון של היום עם ${r.team.name}` : `האימון של היום: ${c.snapshot!.title}`, ...body, unsubscribe: `${appUrl()}/api/unsubscribe?token=${token}` });
    await log('sent', null);
    return 'sent';
  } catch (e) {
    const retry = e instanceof MailError && e.retry && claimed[0].attempts < MAX_ATTEMPTS;
    await log('failed', e instanceof MailError ? e.message : 'internal error', retry ? new Date(now().getTime() + RETRY_MINUTES * 60_000) : null);
    if (!(e instanceof MailError)) console.error('reminder failed', (e as Error).message);
    return 'failed';
  }
}

/** The scheduled job. Safe to run every few minutes, late, twice, or in parallel. */
export async function tick(db: Db) {
  const at = now(), out = { teams: 0, sent: 0, failed: 0, skipped: 0 };
  await noticeGap(db, at);
  for (const team of await db.query<Team>(`select * from teams where status='active'`)) {
    try { await todaysChallenge(db, team); await ensureGoal(db, team, localDay(at, team.zone)); out.teams++; } catch (e) { console.error('daily job failed for a team', (e as Error).message); }
  }
  // A run that died while sending may have delivered, so it is reported and never repeated.
  await db.query(`update delivery_log set status='failed', reason='unknown outcome', retry_at=null, updated_at=$1 where status='pending' and updated_at < $2`, [at, new Date(at.getTime() - 15 * 60_000)]);
  for (const { id } of await db.query<{ id: string }>('select id from reminders where enabled')) {
    try { const r = await deliver(db, id, at); if (r) out[r as 'sent']++; } catch (e) { out.failed++; console.error('a reminder could not be processed', (e as Error).message); }
  }
  const ago = (days: number) => new Date(at.getTime() - days * 86_400_000);
  await db.query('delete from login_codes where created_at < $1', [ago(1)]);
  await db.query('delete from sessions where expires_at < $1', [at]);
  await db.query('delete from rate_limits where bucket < $1', [ago(1)]);
  await db.query('delete from submission_keys where created_at < $1', [ago(7)]);
  if (process.env.NODE_ENV === 'production' && previewMode()) await alertOperator(db, 'preview_content', 'Unreviewed workouts are being served in production.', localDay(at, 'UTC'));
  await db.query(`insert into job_runs(name, finished_at) values ('tick', $1) on conflict (name) do update set finished_at=greatest(job_runs.finished_at, excluded.finished_at)`, [now()]);
  await emailAlerts(db);
  return out;
}

/** The job can't report its own absence, so the next run reports how long it was away. */
async function noticeGap(db: Db, at: Date) {
  const [last] = await db.query<{ finished_at: Date }>(`select finished_at from job_runs where name='tick'`);
  const hours = last ? (at.getTime() - last.finished_at.getTime()) / 3_600_000 : 0;
  if (hours >= GAP_HOURS) await alertOperator(db, 'job_gap', `The scheduled job did not run for ${Math.floor(hours)} hours before ${at.toISOString()}.`, last.finished_at.toISOString());
}

async function emailAlerts(db: Db) {
  const to = process.env.OPERATOR_EMAIL;
  if (!to) return;
  const rows = await db.query<{ id: string; kind: string; detail: string }>(`update operator_alerts set emailed_at=$1 where id in (select id from operator_alerts where emailed_at is null order by created_at limit 50) returning id, kind, detail`, [now()]);
  if (!rows.length) return;
  try { await sendMail({ to, subject: `Team Daily: ${rows.length} alert${rows.length > 1 ? 's' : ''}`, text: rows.map((r) => `${r.kind}: ${r.detail}`).join('\n') }); } catch {
    for (const r of rows) await db.query('update operator_alerts set emailed_at=null where id=$1', [r.id]);
  }
}

// Sharing to WhatsApp by hand
export async function shareView(db: Db, pid: string, accountId?: string) {
  const { team } = await requireMember(db, pid, accountId, { captain: true });
  const c = await todaysChallenge(db, team), text = groupMessage(c, pid);
  const [s] = await db.query<{ marked_at: Date; nickname: string | null }>(
    `select s.marked_at, m.nickname from whatsapp_shares s left join memberships m on m.team_id=s.team_id and m.account_id=s.marked_by and m.left_at is null where s.team_id=$1 and s.day=$2`, [team.id, c.day]);
  return { team: { pid, name: team.name }, day: c.day, dayName: dayName(c.day), text, whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`, shared: s ? { by: s.nickname ?? 'מי שניהל את הקבוצה קודם', at: clockTime(s.marked_at, team.zone) } : null };
}
export type ShareView = Awaited<ReturnType<typeof shareView>>;
export async function markShared(db: Db, pid: string, accountId: string | undefined, day: unknown) {
  const { team } = await requireMember(db, pid, accountId, { captain: true });
  if (day !== localDay(now(), team.zone)) throw new AppError(409, 'day_closed', 'התאריך התחלף. זו ההודעה של היום.');
  await db.query(`insert into whatsapp_shares(team_id, day, marked_by, marked_at) values ($1,$2,$3,$4)
    on conflict (team_id, day) do update set marked_by=excluded.marked_by, marked_at=excluded.marked_at, times=whatsapp_shares.times+1`, [team.id, day, accountId, now()]);
  return shareView(db, pid, accountId);
}
