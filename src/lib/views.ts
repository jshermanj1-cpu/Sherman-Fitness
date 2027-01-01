import { todaysChallenge, type Snapshot } from './challenge';
import { cheersFor, finishedToday } from './cheers';
import { now } from './clock';
import type { Q } from './db';
import { AppError } from './errors';
import { currentGoal, pastGoals, weekCount } from './goals';
import { swapFor, withOthers } from './library';
import { weekMessage } from './message';
import { isRestDay, restRows, restSetting, skipped } from './rest';
import { memberTotals, pausedDays, standing, type SavedItem } from './results';
import { readReminder } from './reminders';
import { rank, totals, type Totals } from './scoring';
import { membership, requireMember, teamByLink, type Team } from './teams';
import { addDays, daysBetween, endOfDay, localDay, longDate, weekStart, type Day } from './time';

/** Public part: today's workout and the team name. Everything else needs membership. */
export async function todayView(q: Q, pid: string, accountId?: string) {
  const team = await teamByLink(q, pid);
  if (team.status === 'closed') throw new AppError(410, 'team_closed', 'הקבוצה נסגרה.');
  const at = now(), today = localDay(at, team.zone), c = await todaysChallenge(q, team);
  const member = accountId ? await membership(q, team.id, accountId) : null;
  return {
    team: { pid, name: team.name, zone: team.zone }, day: today, dayLabel: longDate(today), now: at.toISOString(), resetsAt: endOfDay(today, team.zone).toISOString(),
    challenge: { state: c.state, version: c.version, preview: c.preview, snapshot: c.state === 'active' ? c.snapshot : null },
    signedIn: !!accountId,
    member: member && { id: member.id, nickname: member.nickname, role: member.role, level: member.preferred_level, visible: member.visible, prefer: member.prefer,
      weeklyRest: isRestDay((await restRows(q, team.id, accountId)).get(accountId!), today), cheers: await cheersFor(q, team.id, accountId!, today), ...(await standing(q, team, accountId!, today)) },
  };
}
export type TodayView = Awaited<ReturnType<typeof todayView>>;

/** Ready-made summary of the week that just ended, or null for a team that didn't exist yet. */
async function lastWeek(q: Q, team: Team, today: Day) {
  const start = addDays(weekStart(today), -7);
  if (localDay(team.created_at, team.zone) >= addDays(start, 7)) return null;
  const [goal] = await q.query<{ target: number }>('select target from weekly_goals where team_id=$1 and monday=$2', [team.id, start]);
  return { start, text: weekMessage(team.name, { done: await weekCount(q, team.id, start), target: goal?.target ?? null }, team.public_id) };
}

export const FILTERS = { week: 'השבוע', all: 'כל האימונים', streak: 'רצף נוכחי', best: 'הרצף הכי ארוך' } as const;
export async function teamView(q: Q, pid: string, accountId?: string) {
  const { team, member } = await requireMember(q, pid, accountId);
  const today = localDay(now(), team.zone), paused = await pausedDays(q, team.id), rests = await restRows(q, team.id);
  const people = await q.query<{ account_id: string; nickname: string }>('select account_id, nickname from memberships where team_id=$1 and left_at is null and visible', [team.id]);
  const done = await q.query<{ account_id: string; day: Day }>(`select r.account_id, r.day from daily_results r join memberships m on m.team_id=r.team_id and m.account_id=r.account_id and m.left_at is null and m.visible where r.team_id=$1 and r.state='complete'`, [team.id]);
  const byPerson = new Map<string, Day[]>();
  for (const d of done) { const days = byPerson.get(d.account_id); if (days) days.push(d.day); else byPerson.set(d.account_id, [d.day]); }
  const rows = people.map((p) => ({ nickname: p.nickname, you: p.account_id === accountId, ...totals(byPerson.get(p.account_id) ?? [], skipped(paused, rests.get(p.account_id)), today) }));
  const boards = Object.fromEntries((Object.keys(FILTERS) as (keyof Totals)[]).map((f) => [f, rank(rows, (r) => r[f])])) as Record<keyof Totals, (typeof rows[number] & { rank: number })[]>;
  const captain = member.role !== 'captain' ? null : {
    members: await q.query<{ id: string; nickname: string; role: string }>(`select id, nickname, role from memberships where team_id=$1 and left_at is null order by role, name_norm`, [team.id]),
    invites: (await q.query<{ n: number }>('select count(*)::int as n from invitations where team_id=$1 and revoked_at is null and expires_at > $2', [team.id, now()]))[0].n,
    nextTarget: team.next_target_week && team.next_target_week > weekStart(today) ? team.next_target : null,
    reminder: await readReminder(q, team, accountId!, 'captain'),
    lastWeek: await lastWeek(q, team, today),
    failed: (await q.query<{ day: Day }>(`select day from delivery_log where team_id=$1 and account_id=$2 and purpose='captain' and status='failed' and day >= $3 order by day desc limit 1`, [team.id, accountId, addDays(today, -1)]))[0]?.day ?? null,
  };
  return {
    team: { pid, name: team.name, zone: team.zone }, goal: await currentGoal(q, team), past: await pastGoals(q, team), boards, finished: await finishedToday(q, team, accountId!, today),
    me: { nickname: member.nickname, visible: member.visible, role: member.role, ...(await memberTotals(q, team, accountId!)) }, captain,
  };
}
export type TeamView = Awaited<ReturnType<typeof teamView>>;

