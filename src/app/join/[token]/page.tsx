import { redirect } from 'next/navigation';
import { Today } from '@/client/Today';
import { checkInvite, membership } from '@/lib/teams';
import { todayView } from '@/lib/views';
import { load, visitor } from '@/server/session';
import { Problem } from '../../problem';
export const dynamic = 'force-dynamic';
/** Opening this page never joins anyone. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, { db, me } = await visitor(), i = await checkInvite(db, token);
  if (i.state === 'unknown') return <Problem code="bad_invite" message="קישור ההצטרפות לא עובד. בקשו קישור חדש ממי שמנהל את הקבוצה." />;
  if (me && (await membership(db, i.teamId, me.id))) redirect(`/t/${i.pid}`);
  const r = await load(() => todayView(db, i.pid, me?.id));
  if (r.problem) return <Problem {...r.problem} />;
  return <Today initial={r.data} invite={i.state === 'valid' ? token : null} message={i.state === 'valid' ? '' : 'קישור ההצטרפות כבר לא בתוקף. בקשו קישור חדש ממי שמנהל את הקבוצה. בינתיים אפשר לנסות את האימון של היום.'} />;
}
