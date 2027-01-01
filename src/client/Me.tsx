'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { MeView } from '@/lib/views';
import { api, ApiError, words } from './api';
import { clearPrivate } from './store';
import { Dialog, LEVELS, Nav, Notice, ReminderForm } from './ui';

export function Me({ initial, teams }: { initial: MeView; teams: { pid: string; name: string }[] }) {
  const pid = initial.team.pid, [name, setName] = useState(initial.nickname), [level, setLevel] = useState(initial.level), [visible, setVisible] = useState(initial.visible);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null), [tip, setTip] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState<null | 'leave' | 'delete'>(null), [problem, setProblem] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setSaid(null); setTip('');
    try { await api(`t/${pid}/me`, { nickname: name, level, visible }); setSaid({ ok: true, text: 'Saved.' }); } catch (x) { setSaid({ ok: false, text: words(x) }); if (x instanceof ApiError) setTip(x.extra.suggestion ?? ''); }
    setBusy(false);
  };
  const end = async (path: string) => { setBusy(true); setProblem(''); try { await api(path, {}); clearPrivate(); location.href = '/'; } catch (x) { setProblem(words(x)); setBusy(false); } };
  const captain = initial.role === 'captain';
  return (<>
    <main className="page with-nav"><h1>Me</h1><p className="muted wrap">Signed in as {initial.email}. Only you can see this.</p>
      <form className="card" onSubmit={save}><h2>In {initial.team.name}</h2>
        <label className="field">Nickname<input required autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Usual level<select value={level} onChange={(e) => setLevel(Number(e.target.value) as 1)}>{([1, 2, 3] as const).map((l) => <option key={l} value={l}>Level {l} · {LEVELS[l]}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /><span>Show my nickname and scores on the team board</span></label>
        {said && <Notice kind={said.ok ? 'good' : 'error'}>{said.text}</Notice>}{tip && <button type="button" className="btn second" onClick={() => { setName(tip); setTip(''); setSaid(null); }}>Use “{tip}”</button>}
        <button className="btn" disabled={busy}>Save</button></form>
      <section className="card"><h2>Email reminders</h2><p>We skip days when you’ve already finished or marked a rest day.</p><ReminderForm initial={initial.reminder} purpose="personal" onSave={async (r) => { try { await api(`t/${pid}/reminder`, r); return null; } catch (e) { return words(e); } }} /></section>
      {teams.length > 1 && <section><h2>My teams</h2><ul className="links">{teams.map((t) => <li key={t.pid}><Link href={`/t/${t.pid}`}>{t.name}</Link></li>)}</ul></section>}
      <ul className="links"><li><Link href="/help">Help</Link></li><li><Link href="/create">Create another team</Link></li></ul>
      {problem && !ask && <Notice kind="error">{problem}</Notice>}
      <button type="button" className="btn second" disabled={busy} onClick={() => end('auth/signout')}>Sign out</button>
      <button type="button" className="btn quiet" onClick={() => { setProblem(''); setAsk('leave'); }}>Leave team</button><button type="button" className="btn quiet" onClick={() => { setProblem(''); setAsk('delete'); }}>Delete account</button>
    </main><Nav pid={pid} on="me" />
    {ask && <Dialog title={ask === 'leave' ? `Leave ${initial.team.name}?` : 'Delete your account?'} onClose={() => setAsk(null)}>
      {captain ? <p>You’re the captain. Hand the team to someone else or close it under <Link href={`/t/${pid}/team`}>Team</Link> first.</p> : <>
        <p>{ask === 'leave' ? 'You’ll lose access and come off the board, and your reminders will stop. Workouts you’ve done still count for the team. You can come back with a join link.' : 'This removes your email, nickname and workout history from every team. Team totals keep only an unnamed count. This can’t be undone.'}</p>
        {problem && <Notice kind="error">{problem}</Notice>}<button type="button" className="btn danger" disabled={busy} onClick={() => end(ask === 'leave' ? `t/${pid}/leave` : 'account/delete')}>{ask === 'leave' ? 'Leave team' : 'Delete my account'}</button></>}
      <button type="button" className="btn second" onClick={() => setAsk(null)}>Stay</button></Dialog>}
  </>);
}