export type DayStatus = 'complete' | 'rest' | 'weekly' | 'started' | 'unfinished' | 'missed' | 'paused' | 'open' | 'none';
export async function progressView(q: Q, pid: string, accountId: string | undefined, month?: unknown) {
  const { team } = await requireMember(q, pid, accountId);
  const today = localDay(now(), team.zone);
  const [{ first }] = await q.query<{ first: Date }>('select min(joined_at) as first from memberships where team_id=$1 and account_id=$2', [team.id, accountId]);
  const joined = localDay(first, team.zone);
  const want = typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7);
  const m = want > today.slice(0, 7) ? today.slice(0, 7) : want < joined.slice(0, 7) ? joined.slice(0, 7) : want;
  const start = `${m}-01`, end = addDays(addDays(start, 32).slice(0, 7) + '-01', -1);
  const rows = await q.query<{ day: Day; state: string; level: number | null; items: SavedItem[]; snapshot: Snapshot | null; cstate: string | null }>(
    `select coalesce(r.day, c.day) as day, r.state, r.level, r.items, c.snapshot, c.state as cstate
     from (select * from daily_results where team_id=$1 and account_id=$2 and day between $3 and $4) r
     full join (select * from daily_challenges where team_id=$1 and day between $3 and $4) c on c.day=r.day`, [team.id, accountId, start, end]);
  const rests = (await restRows(q, team.id, accountId)).get(accountId!);
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const days = Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => {
    const day = addDays(start, i), r = byDay.get(day);
    const paused = !!r?.cstate && r.cstate !== 'active';
    const begun = (r?.state === 'partial' || r?.state === 'undone') && r.items.some((i) => i.done);
    const status: DayStatus = day > today || day < joined ? 'none' : r?.state === 'complete' ? 'complete' : paused ? 'paused' : r?.state === 'rest' ? 'rest'
      : begun && day === today ? 'started' : day === today ? 'open' : begun ? 'unfinished' : isRestDay(rests, day) ? 'weekly' : 'missed';
    const level = r?.level as 1 | 2 | 3 | null | undefined, list = level && r?.snapshot ? withOthers(r.snapshot.levels[level - 1]) : [];
    return {
      day, label: longDate(day), status, title: status === 'none' ? null : r?.snapshot?.title ?? null, level: level ?? null,
      items: status === 'complete' || status === 'unfinished' || status === 'started' ? list.map((x, n) => {
        const saved = r!.items[n], alt = saved?.alt ? swapFor(x, saved.alt) : null;
        return { text: (alt ?? x).text, swap: !alt ? null : x.alternatives.includes(alt) ? 'easier' as const : 'other' as const, done: !!saved?.done };
      }) : [],
    };
  });
  return { team: { pid, name: team.name }, month: m, today, earliest: joined.slice(0, 7), totals: await memberTotals(q, team, accountId!), days };
}
export type ProgressView = Awaited<ReturnType<typeof progressView>>;

export async function meView(q: Q, pid: string, account?: { id: string; email: string }) {
  const { team, member } = await requireMember(q, pid, account?.id);
  return { team: { pid, name: team.name, zone: team.zone }, email: account!.email, nickname: member.nickname, level: member.preferred_level, visible: member.visible, prefer: member.prefer, celebrate: member.celebrate, cheerable: member.cheerable,
    rest: restSetting((await restRows(q, team.id, account!.id)).get(account!.id), localDay(now(), team.zone)), role: member.role, reminder: await readReminder(q, team, account!.id, 'personal') };
}
export type MeView = Awaited<ReturnType<typeof meView>>;
