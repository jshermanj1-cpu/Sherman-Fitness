import { Share } from '@/client/Share';
import { shareView } from '@/lib/reminders';
import { isDay } from '@/lib/time';
import { load, visitor } from '@/server/session';
import { Problem } from '../../../problem';
export const dynamic = 'force-dynamic';
export default async function Page({ params, searchParams }: { params: Promise<{ pid: string }>; searchParams: Promise<{ day?: string }> }) {
  const { pid } = await params, { day } = await searchParams, asked = isDay(day) ? day : null, { db, me } = await visitor(), r = await load(() => shareView(db, pid, me?.id));
  return r.problem ? <Problem {...r.problem} path={`/t/${pid}/share${asked ? `?day=${asked}` : ''}`} /> : <Share initial={r.data} asked={asked} />;
}
