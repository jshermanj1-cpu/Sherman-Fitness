import { readChallenge, todaysChallenge, type Challenge } from './challenge';
import { now } from './clock';
import type { Db, Q } from './db';
import { AppError } from './errors';
import { currentGoal } from './goals';
import { swapFor } from './library';
import { restRows, skipped } from './rest';
import { milestone, totals } from './scoring';
import { requireMember, type Membership, type Team } from './teams';
import { isDay, localDay, type Day } from './time';

export interface SavedItem { exerciseId: string; alt: string | null; done?: boolean }
export interface Result { state: 'complete' | 'rest' | 'partial' | 'undone' | 'none'; level: 1 | 2 | 3 | null; items: SavedItem[]; revision: number }

export async function readResult(q: Q, teamId: string, accountId: string, day: Day): Promise<Result> {
  const [r] = await q.query<Result>('select state, level, items, revision from daily_results where team_id=$1 and account_id=$2 and day=$3', [teamId, accountId, day]);
  return r ?? { state: 'none', level: null, items: [], revision: 0 };
}
export async function pausedDays(q: Q, teamId: string) {
  return new Set((await q.query<{ day: Day }>(`select day from daily_challenges where team_id=$1 and state <> 'active'`, [teamId])).map((r) => r.day));
}
async function personal(q: Q, team: Team, accountId: string) {
  const days = await q.query<{ day: Day }>(`select day from daily_results where team_id=$1 and account_id=$2 and state='complete'`, [team.id, accountId]);
  const done = days.map((d) => d.day), today = localDay(now(), team.zone);
  const off = skipped(await pausedDays(q, team.id), (await restRows(q, team.id, accountId)).get(accountId));
  return { totals: totals(done, off, today), milestone: milestone(done, off, today) };
}
export const memberTotals = async (q: Q, team: Team, accountId: string) => (await personal(q, team, accountId)).totals;
/** What the screen needs after any change: result, personal totals and team goal from the same moment. */
export async function standing(q: Q, team: Team, accountId: string, day: Day) {
  const [m] = await q.query<{ celebrate: boolean }>('select celebrate from memberships where team_id=$1 and account_id=$2 and left_at is null', [team.id, accountId]);
  const mine = await personal(q, team, accountId);
  return { day, result: await readResult(q, team.id, accountId, day), totals: mine.totals, milestone: m?.celebrate ? mine.milestone : null, goal: await currentGoal(q, team) };
}

const closed = () => new AppError(409, 'day_closed', 'האימון של אתמול נסגר. האימון החדש מוכן.');
const changed = (extra: object) => new AppError(409, 'changed_elsewhere', 'האימון השתנה במכשיר אחר. הנה המצב העדכני.', { ...extra });

function checkItems(challenge: Challenge, level: unknown, items: unknown, all: boolean): SavedItem[] {
  const bad = () => new AppError(400, 'bad_items', 'זה לא תואם לאימון של היום. רעננו את הדף ונסו שוב.');
  if (level !== 1 && level !== 2 && level !== 3) throw bad();
  const want = challenge.snapshot!.levels[level - 1];
  if (!Array.isArray(items) || items.length !== want.length) throw bad();
  return want.map((w, i) => {
    const got = items[i] as SavedItem;
    if (got?.exerciseId !== w.exerciseId) throw bad();
    if (got.alt != null && !swapFor(w, got.alt)) throw bad();
    if (all && got.done !== true) throw new AppError(400, 'not_finished', 'קודם סמנו את כל התרגילים.');
    return { exerciseId: w.exerciseId, alt: got.alt ?? null, done: got.done === true };
  });
}

const sameItems = (a: SavedItem[], b: SavedItem[]) => a.length === b.length && a.every((x, n) => x.exerciseId === b[n].exerciseId && (x.alt ?? null) === (b[n].alt ?? null) && !!x.done === !!b[n].done);

interface Body { day?: unknown; version?: unknown; level?: unknown; items?: unknown; key?: unknown; revision?: unknown }
interface Step { q: Q; team: Team; member: Membership; accountId: string; day: Day; today: Day; result: Result; seen: boolean }

