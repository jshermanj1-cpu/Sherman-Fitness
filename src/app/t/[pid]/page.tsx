import { Today } from '@/client/Today';
import { todayView } from '@/lib/views';
import { load, visitor } from '@/server/session';
import { Problem } from '../../problem';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params, { db, me } = await visitor(), r = await load(() => todayView(db, pid, me?.id));
  return r.problem ? <Problem {...r.problem} /> : <Today initial={r.data} />;
}
