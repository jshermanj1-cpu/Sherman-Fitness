import { CreateTeam } from '@/client/Start';
import { visitor } from '@/server/session';
export const dynamic = 'force-dynamic';
export default async function Page() { return <main className="page"><CreateTeam signedIn={!!(await visitor()).me} /></main>; }
