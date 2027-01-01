import { now } from './clock';
import { isUniqueViolation, type Db, type Q } from './db';
import { AppError } from './errors';
import { ensureGoal } from './goals';
import { cleanNickname, cleanTeamName, normalName, suggestName } from './names';
import { appUrl, digest, token } from './secrets';
import { isZone, localDay } from './time';

export interface Team { id: string; public_id: string; name: string; zone: string; status: 'active' | 'closed'; created_at: Date; next_target: number | null; next_target_week: string | null }
export interface Membership { id: string; team_id: string; account_id: string; role: 'member' | 'captain'; nickname: string; visible: boolean; preferred_level: 1 | 2 | 3; joined_at: Date }
const INVITE_DAYS = 7;

export async function teamByLink(q: Q, pid: string): Promise<Team> {
  const [t] = await q.query<Team>('select * from teams where public_id=$1', [pid]);
  if (!t) throw new AppError(404, 'no_team', 'We couldn’t find that team. Check the link with your captain.');
  return t;
}
export async function membership(q: Q, teamId: string, accountId: string, lock = false): Promise<Membership | null> {
  const [m] = await q.query<Membership>(`select * from memberships where team_id=$1 and account_id=$2 and left_at is null${lock ? ' for update' : ''}`, [teamId, accountId]);
  return m ?? null;
}
/** Every team read and write goes through here. Outsiders learn nothing beyond "not a member". */
export async function requireMember(q: Q, pid: string, accountId: string | undefined, opts: { captain?: boolean; lock?: boolean } = {}) {
  if (!accountId) throw new AppError(401, 'signed_out', 'Please sign in to continue.');
  const team = await teamByLink(q, pid);
  const member = await membership(q, team.id, accountId, opts.lock);
  if (!member) throw new AppError(403, 'not_member', 'You’re not in this team. Ask your captain for a join link.');
  if (team.status === 'closed') throw new AppError(410, 'team_closed', 'This team has closed.');
  if (opts.captain && member.role !== 'captain') throw new AppError(403, 'captain_only', 'Only the captain can do that.');
  return { team, member };
}
export const teamsFor = (q: Q, accountId: string) => q.query<{ pid: string; name: string }>(
  `select t.public_id as pid, t.name from memberships m join teams t on t.id=m.team_id where m.account_id=$1 and m.left_at is null and t.status='active' order by m.joined_at`, [accountId]);

async function addMember(q: Q, teamId: string, accountId: string, role: string, rawName: unknown, visible: unknown) {
  const nickname = cleanNickname(rawName);
  await assertFree(q, teamId, nickname);
  const [old] = await q.query<{ preferred_level: number }>('select preferred_level from memberships where team_id=$1 and account_id=$2 order by joined_at desc limit 1', [teamId, accountId]);
  await q.query('insert into memberships(team_id, account_id, role, nickname, name_norm, visible, preferred_level, joined_at) values ($1,$2,$3,$4,$5,$6,$7,$8)',
    [teamId, accountId, role, nickname, normalName(nickname), visible === true, old?.preferred_level ?? 1, now()]);
}
async function assertFree(q: Q, teamId: string, nickname: string, exceptId?: string) {
  const rows = await q.query<{ id: string; name_norm: string }>('select id, name_norm from memberships where team_id=$1 and left_at is null', [teamId]);
  const taken = new Set(rows.filter((r) => r.id !== exceptId).map((r) => r.name_norm));
  if (taken.has(normalName(nickname))) {
    const suggestion = suggestName(nickname, taken);
    throw new AppError(409, 'name_taken', `Someone in this team already uses “${nickname}”. “${suggestion}” is free.`, { suggestion });
  }
}
const nameRace = (e: unknown): never => {
  if (isUniqueViolation(e, 'membership_name')) throw new AppError(409, 'name_taken', 'Someone just took that nickname. Please try another.');
  throw e;
};

