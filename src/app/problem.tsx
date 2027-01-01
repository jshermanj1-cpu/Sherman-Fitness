import Link from 'next/link';
import { redirect } from 'next/navigation';
/** A calm page for expected problems. Signed-out members go to sign-in and come straight back. */
export function Problem({ code, message, path }: { code: string; message: string; path?: string }) {
  if (code === 'signed_out' && path) redirect(`/signin?next=${encodeURIComponent(path)}`);
  const workout = path?.match(/^\/t\/[^/]+/)?.[0];
  return <main className="page"><h1>{code === 'team_closed' ? 'הקבוצה נסגרה' : 'משהו לא הסתדר'}</h1>{code !== 'team_closed' && <p>{message}</p>}{code === 'not_member' && workout && <Link className="btn" href={workout}>לאימון של היום</Link>}<Link className="btn second" href="/">לדף הפתיחה</Link></main>;
}
