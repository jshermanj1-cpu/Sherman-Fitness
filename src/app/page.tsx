import Link from 'next/link';
import { redirect } from 'next/navigation';
import { teamsFor } from '@/lib/teams';
import { visitor } from '@/server/session';
export const dynamic = 'force-dynamic';
export default async function Home() {
  const { db, me } = await visitor(), teams = me ? await teamsFor(db, me.id) : [];
  if (teams.length === 1) redirect(`/t/${teams[0].pid}`);
  return <main className="page"><h1>{teams.length ? 'הקבוצות שלי' : 'אימון קצר אחד ביום, ביחד'}</h1>
    {teams.length ? <ul className="links card">{teams.map((t) => <li key={t.pid}><Link href={`/t/${t.pid}`}><bdi>{t.name}</bdi></Link></li>)}</ul> : <><p>בוחרים אחת משלוש רמות ומתקדמים בקצב שלכם. כל הרמות נספרות אותו דבר לקבוצה, ואין מה להוריד.</p>{me && <p>התחברת, אבל עדיין לא הצטרפת לקבוצה. בקשו קישור הצטרפות, או פתחו קבוצה משלכם.</p>}</>}
    <Link className={teams.length ? 'btn second' : 'btn'} href="/create">יצירת קבוצה</Link>{!me && <Link className="btn second" href="/signin">התחברות</Link>}<Link className="btn quiet" href="/help">עזרה</Link></main>;
}
