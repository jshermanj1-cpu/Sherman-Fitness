'use client';
import { useState } from 'react';
import type { ProgressView } from '@/lib/views';
import { api, words } from './api';
import { DAYS, Dialog, Nav, Notice, plural } from './ui';

const WORD = { complete: '✓ Done', rest: 'Rest', unfinished: 'Started', missed: 'Missed', paused: 'Paused', open: 'Today', none: '' } as const;
const LONG = { complete: 'Workout done', rest: 'Rest day', unfinished: 'Started, not finished', missed: 'No workout logged', paused: 'No workout that day. Streaks were paused.', open: 'Still open', none: '' } as const;
const shift = (m: string, n: number) => { const d = new Date(`${m}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

export function Progress({ initial }: { initial: ProgressView }) {
  const [v, setV] = useState(initial), [day, setDay] = useState<ProgressView['days'][number] | null>(null), [error, setError] = useState(''), t = v.totals;
  const go = async (n: number) => { setError(''); try { setV(await api(`t/${v.team.pid}/progress?month=${shift(v.month, n)}`)); } catch (e) { setError(words(e)); } };
  const lead = (new Date(`${v.month}-01T12:00:00Z`).getUTCDay() + 6) % 7, title = new Date(`${v.month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (<>
    <main className="page with-nav"><h1>My progress</h1>
      <dl className="stats"><div><dt>This week</dt><dd>{t.week}</dd></div><div><dt>All workouts</dt><dd>{t.all}</dd></div><div><dt>Current streak</dt><dd>{plural(t.streak, 'day')}</dd></div><div><dt>Best streak</dt><dd>{plural(t.best, 'day')}</dd></div></dl>
      <div className="month"><button type="button" className="btn quiet" disabled={v.month <= v.earliest} onClick={() => go(-1)}>Earlier</button><h2 aria-live="polite">{title}</h2><button type="button" className="btn quiet" disabled={v.month >= v.today.slice(0, 7)} onClick={() => go(1)}>Later</button></div>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="cal" aria-hidden="true">{DAYS.map((d) => <span key={d} className="dow">{d}</span>)}</div>
      <ul className="cal" aria-label={title}>{v.days.map((d, i) => <li key={d.day} style={i ? undefined : { gridColumnStart: lead + 1 }}>
        {d.status === 'none' ? <span className="day none">{i + 1}</span> : <button type="button" className={`day ${d.status}`} aria-label={`${d.label}. ${LONG[d.status]}`} aria-current={d.day === v.today ? 'date' : undefined} onClick={() => setDay(d)}><b>{i + 1}</b><small>{WORD[d.status]}</small></button>}</li>)}</ul>
      <p className="muted">Tap a date for details. Only you can see this page.</p>
    </main><Nav pid={v.team.pid} on="progress" />
    {day && <Dialog title={day.label} onClose={() => setDay(null)}><p><strong>{LONG[day.status]}</strong></p>{day.title && <p>{day.title}{day.level && ` · Level ${day.level}`}</p>}
      {day.items.length > 0 && <ul>{day.items.map((i) => <li key={i.text}>{i.text}{i.easier && ' (easier option)'}{day.status === 'unfinished' && (i.done ? ' ✓' : ' – not done')}</li>)}</ul>}</Dialog>}
  </>);
}
