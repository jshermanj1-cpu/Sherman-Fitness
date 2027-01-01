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
    <main className="page with-nav"><p><Link href={`/t/${pid}/team`}>› הקבוצה</Link></p><h1>שיתוף האימון של {v.dayName}</h1>
      {(asked && asked !== v.day || initial.day !== v.day) && <Notice>התאריך התחלף מאז המייל. זו ההודעה של היום.</Notice>}
      {v.shared && <Notice kind="good">סומן כמשותף על ידי <bdi>{v.shared.by}</bdi> בשעה {v.shared.at}.</Notice>}{error && <Notice kind="error">{error}</Notice>}
      <blockquote className="wrap">{v.text}</blockquote>
      <button type="button" className={opened ? 'btn second' : 'btn'} onClick={() => (v.shared ? setAgain(true) : open())}>פתיחת WhatsApp</button><Copy text={v.text} label="העתקת ההודעה" onCopied={() => setOpened(true)} />
      <p className="muted">ב-WhatsApp בחרו את הקבוצה, בדקו את ההודעה ולחצו על שליחה.</p>
      {opened && <section className="card"><h2>שלחתם?</h2><p>אנחנו לא רואים מה קורה ב-WhatsApp, אז ספרו לנו.</p><button type="button" className="btn" onClick={async () => { setError(''); try { setV(await api(`t/${pid}/shared`, { day: v.day })); setOpened(false); } catch (e) { setError(words(e)); } }}>סימון כמשותף</button><button type="button" className="btn quiet" onClick={() => setOpened(false)}>עוד לא</button></section>}
    </main><Nav pid={pid} on="team" />
    {again && <Dialog title="לשתף שוב?" onClose={() => setAgain(false)}><p>ההודעה של היום כבר סומנה כמשותפת על ידי <bdi>{v.shared!.by}</bdi> בשעה {v.shared!.at}.</p><button type="button" className="btn" onClick={open}>לפתוח WhatsApp בכל זאת</button><button type="button" className="btn second" onClick={() => setAgain(false)}>ביטול</button></Dialog>}
  </>);
}
