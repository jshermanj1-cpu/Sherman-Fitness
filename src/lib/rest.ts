import type { Q } from './db';
import { AppError } from './errors';
import { addDays, weekday, weekStart, type Day } from './time';

/** A person's fixed weekly rest day. Each row holds from its day until the next row, so past weeks never change. */
export interface RestRow { from_day: Day; weekday: number | null }
export interface DaySet { has(day: Day): boolean }

export async function restRows(q: Q, teamId: string, accountId?: string): Promise<Map<string, RestRow[]>> {
  const rows = await q.query<RestRow & { account_id: string }>(
    `select account_id, from_day, weekday from rest_days where team_id=$1 and ($2::uuid is null or account_id=$2) order by from_day`, [teamId, accountId ?? null]);
  const out = new Map<string, RestRow[]>();
  for (const r of rows) out.set(r.account_id, [...(out.get(r.account_id) ?? []), r]);
  return out;
}
const at = (rows: RestRow[], day: Day) => rows.findLast((r) => r.from_day <= day)?.weekday ?? null;
/** Days that neither break nor extend this person's streak: team pauses and their own weekly rest day. */
export const skipped = (paused: ReadonlySet<Day>, rows: RestRow[] = []): DaySet => ({ has: (d) => paused.has(d) || at(rows, d) === weekday(d) });
export const isRestDay = (rows: RestRow[] = [], day: Day) => at(rows, day) === weekday(day);

/** What the settings screen shows: today's rule, and a different one if it's already waiting for next week. */
export function restSetting(rows: RestRow[] = [], today: Day) {
  const now = at(rows, today), last = rows.at(-1);
  return { now, next: last && last.from_day > today && last.weekday !== now ? { weekday: last.weekday } : null };
}

/**
 * The first choice starts today. Later changes wait for Sunday, so a week never has two rest days
 * and a missed day can't be turned into one afterwards.
 */
export async function setRestDay(q: Q, teamId: string, accountId: string, value: unknown, today: Day) {
  if (value !== null && !(Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 7)) throw new AppError(400, 'bad_rest_day', 'בחרו יום מהרשימה.');
  const rows = (await restRows(q, teamId, accountId)).get(accountId) ?? [];
  if ((rows.at(-1)?.weekday ?? null) === value) return;
  const only = rows.length === 1 && rows[0].from_day === today; // just chosen, so still correctable
  const from = !rows.length || only ? today : addDays(weekStart(today), 7);
  await q.query('insert into rest_days(team_id, account_id, from_day, weekday) values ($1,$2,$3,$4) on conflict (team_id, account_id, from_day) do update set weekday=excluded.weekday', [teamId, accountId, from, value]);
}
