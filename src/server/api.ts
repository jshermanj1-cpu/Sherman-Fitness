import { accountFor, confirmCode, requestCode, requireFresh, SESSION_COOKIE, SESSION_DAYS, signOut, signOutAll, verifyCode, type Account } from '@/lib/auth';
import { cheer } from '@/lib/cheers';
import { getDb, type Db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { setNextTarget } from '@/lib/goals';
import { markShared, saveReminder, shareView, tick, unsubscribe } from '@/lib/reminders';
import { finish, markRest, savePartial, undo } from '@/lib/results';
import { cronSecret, same } from '@/lib/secrets';
import { closeTeam, createInvite, createTeam, deleteAccount, joinTeam, leaveTeam, removeMember, revokeInvites, teamsFor, transferTeam, updateMe } from '@/lib/teams';
import { meView, progressView, teamView, todayView } from '@/lib/views';

interface Ctx { db: Db; me: Account | null; id?: string; pid: string; body: any; url: URL; req: Request; ip: string; session: string | null; cookie: (v: string) => void }
type Handler = (c: Ctx) => unknown;
const ok = async (p: Promise<unknown>) => { await p; return { ok: true }; };

export const routes: Record<string, Handler> = {
  'POST auth/code': (c) => requestCode(c.db, c.body.email, c.ip),
  'POST auth/verify': async (c) => {
    const { account, session } = await verifyCode(c.db, c.body.email, c.body.code, c.ip);
    c.cookie(sessionCookie(session, SESSION_DAYS * 86400));
    return { teams: await teamsFor(c.db, account.id) };
  },
  'POST auth/signout': async (c) => { await signOut(c.db, c.session); c.cookie(sessionCookie('', 0)); return { ok: true }; },
  'POST auth/signout-all': async (c) => { await signOutAll(c.db, c.id); c.cookie(sessionCookie('', 0)); return { ok: true }; },
  'POST auth/confirm-code': (c) => { if (!c.me) throw new AppError(401, 'signed_out', 'צריך להתחבר כדי להמשיך.'); return requestCode(c.db, c.me.email, c.ip); },
  'POST auth/confirm': (c) => ok(confirmCode(c.db, c.me, c.session, c.body.code, c.ip)),
  'POST account/delete': async (c) => { if (c.me) requireFresh(c.me); await deleteAccount(c.db, c.id); c.cookie(sessionCookie('', 0)); return { ok: true }; },
  'POST teams': (c) => { if (!c.id) throw new AppError(401, 'signed_out', 'קודם צריך לאשר את המייל.'); return createTeam(c.db, c.id, c.body); },
  'POST join': (c) => joinTeam(c.db, c.id, c.body.token, c.body.nickname, c.body.visible),
  'GET t/:pid/today': (c) => todayView(c.db, c.pid, c.id),
  'POST t/:pid/finish': (c) => finish(c.db, c.pid, c.id, c.body),
  'POST t/:pid/partial': (c) => savePartial(c.db, c.pid, c.id, c.body),
  'POST t/:pid/rest': (c) => markRest(c.db, c.pid, c.id, c.body),
  'POST t/:pid/undo': (c) => undo(c.db, c.pid, c.id, c.body),
  'GET t/:pid/team': (c) => teamView(c.db, c.pid, c.id),
  'POST t/:pid/cheer': (c) => cheer(c.db, c.pid, c.id, c.body),
  'GET t/:pid/progress': (c) => progressView(c.db, c.pid, c.id, c.url.searchParams.get('month')),
  'GET t/:pid/me': (c) => meView(c.db, c.pid, c.me ?? undefined),
  'POST t/:pid/me': (c) => ok(updateMe(c.db, c.pid, c.id, c.body)),
  'POST t/:pid/leave': (c) => ok(leaveTeam(c.db, c.pid, c.id)),
  'POST t/:pid/reminder': (c) => ok(saveReminder(c.db, c.pid, c.id, c.body.purpose === 'captain' ? 'captain' : 'personal', c.body)),
  'POST t/:pid/invite': (c) => createInvite(c.db, c.pid, c.id, c.body.revokeOthers === true),
  'POST t/:pid/invite-revoke': (c) => ok(revokeInvites(c.db, c.pid, c.id)),
  'POST t/:pid/remove': (c) => ok(removeMember(c.db, c.pid, c.id, c.body.member)),
  'POST t/:pid/transfer': (c) => { requireFresh(c.me); return ok(transferTeam(c.db, c.pid, c.id, c.body.member)); },
  'POST t/:pid/target': (c) => ok(setNextTarget(c.db, c.pid, c.id, c.body.target)),
  'POST t/:pid/close': (c) => { requireFresh(c.me); return ok(closeTeam(c.db, c.pid, c.id)); },
  'GET t/:pid/share': (c) => shareView(c.db, c.pid, c.id),
  'POST t/:pid/shared': (c) => markShared(c.db, c.pid, c.id, c.body.day),
  'POST unsubscribe': (c) => ok(unsubscribe(c.db, c.url.searchParams.get('token') ?? c.body.token)),
  'GET cron': (c) => runJobs(c),
  'POST cron': (c) => runJobs(c),
};
/** Called by mail apps and schedulers rather than our own pages. */
const EXTERNAL = new Set(['POST unsubscribe', 'POST cron']);

function runJobs(c: Ctx) {
  if (!same(c.req.headers.get('authorization') ?? '', `Bearer ${cronSecret()}`)) throw new AppError(401, 'bad_secret', 'אין הרשאה.');
  return tick(c.db);
}
const sessionCookie = (v: string, age: number) => `${SESSION_COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
const readCookie = (req: Request) => req.headers.get('cookie')?.split(/;\s*/).find((p) => p.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1) || null;

function sameSite(req: Request) {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = req.headers.get('origin');
  return !origin || new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host);
}

export async function handle(req: Request): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
  const send = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers });
  try {
    const url = new URL(req.url), parts = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean);
    const pid = parts[0] === 't' ? parts[1] ?? '' : '';
    const name = `${req.method} ${parts[0] === 't' ? ['t', ':pid', ...parts.slice(2)].join('/') : parts.join('/')}`;
    const handler = Object.hasOwn(routes, name) ? routes[name] : null;
    if (!handler) return send(404, { error: { code: 'not_found', message: 'לא נמצא.' } });
    let body: any = {};
    if (req.method === 'POST') {
      if (!EXTERNAL.has(name) && !sameSite(req)) throw new AppError(403, 'cross_site', 'יש להשתמש באתר ישירות.');
      const text = await req.text();
      if (text.length > 20_000) throw new AppError(413, 'too_big', 'נשלח יותר מדי מידע.');
      if (text && !EXTERNAL.has(name)) { try { body = JSON.parse(text); } catch { throw new AppError(400, 'bad_json', 'נסו שוב.'); } }
      else if (text && name === 'POST unsubscribe') { try { body = JSON.parse(text); } catch { body = {}; } }
      if (!body || typeof body !== 'object') body = {};
    }
    const db = await getDb(), session = readCookie(req), me = await accountFor(db, session);
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
    return send(200, await handler({ db, me, id: me?.id, pid, body, url, req, ip, session, cookie: (v) => headers.append('set-cookie', v) }));
  } catch (e) {
    if (e instanceof AppError) return send(e.status, { error: { code: e.code, message: e.message, ...e.extra } });
    console.error('request failed', (e as Error).message);
    return send(500, { error: { code: 'server', message: 'משהו השתבש אצלנו. נסו שוב.' } });
  }
}