export async function createTeam(db: Db, accountId: string, input: { name?: unknown; zone?: unknown; nickname?: unknown; visible?: unknown }) {
  const name = cleanTeamName(input.name);
  cleanNickname(input.nickname);
  if (!isZone(input.zone as string)) throw new AppError(400, 'bad_zone', 'Choose a time zone from the list.');
  return db.tx(async (q) => {
    const [{ n }] = await q.query<{ n: number }>(`select count(*)::int as n from teams where owner_id=$1 and status='active'`, [accountId]);
    if (n >= 10) throw new AppError(400, 'too_many_teams', 'You already run 10 teams. Close one first.');
    const pid = token(12);
    const [t] = await q.query<{ id: string }>('insert into teams(public_id, name, zone, owner_id, created_at) values ($1,$2,$3,$4,$5) returning id', [pid, name, input.zone, accountId, now()]);
    await addMember(q, t.id, accountId, 'captain', input.nickname, input.visible);
    return { pid, invite: await insertInvite(q, t.id, accountId) };
  });
}

async function insertInvite(q: Q, teamId: string, accountId: string) {
  const secret = token(24), at = now(), expires = new Date(at.getTime() + INVITE_DAYS * 86_400_000);
  await q.query('insert into invitations(team_id, token_digest, created_by, created_at, expires_at) values ($1,$2,$3,$4,$5)', [teamId, digest(secret), accountId, at, expires]);
  return { url: `${appUrl()}/join/${secret}`, expires: expires.toISOString() };
}
export async function createInvite(db: Db, pid: string, accountId: string | undefined, revokeOthers: boolean) {
  return db.tx(async (q) => {
    const { team } = await requireMember(q, pid, accountId, { captain: true });
    if (revokeOthers) await q.query('update invitations set revoked_at=$2 where team_id=$1 and revoked_at is null', [team.id, now()]);
    return insertInvite(q, team.id, accountId!);
  });
}
export async function revokeInvites(db: Db, pid: string, accountId?: string) {
  const { team } = await requireMember(db, pid, accountId, { captain: true });
  await db.query('update invitations set revoked_at=$2 where team_id=$1 and revoked_at is null', [team.id, now()]);
}

export async function checkInvite(q: Q, secret: unknown) {
  const [i] = await q.query<{ team_id: string; created_at: Date; expires_at: Date; revoked_at: Date | null; pid: string; status: string }>(
    'select i.team_id, i.created_at, i.expires_at, i.revoked_at, t.public_id as pid, t.status from invitations i join teams t on t.id=i.team_id where i.token_digest=$1', [digest(String(secret ?? ''))]);
  if (!i || i.status !== 'active') return { state: 'unknown' as const };
  const state = i.revoked_at ? 'revoked' as const : i.expires_at <= now() ? 'expired' as const : 'valid' as const;
  return { state, pid: i.pid, teamId: i.team_id, createdAt: i.created_at };
}

export async function joinTeam(db: Db, accountId: string | undefined, secret: unknown, nickname: unknown, visible: unknown) {
  if (!accountId) throw new AppError(401, 'signed_out', 'Please confirm your email first.');
  try {
    return await db.tx(async (q) => {
      const i = await checkInvite(q, secret);
      if (i.state === 'unknown') throw new AppError(404, 'bad_invite', 'This join link doesn’t work. Ask your captain for a new one.');
      if (await membership(q, i.teamId, accountId)) return { pid: i.pid, already: true };
      if (i.state !== 'valid') throw new AppError(410, 'bad_invite', 'This join link has expired. Ask your captain for a new one.');
      const [removed] = await q.query<{ at: Date | null }>(`select max(left_at) as at from memberships where team_id=$1 and account_id=$2 and left_reason='removed'`, [i.teamId, accountId]);
      if (removed?.at && i.createdAt <= removed.at) throw new AppError(403, 'bad_invite', 'This join link won’t work for you. Ask your captain for a new one.');
      await addMember(q, i.teamId, accountId, 'member', nickname, visible);
      return { pid: i.pid, already: false };
    });
  } catch (e) {
    // The same person joining twice at once is a success, not an error.
    if (isUniqueViolation(e, 'membership_active')) { const i = await checkInvite(db, secret); return { pid: (i as { pid: string }).pid, already: true }; }
    return nameRace(e);
  }
}