/** Runs one change to one member's day. Changes by the same member wait for each other, whatever device they come from. */
async function change(db: Db, pid: string, accountId: string | undefined, body: Body, fn: (s: Step) => Promise<void>) {
  const at = now();
  if (!isDay(body.day)) throw new AppError(400, 'bad_day', 'רעננו את הדף ונסו שוב.');
  const day = body.day, key = typeof body.key === 'string' && body.key.length >= 8 && body.key.length <= 80 ? body.key : null;
  return db.tx(async (q) => {
    const { team, member } = await requireMember(q, pid, accountId, { lock: true });
    const today = localDay(at, team.zone);
    const seen = !!key && (await q.query('select 1 from submission_keys where account_id=$1 and key=$2', [accountId, key])).length > 0;
    await fn({ q, team, member, accountId: accountId!, day, today, seen, result: await readResult(q, team.id, accountId!, day) });
    if (key && !seen) await q.query('insert into submission_keys(key, account_id, team_id, day, created_at) values ($1,$2,$3,$4,$5)', [key, accountId, team.id, day, at]);
    return standing(q, team, accountId!, day);
  });
}
const write = (s: Step, state: string, level: unknown, items: SavedItem[], revision: number) => s.q.query(
  `insert into daily_results(team_id, account_id, day, state, level, items, completed_at, revision, updated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
   on conflict (team_id, account_id, day) do update set state=excluded.state, level=excluded.level, items=excluded.items,
     completed_at=excluded.completed_at, revision=excluded.revision, updated_at=excluded.updated_at`,
  [s.team.id, s.accountId, s.day, state, level, JSON.stringify(items), state === 'complete' ? now() : null, revision, now()]);

async function openChallenge(s: Step, version: unknown) {
  const c = await readChallenge(s.q, s.team.id, s.day) ?? await todaysChallenge(s.q, s.team);
  if (c.state !== 'active') throw new AppError(409, 'withdrawn', 'האימון של היום הושהה. הרצף של כולם נשמר.');
  if (version !== c.version) throw new AppError(409, 'wrong_version', 'רעננו את הדף כדי לראות את האימון של היום.');
  return c;
}

export const finish = (db: Db, pid: string, accountId: string | undefined, body: Body) => change(db, pid, accountId, body, async (s) => {
  if (s.result.state === 'complete') return; // accepted before, on any device: the same single credit
  if (s.day !== s.today) throw closed();
  // A request we already handled, or one prepared before an undo, must never bring a result back.
  // A rest day ends only when the person says so, never because an older Finish arrived late.
  if (s.seen || s.result.state === 'rest' || body.revision !== s.result.revision) throw changed({ result: s.result });
  const c = await openChallenge(s, body.version);
  await write(s, 'complete', body.level, checkItems(c, body.level, body.items, true), s.result.revision);
  await s.q.query('update memberships set preferred_level=$2 where id=$1', [s.member.id, body.level]);
});

export const savePartial = (db: Db, pid: string, accountId: string | undefined, body: Body) => change(db, pid, accountId, { ...body, key: null }, async (s) => {
  if (s.day !== s.today) throw closed();
  if (s.result.state === 'complete' || s.result.state === 'rest') throw changed({ result: s.result });
  const c = await openChallenge(s, body.version), items = checkItems(c, body.level, body.items, false);
  if (s.result.state === 'partial' && s.result.level === body.level && sameItems(s.result.items, items)) return; // a retry of what is already saved
  if (body.revision !== s.result.revision) throw changed({ result: s.result });
  await write(s, 'partial', body.level, items, s.result.revision + 1);
});

export const markRest = (db: Db, pid: string, accountId: string | undefined, body: Body) => change(db, pid, accountId, body, async (s) => {
  if (s.result.state === 'rest') return;
  if (s.day !== s.today) throw closed();
  if (s.seen || s.result.state === 'complete' || body.revision !== s.result.revision) throw changed({ result: s.result });
  // Checks made so far are kept, so changing one's mind later doesn't mean starting over.
  const kept = body.items === undefined ? s.result.items : checkItems(await openChallenge(s, body.version), body.level, body.items, false);
  await write(s, 'rest', body.items === undefined ? s.result.level : body.level, kept, s.result.revision + 1);
});

/** Takes back a completion or a rest day. The checklist comes back so the person can finish again. */
export const undo = (db: Db, pid: string, accountId: string | undefined, body: Body) => change(db, pid, accountId, body, async (s) => {
  if (body.revision !== s.result.revision || (s.result.state !== 'complete' && s.result.state !== 'rest')) return; // already undone
  if (s.day !== s.today) throw new AppError(409, 'day_closed', 'היום הזה נסגר, ואי אפשר לשנות אותו.');
  await write(s, 'undone', s.result.level, s.result.items, s.result.revision + 1);
});
