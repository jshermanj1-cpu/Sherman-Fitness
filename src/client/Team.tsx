'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { TeamView } from '@/lib/views';
import { api, ApiError, words } from './api';
import { Icon } from './Icon';
import { ConfirmCode } from './Join';
import { Copy, Dialog, days, Nav, Notice, ReminderForm, ReportProblem, workouts, workoutsLeft } from './ui';

const FILTERS = [['week', 'השבוע'], ['all', 'כל האימונים'], ['streak', 'רצף נוכחי'], ['best', 'הרצף הכי ארוך']] as const;
type Filter = (typeof FILTERS)[number][0];

export function Team({ initial, todayLink }: { initial: TeamView; todayLink: string }) {
  const [v, setV] = useState(initial), [f, setF] = useState<Filter>('week');
  const pid = v.team.pid, { goal, me } = v, rows = v.boards[f], streaks = f === 'streak' || f === 'best';
  const reload = useCallback(async () => { try { setV(await api(`t/${pid}/team`)); } catch { /* keep showing the last good view */ } }, [pid]);
  useEffect(() => { const back = () => { if (document.visibilityState === 'visible') void reload(); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, [reload]);
  const reached = goal.target !== null && goal.done >= goal.target;
  return (<>
    <main className="page with-nav">
      <section className="hero">
        <h1><bdi>{v.team.name}</bdi></h1>
        {goal.target === null ? <><p className="score"><b>{goal.done}</b> {goal.done === 1 ? 'אימון' : 'אימונים'} ביחד השבוע</p><p>היעד הראשון ייקבע הלילה.</p></> : <>
          <p className="score"><b>{goal.done}</b> מתוך {goal.target} אימונים השבוע</p>
          <div className="bar" role="progressbar" aria-label="יעד הקבוצה" aria-valuemin={0} aria-valuemax={goal.target} aria-valuenow={Math.min(goal.done, goal.target)} aria-valuetext={`${goal.done} מתוך ${goal.target} אימונים`}><span style={{ width: `${Math.min(100, (goal.done / goal.target) * 100)}%` }} /></div>
          <p>{reached ? <strong className="gold">הגענו ליעד יחד!</strong> : workoutsLeft(goal.target - goal.done)}</p></>}
      </section>
      <Finished pid={pid} people={v.finished} onChange={(finished) => setV({ ...v, finished })} />
      <section>
        <h2>לוח הקבוצה</h2>
        <fieldset className="filters"><legend className="sr">מיון הלוח לפי</legend>{FILTERS.map(([id, label]) => <label key={id}><input type="radio" name="board" checked={f === id} onChange={() => setF(id)} /><span>{label}</span></label>)}</fieldset>
        {rows.length ? <table><caption className="sr">{FILTERS.find((x) => x[0] === f)![1]}</caption><thead><tr><th scope="col">מקום</th><th scope="col">כינוי</th><th scope="col" className="num">{FILTERS.find((x) => x[0] === f)![1]}</th>{!streaks && <th scope="col" className="num">רצף</th>}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.nickname} className={r.you ? 'you' : ''}><td>{r.rank}</td><th scope="row"><bdi>{r.nickname}</bdi>{r.you && ' (אני)'}</th><td className="num">{streaks ? days(r[f]) : r[f]}</td>{!streaks && <td className="num">{days(r.streak)}</td>}</tr>)}</tbody></table>
          : <p>{{ week: 'הלוח יתחיל להתמלא אחרי האימון הראשון השבוע.', all: 'הלוח יתחיל להתמלא אחרי האימון הראשון.', streak: 'אין כרגע רצף פעיל. רצף חדש מתחיל באימון הבא.', best: 'הרצף הראשון יופיע כאן אחרי אימון.' }[f]}{!me.visible && <> כדי להופיע בו, הפעילו ”להציג את הכינוי והתוצאות שלי“ במסך <Link href={`/t/${pid}/me`}>אני</Link>.</>}</p>}
        {!me.visible ? <div className="card private"><p className="muted">השורה הזו גלויה רק לך.</p><p><strong><bdi>{me.nickname}</bdi></strong></p><p>{workouts(me.week)} השבוע · {me.all} בסך הכול<br />רצף נוכחי: {days(me.streak)} · הכי ארוך: {days(me.best)}</p></div>
          : !rows.some((r) => r.you) && rows.length > 0 && <p className="muted">תופיעו כאן אחרי האימון הבא.</p>}
      </section>
      <details><summary>איך סופרים?</summary><ul><li>אימון אחד שהושלם ביום נספר כאחד, בכל רמה. גם תרגיל שהחלפתם נספר אותו דבר.</li><li>סבבים נוספים ומהירות לא מוסיפים כלום.</li><li>השבוע בספירה מתחיל ביום ראשון. הרצף ממשיך משבוע לשבוע.</li><li>הרצף הוא מספר הימים ברצף שבהם סיימתם אימון. יום מנוחה או יום בלי אימון קוטע אותו כשהיום נסגר, חוץ מיום המנוחה הקבוע שכל אחד יכול לבחור במסך ”אני“.</li><li>כל חברי הקבוצה נספרים ליעד, גם מי שהתוצאות שלהם פרטיות.</li></ul></details>
      {v.past.length > 0 && <details><summary>שבועות קודמים</summary><ul>{v.past.map((p) => <li key={p.start}>השבוע של {new Date(`${p.start}T12:00:00Z`).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' })}: {p.done} מתוך {p.target}{p.done >= p.target ? ' ★ הגעתם ליעד' : ''}</li>)}</ul></details>}
      {v.captain && <Captain v={v} c={v.captain} todayLink={todayLink} reload={reload} />}
      <ReportProblem page="הקבוצה" />
    </main><Nav pid={pid} on="team" /></>);
}

function Finished({ pid, people, onChange }: { pid: string; people: TeamView['finished']; onChange: (p: TeamView['finished']) => void }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const send = async (id: string, on: boolean) => { setBusy(id); setError(''); try { onChange(await api(`t/${pid}/cheer`, { member: id, on })); } catch (e) { setError(words(e)); } setBusy(''); };
  return <section className="card"><h2>סיימו היום</h2>{error && <Notice kind="error">{error}</Notice>}
    {people.length ? <ul className="finished">{people.map((p) => <li key={p.id}><span><b aria-hidden="true"><Icon name="check" size={16} /></b> <bdi>{p.nickname}</bdi>{p.you && ' (אני)'}</span>
      {p.you || !p.cheerable ? p.cheers > 0 && <span className="cheers"><Icon name="praise" size={20} /><span className="sr">פרגונים: </span>{p.cheers}</span>
        : <button type="button" className={`btn cheer${p.mine ? ' on' : ''}`} aria-pressed={p.mine} disabled={busy === p.id} onClick={() => send(p.id, !p.mine)}><Icon name="praise" size={20} />{p.cheers > 0 && p.cheers}<span className="sr"> פרגון ל{p.nickname}</span></button>}</li>)}</ul>
      : <p className="muted">עדיין אין כאן אף אחד היום.</p>}</section>;
}

export function InviteLink({ teamName, url }: { teamName: string; url: string }) {
  const text = `אנחנו עושים אתגר קצר אחד ביום, ואין מה להוריד. אפשר להתחיל גם בלי הרשמה. כדי שהאימון ייספר לקבוצה, לוחצים על ”להצטרף ולשמור התקדמות“ ומקלידים את הקוד שיגיע במייל. כל רמה נחשבת אימון אחד.\nמצטרפים כאן:\n${url}`;
  return <div className="stack"><p className="link-box" dir="ltr">{url}</p><a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">שיתוף הזמנה לקבוצה</a><Copy text={url} label="העתקת הקישור" /><p className="muted">כל מי שיש לו את הקישור יכול להצטרף אל <bdi>{teamName}</bdi> ב-7 הימים הקרובים.</p></div>;
}

function Captain({ v, c, todayLink, reload }: { v: TeamView; c: NonNullable<TeamView['captain']>; todayLink: string; reload: () => Promise<void> }) {
  const pid = v.team.pid, [invite, setInvite] = useState(''), [error, setError] = useState(''), [said, setSaid] = useState(''), [busy, setBusy] = useState(false), [target, setTarget] = useState(c.nextTarget ? String(c.nextTarget) : '');
  const [ask, setAsk] = useState<null | 'close' | 'replace' | { do: 'remove' | 'transfer'; id: string; name: string }>(null), [again, setAgain] = useState<null | (() => void)>(null);
  const run = async (path: string, body: object, done = ''): Promise<any> => {
    setBusy(true); setError(''); setSaid('');
    try { const r = await api(`t/${pid}/${path}`, body); await reload(); setSaid(done); return r; } catch (e) {
      if (e instanceof ApiError && e.code === 'confirm_needed') setAgain(() => async () => { setAgain(null); if (await run(path, body, done) && path === 'close') location.href = '/'; }); else setError(words(e));
      return null;
    } finally { setBusy(false); setAsk(null); }
  };
  return (<section className="captain" aria-labelledby="captain"><h2 id="captain">כלי ניהול</h2>
    {c.failed && <Notice kind="error">לא הצלחנו לשלוח את מייל התזכורת. ההודעה של היום עדיין מוכנה לשיתוף כאן למטה.</Notice>}
    {error && <Notice kind="error">{error}</Notice>}{said && <Notice kind="good">{said}</Notice>}
    <div className="card"><h3>ההודעה של היום</h3><p>בדקו אותה ושלחו לקבוצת ה-WhatsApp.</p><Link className="btn" href={`/t/${pid}/share`}>שיתוף האימון של היום</Link></div>
    {c.lastWeek && <div className="card"><h3>סיכום השבוע שעבר</h3><p>מספרים בלבד, בלי שמות. מתאים לשליחה ביום ראשון.</p><blockquote>{c.lastWeek.text}</blockquote><a className="btn second" href={`https://wa.me/?text=${encodeURIComponent(c.lastWeek.text)}`} target="_blank" rel="noopener noreferrer">שליחה ב-WhatsApp</a><Copy text={c.lastWeek.text} label="העתקת הסיכום" className="btn quiet" /></div>}
    <div className="card"><h3>הצטרפות לקבוצה</h3><p>רק לחברים חדשים. שלחו כשמישהו חדש מגיע. לא לנעוץ.</p>
      {invite ? <InviteLink teamName={v.team.name} url={invite} /> : <button type="button" className="btn second" disabled={busy} onClick={async () => { const r = await run('invite', {}); if (r) setInvite(r.url); }}>יצירת קישור הצטרפות</button>}
      {c.invites > 0 && <button type="button" className="btn quiet" onClick={() => setAsk('replace')}>כיבוי קישורי ההצטרפות הפעילים ({c.invites})</button>}</div>
    <div className="card"><h3>האימון של היום</h3><p><strong>את זה כדאי לנעוץ.</strong> הוא תמיד פותח את האימון של היום, ולא מאפשר להצטרף או לראות תוצאות.</p><p className="link-box" dir="ltr">{todayLink}</p><Copy text={todayLink} label="העתקת הקישור" /></div>
    <div className="card"><h3>תזכורות יומיות</h3><p>נשלח לך את ההודעה במייל כשמגיע הזמן. את השליחה לקבוצה עושים בעצמכם.</p><ReminderForm initial={c.reminder} purpose="captain" onSave={async (r) => { try { return await api(`t/${pid}/reminder`, r); } catch (e) { return words(e); } }} /></div>
    <div className="card"><h3>חברי הקבוצה ({c.members.length})</h3><ul className="members">{c.members.map((m) => <li key={m.id}><span><bdi>{m.nickname}</bdi>{m.role === 'captain' && ' (ניהול)'}</span>{m.role !== 'captain' && <span className="row"><button type="button" className="btn quiet" onClick={() => setAsk({ do: 'transfer', id: m.id, name: m.nickname })}>העברת ניהול<span className="sr">: {m.nickname}</span></button><button type="button" className="btn quiet" onClick={() => setAsk({ do: 'remove', id: m.id, name: m.nickname })}>הסרה<span className="sr">: {m.nickname}</span></button></span>}</li>)}</ul></div>
    <div className="card"><h3>היעד לשבוע הבא</h3><p>בדרך כלל שלושה אימונים לכל חבר קבוצה. אפשר לקבוע מספר אחר לשבוע הבא.</p>
      <form onSubmit={(e) => { e.preventDefault(); void run('target', { target: target ? Number(target) : null }, target ? `היעד לשבוע הבא: ${target}.` : 'בשבוע הבא יחול היעד הרגיל.'); }}><label className="field">מספר אימונים (ריק = היעד הרגיל)<input type="number" min={1} max={10000} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} /></label><button className="btn second" disabled={busy}>שמירת היעד</button></form></div>
    <button type="button" className="btn quiet" onClick={() => setAsk('close')}>סגירת הקבוצה</button>

    {again && <ConfirmCode onDone={again} onClose={() => setAgain(null)} />}
    {ask === 'replace' && <Dialog title="לכבות את קישורי ההצטרפות?" onClose={() => setAsk(null)}><p>קישורים ששלחתם יפסיקו לעבוד. מי שכבר בקבוצה לא יושפע.</p><button type="button" className="btn" disabled={busy} onClick={async () => { if (await run('invite-revoke', {}, 'קישורי ההצטרפות כבויים.')) setInvite(''); }}>לכבות</button></Dialog>}
    {ask === 'close' && <Dialog title={`לסגור את ${v.team.name}?`} onClose={() => setAsk(null)}><p>לאף אחד לא תהיה יותר גישה, וקישור האימון יפסיק לעבוד. אי אפשר לבטל את זה.</p><button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await run('close', {})) location.href = '/'; }}>לסגור את הקבוצה</button></Dialog>}
    {ask && typeof ask === 'object' && <Dialog title={ask.do === 'remove' ? `להסיר את ${ask.name}?` : `להעביר את הניהול אל ${ask.name}?`} onClose={() => setAsk(null)}>
      <p>{ask.do === 'remove' ? 'הגישה תיחסם מיד. אימונים שכבר הושלמו ימשיכו להיספר לקבוצה. כדי לחזור יהיה צורך בקישור הצטרפות חדש.' : 'ההזמנות, החברים והיעדים יעברו לניהול חדש. תישארו בקבוצה כחברים, ומיילי השיתוף ייפסקו.'}</p>
      <button type="button" className="btn" disabled={busy} onClick={() => run(ask.do, { member: ask.id }, ask.do === 'remove' ? `${ask.name} כבר לא בקבוצה.` : `הניהול עבר אל ${ask.name}.`)}>{ask.do === 'remove' ? 'הסרה' : 'העברת הניהול'}</button></Dialog>}
  </section>);
}