export async function updateMe(db: Db, pid: string, accountId: string | undefined, input: { nickname?: unknown; level?: unknown; visible?: unknown }) {
  try {
    await db.tx(async (q) => {
      const { team, member } = await requireMember(q, pid, accountId, { lock: true });
      if (input.nickname !== undefined) {
        const nickname = cleanNickname(input.nickname);
        await assertFree(q, team.id, nickname, member.id);
        await q.query('update memberships set nickname=$2, name_norm=$3 where id=$1', [member.id, nickname, normalName(nickname)]);
      }
      if (input.level !== undefined) {
        if (![1, 2, 3].includes(input.level as number)) throw new AppError(400, 'bad_level', 'Choose Level 1, 2 or 3.');
        await q.query('update memberships set preferred_level=$2 where id=$1', [member.id, input.level]);
      }
      if (input.visible !== undefined) await q.query('update memberships set visible=$2 where id=$1', [member.id, input.visible === true]);
    });
  } catch (e) { nameRace(e); }
}

async function endMembership(q: Q, team: Team, m: { id: string; account_id: string }, reason: 'left' | 'removed') {
  await ensureGoal(q, team, localDay(now(), team.zone)); // this week's target must not change because someone left
  await q.query('update memberships set left_at=$2, left_reason=$3, visible=false where id=$1', [m.id, now(), reason]);
  await q.query('delete from reminders where team_id=$1 and account_id=$2', [team.id, m.account_id]);
}
const handOver = () => new AppError(409, 'captain_must_transfer', 'You’re the captain. Hand the team to someone else or close it first.');

export async function leaveTeam(db: Db, pid: string, accountId?: string) {
  await db.tx(async (q) => {
    const { team, member } = await requireMember(q, pid, accountId, { lock: true });
    if (member.role === 'captain') throw handOver();
    await endMembership(q, team, member, 'left');
  });
}
async function otherMember(q: Q, team: Team, id: unknown) {
  const [m] = await q.query<Membership>(`select * from memberships where team_id=$1 and id::text=$2 and left_at is null and role='member' for update`, [team.id, String(id)]);
  if (!m) throw new AppError(404, 'no_member', 'That person is no longer in the team.');
  return m;
}
export async function removeMember(db: Db, pid: string, accountId: string | undefined, id: unknown) {
  await db.tx(async (q) => {
    const { team } = await requireMember(q, pid, accountId, { captain: true });
    await endMembership(q, team, await otherMember(q, team, id), 'removed');
  });
}
export async function transferTeam(db: Db, pid: string, accountId: string | undefined, id: unknown) {
  await db.tx(async (q) => {
    const { team, member } = await requireMember(q, pid, accountId, { captain: true, lock: true });
    const next = await otherMember(q, team, id);
    await q.query(`update memberships set role='member' where id=$1`, [member.id]);
    await q.query(`update memberships set role='captain' where id=$1`, [next.id]);
    await q.query('update teams set owner_id=$2 where id=$1', [team.id, next.account_id]);
    await q.query(`delete from reminders where team_id=$1 and account_id=$2 and purpose='captain'`, [team.id, accountId]);
  });
}
export async function closeTeam(db: Db, pid: string, accountId?: string) {
  await db.tx(async (q) => {
    const { team } = await requireMember(q, pid, accountId, { captain: true });
    await q.query(`update teams set status='closed' where id=$1`, [team.id]);
    await q.query('update invitations set revoked_at=$2 where team_id=$1 and revoked_at is null', [team.id, now()]);
    await q.query('delete from reminders where team_id=$1', [team.id]);
  });
}
export async function deleteAccount(db: Db, accountId?: string) {
  if (!accountId) throw new AppError(401, 'signed_out', 'Please sign in to continue.');
  await db.tx(async (q) => {
    const mine = await q.query<Team & { mid: string; role: string }>(
      'select t.*, m.id as mid, m.role from memberships m join teams t on t.id=m.team_id where m.account_id=$1 and m.left_at is null for update of m', [accountId]);
    if (mine.some((t) => t.status === 'active' && t.role === 'captain')) throw handOver();
    for (const t of mine) if (t.status === 'active') await ensureGoal(q, t, localDay(now(), t.zone));
    // Keep only a count per day. Everything that says who, which level or which exercises goes.
    await q.query(`insert into anonymous_credits(team_id, day, count) select team_id, day, 1 from daily_results where account_id=$1 and state='complete'
      on conflict (team_id, day) do update set count = anonymous_credits.count + 1`, [accountId]);
    const [a] = await q.query<{ email: string }>('delete from accounts where id=$1 returning email', [accountId]);
    if (a) await q.query('delete from login_codes where email=$1', [a.email]);
  });
}
