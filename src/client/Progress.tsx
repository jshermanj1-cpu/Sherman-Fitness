'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { ProgressView } from '@/lib/views';
import { api, words } from './api';
import { DAYS, Dialog, days, exercisesDone, Nav, Notice, ReportProblem } from './ui';

const WORD = { complete: '✓ בוצע', rest: 'מנוחה', weekly: 'מנוחה', started: 'באמצע', unfinished: 'התחלתי', missed: 'לא סומן', paused: 'הושהה', open: 'היום', none: '' } as const;
const LONG = { complete: 'האימון הושלם', rest: 'יום מנוחה', weekly: 'יום המנוחה הקבוע שלך. הרצף נשמר.', started: 'האימון עוד לא הושלם', unfinished: 'התחיל ולא הושלם', missed: 'לא סומן אימון', paused: 'לא היה אימון באותו יום. הרצפים הושהו.', open: 'עדיין פתוח', none: '' } as const;
const partly = (d: ProgressView['days'][number]) => d.status === 'started' || d.status === 'unfinished';
const shift = (m: string, n: number) => { const d = new Date(`${m}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

export function Progress({ initial }: { initial: ProgressView }) {
  const [v, setV] = useState(initial), [day, setDay] = useState<ProgressView['days'][number] | null>(null), [error, setError] = useState(''), t = v.totals;
  const go = async (n: number) => { setError(''); try { setV(await api(`t/${v.team.pid}/progress?month=${shift(v.month, n)}`)); } catch (e) { setError(words(e)); } };
  const lead = new Date(`${v.month}-01T12:00:00Z`).getUTCDay(), title = new Date(`${v.month}-01T12:00:00Z`).toLocaleDateString('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (<>
    <main className="page with-nav"><section className="hero"><h1>ההתקדמות שלי</h1>
      <dl className="stats four"><div><dt>השבוע</dt><dd>{t.week}</dd></div><div><dt>כל האימונים</dt><dd>{t.all}</dd></div><div><dt>רצף נוכחי</dt><dd>{days(t.streak)}</dd></div><div><dt>הרצף הכי ארוך</dt><dd>{days(t.best)}</dd></div></dl></section>
      <div className="month"><button type="button" className="btn quiet" disabled={v.month <= v.earliest} onClick={() => go(-1)}>הקודם</button><h2 aria-live="polite">{title}</h2><button type="button" className="btn quiet" disabled={v.month >= v.today.slice(0, 7)} onClick={() => go(1)}>הבא</button></div>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="cal" aria-hidden="true">{DAYS.map(([n, d]) => <span key={n} className="dow">{d}</span>)}</div>
      <ul className="cal" aria-label={title}>{v.days.map((d, i) => <li key={d.day} style={i ? undefined : { gridColumnStart: lead + 1 }}>
        {d.status === 'none' ? <span className="day none">{i + 1}</span> : <button type="button" className={`day ${d.status}`} aria-label={`${d.label}. ${LONG[d.status]}`} aria-current={d.day === v.today ? 'date' : undefined} onClick={() => setDay(d)}><b>{i + 1}</b><small>{WORD[d.status]}</small></button>}</li>)}</ul>
      <p className="muted">לחצו על תאריך לפרטים. הדף הזה פרטי לגמרי.</p><ReportProblem page="ההתקדמות שלי" />
    </main><Nav pid={v.team.pid} on="progress" />
    {day && <Dialog title={day.label} onClose={() => setDay(null)}><p><strong>{LONG[day.status]}</strong></p>{day.title && <p>{day.title}{day.level && ` · רמה ${day.level}`}</p>}
      {partly(day) && <p>{exercisesDone(day.items.filter((i) => i.done).length, day.items.length)}</p>}
      {day.items.length > 0 && <ul className="rows">{day.items.map((i) => <li key={i.text}>{i.text}{i.swap && (i.swap === 'easier' ? ' (אפשרות קלה יותר)' : ' (הוחלף)')}{partly(day) && <span className={i.done ? 'ok' : 'muted'}> {i.done ? '✓ בוצע' : 'עוד לא'}</span>}</li>)}</ul>}
      {(day.status === 'started' || day.status === 'open') && <Link className="btn" href={`/t/${v.team.pid}`}>{day.status === 'started' ? 'להמשיך באימון' : 'לאימון של היום'}</Link>}</Dialog>}
  </>);
}
