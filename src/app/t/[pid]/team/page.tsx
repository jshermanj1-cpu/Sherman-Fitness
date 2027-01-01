import { Team } from '@/client/Team';
import { todayUrl } from '@/lib/message';
import { teamView } from '@/lib/views';
import { load, visitor } from '@/server/session';
import { Problem } from '../../../problem';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params, { db, me } = await visitor(), r = await load(() => teamView(db, pid, me?.id));
  return r.problem ? <Problem {...r.problem} path={`/t/${pid}/team`} /> : <Team initial={r.data} todayLink={todayUrl(pid)} />;
}
