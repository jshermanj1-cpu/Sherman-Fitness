import { AppError } from './errors';
import type { Db, Q } from './db';
import { requireMember, type Team } from './teams';
import { now } from './clock';
import { addDays, daysBetween, endOfDay, localDay, startOfDay, weekStart, type Day } from './time';

export const PER_MEMBER = 3;
export interface Goal { start: Day; done: number; target: number | null; fixed: boolean }

const memberCount = async (q: Q, teamId: string, at: Date) => (await q.query<{ n: number }>(
  'select count(distinct account_id)::int as n from memberships where team_id=$1 and joined_at < $2 and (left_at is null or left_at >= $2)', [teamId, at]))[0].n;

/** This week's frozen target. Null on a team's first day, when it has yet to be set. */
export async function ensureGoal(q: Q, team: Team, today: Day): Promise<{ target: number; fixed: boolean } | null> {
  const start = weekStart(today), created = localDay(team.created_at, team.zone);
  const read = async () => (await q.query<{ target: number; fixed: boolean }>('select target, fixed from weekly_goals where team_id=$1 and monday=$2', [team.id, start]))[0];
  const saved = await read();
  if (saved) return saved;
  if (today <= created) return null;
  const firstWeek = weekStart(created) === start;
  const members = await memberCount(q, team.id, firstWeek ? endOfDay(created, team.zone) : startOfDay(start, team.zone));
  const fixed = team.next_target_week === start && !!team.next_target;
  // First week: the first day counts too, because workouts done on it already count toward the goal.
  const days = firstWeek ? daysBetween(created, addDays(start, 7)) : 7;
  const target = fixed ? team.next_target! : Math.max(1, Math.ceil((PER_MEMBER * members * days) / 7));
  await q.query('insert into weekly_goals(team_id, monday, target, member_count, fixed) values ($1,$2,$3,$4,$5) on conflict do nothing', [team.id, start, target, members, fixed]);
  return (await read())!;
}

export async function weekCount(q: Q, teamId: string, start: Day) {
  const [r] = await q.query<{ n: number }>(
    `select ((select count(*) from daily_results where team_id=$1 and state='complete' and day between $2 and $3)
      + (select coalesce(sum(count),0) from anonymous_credits where team_id=$1 and day between $2 and $3))::int as n`, [teamId, start, addDays(start, 6)]);
  return r.n;
}
export async function currentGoal(q: Q, team: Team): Promise<Goal> {
  const today = localDay(now(), team.zone), goal = await ensureGoal(q, team, today), start = weekStart(today);
  return { start, done: await weekCount(q, team.id, start), target: goal?.target ?? null, fixed: goal?.fixed ?? false };
}
export async function pastGoals(q: Q, team: Team) {
  const rows = await q.query<{ start: Day; target: number }>('select monday as start, target from weekly_goals where team_id=$1 and monday < $2 and extract(isodow from monday) = 7 order by monday desc limit 8', [team.id, weekStart(localDay(now(), team.zone))]);
  return Promise.all(rows.map(async (r) => ({ ...r, done: await weekCount(q, team.id, r.start) })));
}
/** Sets a fixed target for next week only, or clears it with null. */
export async function setNextTarget(db: Db, pid: string, accountId: string | undefined, value: unknown) {
  const { team } = await requireMember(db, pid, accountId, { captain: true });
  if (value !== null && !(Number.isInteger(value) && (value as number) > 0 && (value as number) <= 10000)) throw new AppError(400, 'bad_target', 'הקלידו מספר שלם גדול מאפס.');
  const week = value === null ? null : addDays(weekStart(localDay(now(), team.zone)), 7);
  await db.query('update teams set next_target=$2, next_target_week=$3 where id=$1', [team.id, value, week]);
}
