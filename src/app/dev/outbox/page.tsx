import { notFound } from 'next/navigation';
import { outbox } from '@/lib/mail';
export const dynamic = 'force-dynamic';
/** Stands in for an inbox while developing. Doesn't exist in production. */
export default () => { if (process.env.NODE_ENV === 'production') notFound(); return <main className="page"><h1>Development inbox</h1>{outbox().map((m, i) => <section key={i} className="card"><p><strong>{m.subject}</strong><br />{m.to}</p><blockquote>{m.text}</blockquote></section>)}</main>; };
