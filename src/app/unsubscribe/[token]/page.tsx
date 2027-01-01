import { Unsubscribe } from '@/client/Start';
export default async function Page({ params }: { params: Promise<{ token: string }> }) { return <main className="page"><h1>Email reminders</h1><Unsubscribe token={(await params).token} /></main>; }
