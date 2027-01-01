import { now } from './clock';
import type { Db, Q } from './db';
import { AppError } from './errors';
import { requireMember, type Team } from './teams';
import { localDay, type Day } from './time';

/** Cheers from people still in the group. Both the board and the person cheered count exactly these. */
const SENT = 'cheers c join memberships s on s.team_id=c.team_id and s.account_id=c.from_account and s.left_at is null';

/** Everyone on the board who finished today, by name. People who keep their results private never appear. */
export async function finishedToday(q: Q, team: Team, accountId: string, day: Day) {
  const rows = await q.query<{ id: string; account_id: string; nickname: string; cheerable: boolean; cheers: number; mine: boolean }>(
    `select m.id, m.account_id, m.nickname, m.cheerable,
       (select count(*)::int from ${SENT} where c.team_id=m.team_id and c.day=r.day and c.to_account=m.account_id) as cheers,
       exists(select 1 from cheers c where c.team_id=m.team_id and c.day=r.day and c.to_account=m.account_id and c.from_account=$3) as mine
     from daily_results r join memberships m on m.team_id=r.team_id and m.account_id=r.account_id and m.left_at is null and m.visible
     where r.team_id=$1 and r.day=$2 and r.state='complete' order by m.name_norm`, [team.id, day, accountId]);
  return rows.map(({ account_id, ...r }) => ({ ...r, cheers: r.cheerable ? r.cheers : 0, you: account_id === accountId }));
}
/** Who cheered for this person today. A sender who isn't on the board is only counted. */
export async function cheersFor(q: Q, teamId: string, accountId: string, day: Day) {
  const rows = await q.query<{ nickname: string | null }>(
    `select case when s.visible then s.nickname end as nickname from ${SENT}
     join memberships me on me.team_id=c.team_id and me.account_id=c.to_account and me.left_at is null and me.cheerable
     where c.team_id=$1 and c.to_account=$2 and c.day=$3 order by c.created_at`, [teamId, accountId, day]);
  const names = rows.flatMap((r) => r.nickname ?? []);
  return { names, more: rows.length - names.length };
}
/** One cheer per person, teammate and day. Tapping again takes it back. */
export async function cheer(db: Db, pid: string, accountId: string | undefined, input: { member?: unknown; on?: unknown }) {
  const { team } = await requireMember(db, pid, accountId), day = localDay(now(), team.zone);
  const to = (await finishedToday(db, team, accountId!, day)).find((p) => p.id === input.member);
  if (!to || to.you || !to.cheerable) throw new AppError(409, 'no_cheer', 'אי אפשר לשלוח פרגון כרגע. רעננו את הדף.');
  if (input.on === false) await db.query('delete from cheers c using memberships m where m.id=$1 and c.team_id=m.team_id and c.to_account=m.account_id and c.day=$2 and c.from_account=$3', [to.id, day, accountId]);
  else await db.query('insert into cheers(team_id, day, from_account, to_account, created_at) select team_id, $2, $3, account_id, $4 from memberships where id=$1 on conflict do nothing', [to.id, day, accountId, now()]);
  return finishedToday(db, team, accountId!, day);
}
