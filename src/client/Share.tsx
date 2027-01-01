'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ShareView } from '@/lib/reminders';
import { api, words } from './api';
import { Copy, Dialog, Nav, Notice } from './ui';

export function Share({ initial, asked }: { initial: ShareView; asked: string | null }) {
  const [v, setV] = useState(initial), [opened, setOpened] = useState(false), [error, setError] = useState(''), [again, setAgain] = useState(false), pid = v.team.pid;
  useEffect(() => {
    const back = async () => { if (document.visibilityState === 'visible') try { const n = await api<ShareView>(`t/${pid}/share`); setV((old) => { if (old.day !== n.day) setOpened(false); return n; }); } catch { /* keep the last preview */ } };
    document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back);
  }, [pid]);
  const open = () => { window.open(v.whatsapp, '_blank', 'noopener,noreferrer'); setOpened(true); setAgain(false); };
  return (<>
    <main className="page with-nav"><p><Link href={`/t/${pid}/team`}>‹ Team</Link></p><h1>Share {v.dayName}’s workout</h1>
      {(asked && asked !== v.day || initial.day !== v.day) && <Notice>The date has changed since that email. This is today’s message.</Notice>}
      {v.shared && <Notice kind="good">Marked as shared by {v.shared.by} at {v.shared.at}.</Notice>}{error && <Notice kind="error">{error}</Notice>}
      <blockquote className="wrap">{v.text}</blockquote>
      <button type="button" className={opened ? 'btn second' : 'btn'} onClick={() => (v.shared ? setAgain(true) : open())}>Open WhatsApp</button><Copy text={v.text} label="Copy message" onCopied={() => setOpened(true)} />
      <p className="muted">In WhatsApp, choose your group, check the message and tap Send.</p>
      {opened && <section className="card"><h2>Did you send it?</h2><p>We can’t see WhatsApp, so let us know.</p><button type="button" className="btn" onClick={async () => { setError(''); try { setV(await api(`t/${pid}/shared`, { day: v.day })); setOpened(false); } catch (e) { setError(words(e)); } }}>Mark as shared</button><button type="button" className="btn quiet" onClick={() => setOpened(false)}>Not yet</button></section>}
    </main><Nav pid={pid} on="team" />
    {again && <Dialog title="Share it again?" onClose={() => setAgain(false)}><p>Today’s message was already marked as shared by {v.shared!.by} at {v.shared!.at}.</p><button type="button" className="btn" onClick={open}>Open WhatsApp anyway</button><button type="button" className="btn second" onClick={() => setAgain(false)}>Cancel</button></Dialog>}
  </>);
}
