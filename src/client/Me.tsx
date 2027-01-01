'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { MeView } from '@/lib/views';
import { api, ApiError, words } from './api';
import { ConfirmCode } from './Join';
import { clearPrivate } from './store';
import { DAYS, Dialog, LEVELS, Nav, Notice, ReminderForm, ReportProblem } from './ui';

export function Me({ initial, teams }: { initial: MeView; teams: { pid: string; name: string }[] }) {
  const pid = initial.team.pid, [name, setName] = useState(initial.nickname), [level, setLevel] = useState(initial.level), [visible, setVisible] = useState(initial.visible);
  const [prefer, setPrefer] = useState(initial.prefer), [rest, setRest] = useState(initial.rest), [restDay, setRestDay] = useState(initial.rest.next ? initial.rest.next.weekday : initial.rest.now), [celebrate, setCelebrate] = useState(initial.celebrate), [cheerable, setCheerable] = useState(initial.cheerable);
  const dayLabel = (n: number | null) => DAYS.find((d) => d[0] === n)?.[1];
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null), [tip, setTip] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState<null | 'leave' | 'delete'>(null), [again, setAgain] = useState<string | null>(null), [problem, setProblem] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setSaid(null); setTip('');
    try { await api(`t/${pid}/me`, { nickname: name, level, visible, prefer, restDay, celebrate, cheerable }); setRest((await api<MeView>(`t/${pid}/me`)).rest); setSaid({ ok: true, text: 'נשמר.' }); } catch (x) { setSaid({ ok: false, text: words(x) }); if (x instanceof ApiError) setTip(x.extra.suggestion ?? ''); }
    setBusy(false);
  };
  const end = async (path: string) => { setBusy(true); setProblem(''); try { await api(path, {}); clearPrivate(); location.href = '/'; } catch (x) { if (x instanceof ApiError && x.code === 'confirm_needed') { setAsk(null); setAgain(path); } else setProblem(words(x)); setBusy(false); } };
  const captain = initial.role === 'captain';
  return (<>
    <main className="page with-nav"><h1>אני</h1><p className="muted wrap">מחוברים עם <bdi>{initial.email}</bdi>. המייל לא מוצג לאף אחד אחר.</p>
      <form className="card" onSubmit={save}><h2>בקבוצה <bdi>{initial.team.name}</bdi></h2>
        <label className="field">כינוי<input dir="auto" required autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">הרמה הרגילה שלי<select value={level} onChange={(e) => setLevel(Number(e.target.value) as 1)}>{([1, 2, 3] as const).map((l) => <option key={l} value={l}>רמה {l} · {LEVELS[l]}</option>)}</select></label>
        <label className="field">העדפת תרגילים<select value={prefer ?? ''} onChange={(e) => setPrefer((e.target.value || null) as typeof prefer)}><option value="">כל התרגילים</option><option value="no_floor">בלי תרגילים על הרצפה</option><option value="seated">רק תרגילים בישיבה</option></select></label>
        <p className="muted">נחליף בשבילך תרגילים שלא מתאימים, בכל יום. זה נספר אותו דבר.</p>
        <label className="field">יום מנוחה קבוע<select value={restDay ?? ''} onChange={(e) => setRestDay(e.target.value ? Number(e.target.value) : null)}><option value="">בלי</option>{DAYS.map(([n, d]) => <option key={n} value={n}>{n === 6 ? d : `יום ${d}`}</option>)}</select></label>
        <p className="muted">{rest.next ? `השינוי יתחיל ביום ראשון הקרוב. עד אז: ${dayLabel(rest.now) ?? 'בלי יום מנוחה קבוע'}.` : 'ביום הזה הרצף נשמר גם בלי אימון. שינוי של יום שכבר נבחר מתחיל ביום ראשון הבא.'}</p>
        <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /><span>להציג את הכינוי והתוצאות שלי בלוח הקבוצה</span></label>
        <label className="check"><input type="checkbox" checked={cheerable} onChange={(e) => setCheerable(e.target.checked)} /><span>לקבל 👏 מהקבוצה כשאני מסיים או מסיימת</span></label>
        <label className="check"><input type="checkbox" checked={celebrate} onChange={(e) => setCelebrate(e.target.checked)} /><span>לחגוג איתי אימון ראשון, 10 אימונים ועוד</span></label>
        {said && <Notice kind={said.ok ? 'good' : 'error'}>{said.text}</Notice>}{tip && <button type="button" className="btn second" onClick={() => { setName(tip); setTip(''); setSaid(null); }}>לבחור ”<bdi>{tip}</bdi>“</button>}
        <button className="btn" disabled={busy}>שמירה</button></form>
      <section className="card"><h2>תזכורות במייל</h2><p>לא נשלח תזכורת אם כבר סיימתם או סימנתם יום מנוחה.</p><ReminderForm initial={initial.reminder} purpose="personal" onSave={async (r) => { try { await api(`t/${pid}/reminder`, r); return null; } catch (e) { return words(e); } }} /></section>
      {teams.length > 1 && <section><h2>הקבוצות שלי</h2><ul className="links">{teams.map((t) => <li key={t.pid}><Link href={`/t/${t.pid}`}><bdi>{t.name}</bdi></Link></li>)}</ul></section>}
      <ul className="links"><li><Link href="/help#icon">הוספת האתר למסך הבית</Link></li><li><Link href="/help">עזרה</Link></li><li><Link href="/create">יצירת קבוצה נוספת</Link></li></ul>
      {problem && !ask && <Notice kind="error">{problem}</Notice>}
      <button type="button" className="btn second" disabled={busy} onClick={() => end('auth/signout')}>התנתקות</button>
      <button type="button" className="btn quiet" disabled={busy} onClick={() => end('auth/signout-all')}>התנתקות מכל המכשירים</button>
      <button type="button" className="btn quiet" onClick={() => { setProblem(''); setAsk('leave'); }}>עזיבת הקבוצה</button><button type="button" className="btn quiet" onClick={() => { setProblem(''); setAsk('delete'); }}>מחיקת החשבון</button>
      <ReportProblem page="אני" />
    </main><Nav pid={pid} on="me" />
    {again && <ConfirmCode onDone={() => { const p = again; setAgain(null); void end(p); }} onClose={() => setAgain(null)} />}
    {ask && <Dialog title={ask === 'leave' ? `לעזוב את ${initial.team.name}?` : 'למחוק את החשבון?'} onClose={() => setAsk(null)}>
      {captain ? <p>הקבוצה בניהולך. קודם העבירו את הניהול למישהו אחר או סגרו אותה במסך <Link href={`/t/${pid}/team`}>הקבוצה</Link>.</p> : <>
        <p>{ask === 'leave' ? 'לא תהיה לך יותר גישה, השורה שלך תרד מהלוח והתזכורות ייפסקו. אימונים שהשלמת ימשיכו להיספר לקבוצה. אפשר לחזור עם קישור הצטרפות.' : 'המייל, הכינוי והיסטוריית האימונים יימחקו מכל הקבוצות. בסיכומי הקבוצה יישאר רק מספר בלי שם. אי אפשר לבטל את זה.'}</p>
        {problem && <Notice kind="error">{problem}</Notice>}<button type="button" className="btn danger" disabled={busy} onClick={() => end(ask === 'leave' ? `t/${pid}/leave` : 'account/delete')}>{ask === 'leave' ? 'עזיבת הקבוצה' : 'מחיקת החשבון שלי'}</button></>}
      <button type="button" className="btn second" onClick={() => setAsk(null)}>להישאר</button></Dialog>}
  </>);
}
