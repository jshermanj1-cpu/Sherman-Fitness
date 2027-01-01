import Link from 'next/link';
import { redirect } from 'next/navigation';
import { teamsFor } from '@/lib/teams';
import { visitor } from '@/server/session';
export const dynamic = 'force-dynamic';
export default async function Home() {
  const { db, me } = await visitor(), teams = me ? await teamsFor(db, me.id) : [];
  if (teams.length === 1) redirect(`/t/${teams[0].pid}`);
  return <main className="page"><h1>{teams.length ? 'My teams' : 'One short workout a day, together'}</h1>
    {teams.length ? <ul className="links card">{teams.map((t) => <li key={t.pid}><Link href={`/t/${t.pid}`}>{t.name}</Link></li>)}</ul> : <><p>Pick any of three levels and go at your own pace. Every level counts the same for your team. No download needed.</p>{me && <p>You’re signed in, but not in a team yet. Ask your captain for a join link, or start a team.</p>}</>}
    <Link className={teams.length ? 'btn second' : 'btn'} href="/create">Create a team</Link>{!me && <Link className="btn second" href="/signin">Sign in</Link>}<Link className="btn quiet" href="/help">Help</Link></main>;
}
