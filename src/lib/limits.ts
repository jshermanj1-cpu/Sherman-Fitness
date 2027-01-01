import { now } from './clock';
import type { Q } from './db';
import { AppError } from './errors';
import { sign } from './secrets';

/** Counts one use in the current hour and refuses once the limit is passed. */
export async function limit(q: Q, what: string, who: string, max: number) {
  const bucket = new Date(Math.floor(now().getTime() / 3_600_000) * 3_600_000);
  const [r] = await q.query<{ count: number }>(
    `insert into rate_limits(key, bucket, count) values ($1,$2,1)
     on conflict (key, bucket) do update set count = rate_limits.count + 1 returning count`, [`${what}:${sign('limit', who)}`, bucket]);
  if (r.count > max) throw new AppError(429, 'too_many', 'Too many tries. Please wait an hour and try again.');
}
