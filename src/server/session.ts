import { cookies } from 'next/headers';
import { accountFor, SESSION_COOKIE } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { AppError } from '@/lib/errors';

export async function visitor() {
  const db = await getDb();
  return { db, me: await accountFor(db, (await cookies()).get(SESSION_COOKIE)?.value) };
}
/** Runs a page's data load and turns expected problems into something the page can show. */
export async function load<T>(fn: () => Promise<T>): Promise<{ data: T; problem?: undefined } | { data?: undefined; problem: { code: string; message: string } }> {
  try { return { data: await fn() }; } catch (e) {
    if (e instanceof AppError) return { problem: { code: e.code, message: e.message } };
    throw e;
  }
}
