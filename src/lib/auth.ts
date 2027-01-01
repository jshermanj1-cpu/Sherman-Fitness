import { randomInt } from 'node:crypto';
import { now } from './clock';
import type { Db, Q } from './db';
import { AppError } from './errors';
import { limit } from './limits';
import { rtl, sendMail } from './mail';
import { digest, same, sign, token } from './secrets';

export const SESSION_COOKIE = 'td_session';
export const SESSION_DAYS = 180;
const CODE_MINUTES = 10, RESEND_SECONDS = 60, MAX_ATTEMPTS = 5;
export interface Account { id: string; email: string }

export function cleanEmail(v: unknown) {
  const email = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) throw new AppError(400, 'bad_email', 'בדקו את כתובת המייל. היא צריכה להיראות כך: name@example.com');
  return email;
}

export async function requestCode(db: Db, rawEmail: unknown, ip: string) {
  const email = cleanEmail(rawEmail), at = now();
  await limit(db, 'code-ip', ip, 30);
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const id = await db.tx(async (q) => {
    await q.query('select pg_advisory_xact_lock(hashtext($1))', [email]);
    const [last] = await q.query<{ created_at: Date }>('select created_at from login_codes where email=$1 order by created_at desc limit 1', [email]);
    const wait = last ? RESEND_SECONDS - Math.floor((at.getTime() - last.created_at.getTime()) / 1000) : 0;
    if (wait > 0) throw new AppError(429, 'wait', `אפשר לבקש קוד חדש בעוד ${wait} שניות.`, { wait });
    await limit(q, 'code-email', email, 8);
    await q.query('update login_codes set closed_at=$2 where email=$1 and closed_at is null', [email, at]);
    const [row] = await q.query<{ id: string }>('insert into login_codes(email, code_hash, created_at, expires_at) values ($1,$2,$3,$4) returning id',
      [email, sign('code', `${email}:${code}`), at, new Date(at.getTime() + CODE_MINUTES * 60_000)]);
    return row.id;
  });
  try {
    await sendMail({ to: email, subject: `הקוד שלך הוא ${code}`, text: `הקוד שלך: ${code}\n\nהקלידו אותו בדף שהשארתם פתוח. הוא תקף ל-${CODE_MINUTES} דקות.\n\nלא ביקשתם קוד? אפשר להתעלם מההודעה.`, html: rtl(`<p>הקוד שלך:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px" dir="ltr">${code}</p><p>הקלידו אותו בדף שהשארתם פתוח. הוא תקף ל-${CODE_MINUTES} דקות.</p><p>לא ביקשתם קוד? אפשר להתעלם מההודעה.</p>`) });
  } catch {
    await db.query('delete from login_codes where id=$1', [id]);
    throw new AppError(502, 'mail_failed', 'לא הצלחנו לשלוח את המייל. בדקו את הכתובת ונסו שוב.');
  }
  return { email, resendIn: RESEND_SECONDS };
}

export async function verifyCode(db: Db, rawEmail: unknown, rawCode: unknown, ip: string): Promise<{ account: Account; session: string }> {
  const email = cleanEmail(rawEmail), code = String(rawCode ?? '').replace(/\D/g, ''), at = now();
  await limit(db, 'verify-ip', ip, 60);
  // The attempt is counted in its own statement so that a wrong code can't be rolled back.
  const [row] = await db.query<{ id: string; code_hash: string }>(
    `update login_codes set attempts = attempts + 1
     where id = (select id from login_codes where email=$1 and closed_at is null order by created_at desc limit 1)
       and closed_at is null and expires_at > $2 and attempts < $3 returning id, code_hash`, [email, at, MAX_ATTEMPTS]);
  if (!row) throw new AppError(400, 'code_expired', 'הקוד כבר לא בתוקף. בקשו קוד חדש.');
  if (code.length !== 6 || !same(row.code_hash, sign('code', `${email}:${code}`))) throw new AppError(400, 'bad_code', 'הקוד לא תואם. בדקו את המייל האחרון ונסו שוב.');
  const session = token(32);
  const account = await db.tx(async (q) => {
    const used = await q.query('update login_codes set closed_at=$2 where id=$1 and closed_at is null returning id', [row.id, at]);
    if (!used.length) throw new AppError(400, 'code_expired', 'הקוד כבר לא בתוקף. בקשו קוד חדש.');
    const [a] = await q.query<Account>('insert into accounts(email, created_at) values ($1,$2) on conflict (email) do update set email=excluded.email returning id, email', [email, at]);
    await q.query('insert into sessions(token_hash, account_id, created_at, expires_at) values ($1,$2,$3,$4)', [digest(session), a.id, at, new Date(at.getTime() + SESSION_DAYS * 86_400_000)]);
    return a;
  });
  return { account, session };
}

export async function accountFor(q: Q, session?: string | null): Promise<Account | null> {
  if (!session) return null;
  const [a] = await q.query<Account>('select a.id, a.email from sessions s join accounts a on a.id=s.account_id where s.token_hash=$1 and s.expires_at > $2', [digest(session), now()]);
  return a ?? null;
}
export const signOut = (q: Q, session?: string | null) => (session ? q.query('delete from sessions where token_hash=$1', [digest(session)]) : Promise.resolve([]));
