import Link from 'next/link';
import { redirect } from 'next/navigation';
/** A calm page for expected problems. Signed-out members go to sign-in and come straight back. */
export function Problem({ code, message, path }: { code: string; message: string; path?: string }) {
  if (code === 'signed_out' && path) redirect(`/signin?next=${encodeURIComponent(path)}`);
  const workout = path?.match(/^\/t\/[^/]+/)?.[0];
  return <main className="page"><h1>{code === 'team_closed' ? 'This team has closed' : 'That didn’t work'}</h1>{code !== 'team_closed' && <p>{message}</p>}{code === 'not_member' && workout && <Link className="btn" href={workout}>See today’s workout</Link>}<Link className="btn second" href="/">Go to the start page</Link></main>;
}
