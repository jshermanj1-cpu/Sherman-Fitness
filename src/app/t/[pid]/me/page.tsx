import { Me } from '@/client/Me';
import { teamsFor } from '@/lib/teams';
import { meView } from '@/lib/views';
import { load, visitor } from '@/server/session';
import { Problem } from '../../../problem';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params, { db, me } = await visitor(), r = await load(() => meView(db, pid, me ?? undefined));
  return r.problem ? <Problem {...r.problem} path={`/t/${pid}/me`} /> : <Me initial={r.data} teams={await teamsFor(db, me!.id)} />;
}
