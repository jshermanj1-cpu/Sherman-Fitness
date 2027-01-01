'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { TeamView } from '@/lib/views';
import { api, words } from './api';
import { Copy, Dialog, Nav, Notice, plural, ReminderForm } from './ui';

const FILTERS = [['week', 'This week'], ['all', 'All workouts'], ['streak', 'Current streak'], ['best', 'Best streak']] as const;
type Filter = (typeof FILTERS)[number][0];
const days = (n: number) => plural(n, 'day');

export function Team({ initial, todayLink }: { initial: TeamView; todayLink: string }) {
  const [v, setV] = useState(initial), [f, setF] = useState<Filter>('week');
  const pid = v.team.pid, { goal, me } = v, rows = v.boards[f], streaks = f === 'streak' || f === 'best';
  const reload = useCallback(async () => { try { setV(await api(`t/${pid}/team`)); } catch { /* keep showing the last good view */ } }, [pid]);
  useEffect(() => { const back = () => { if (document.visibilityState === 'visible') void reload(); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, [reload]);
  const reached = goal.target !== null && goal.done >= goal.target;
  return (<>
    <main className="page with-nav">
      <h1>{v.team.name}</h1>
      <section className={`card${reached ? ' milestone' : ''}`}>
        <h2>This week together</h2>
        {goal.target === null ? <><p className="big">{plural(goal.done, 'workout')} so far</p><p>Your first goal will be set tonight.</p></> : <>
          <p className="big">{goal.done} of {goal.target} workouts</p>
          <div className="bar" role="progressbar" aria-label="Team goal" aria-valuemin={0} aria-valuemax={goal.target} aria-valuenow={Math.min(goal.done, goal.target)} aria-valuetext={`${goal.done} of ${goal.target} workouts`}><span style={{ width: `${Math.min(100, (goal.done / goal.target) * 100)}%` }} /></div>
          <p>{reached ? <strong className="gold">★ Goal reached</strong> : `${goal.target - goal.done} to go`}</p></>}
      </section>
      <section>
        <h2>Team board</h2>
        <fieldset className="filters"><legend className="sr">Sort the board by</legend>{FILTERS.map(([id, label]) => <label key={id}><input type="radio" name="board" checked={f === id} onChange={() => setF(id)} /><span>{label}</span></label>)}</fieldset>
        {rows.length ? <table><caption className="sr">{FILTERS.find((x) => x[0] === f)![1]}</caption><thead><tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col" className="num">{FILTERS.find((x) => x[0] === f)![1]}</th>{!streaks && <th scope="col" className="num">Streak</th>}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.nickname} className={r.you ? 'you' : ''}><td>{r.rank}</td><th scope="row">{r.nickname}{r.you && ' (you)'}</th><td className="num">{streaks ? days(r[f]) : r[f]}</td>{!streaks && <td className="num">{days(r.streak)}</td>}</tr>)}</tbody></table>
          : <p>Nobody is on this board yet. To appear, turn on “Show my nickname and scores” under <Link href={`/t/${pid}/me`}>Me</Link> and finish a workout.</p>}
        {!me.visible ? <div className="card private"><p className="muted">Only you can see your row.</p><p><strong>{me.nickname}</strong></p><p>{plural(me.week, 'workout')} this week · {me.all} in all<br />Current streak {days(me.streak)} · Best {days(me.best)}</p></div>
          : !rows.some((r) => r.you) && rows.length > 0 && <p className="muted">You’ll appear here after your next workout.</p>}
      </section>
      <details><summary>How scoring works</summary><ul><li>One finished workout a day counts as one, at any level. Easier options count the same.</li><li>Extra rounds and speed don’t add anything.</li><li>Weeks start on Monday. Streaks carry on across weeks.</li><li>Your streak is how many days in a row you finished. A rest day or a missed day ends it when that day closes.</li><li>Every member counts toward the team goal, including people who keep their scores private.</li></ul></details>
      {v.past.length > 0 && <details><summary>Earlier weeks</summary><ul>{v.past.map((p) => <li key={p.monday}>Week of {new Date(`${p.monday}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}: {p.done} of {p.target}{p.done >= p.target ? ' ★ Goal reached' : ''}</li>)}</ul></details>}
      {v.captain && <Captain v={v} c={v.captain} todayLink={todayLink} reload={reload} />}
    </main><Nav pid={pid} on="team" /></>);
}

export function InviteLink({ teamName, url }: { teamName: string; url: string }) {
  const text = `We’re doing one short challenge a day. Tap to join, pick any of three levels and go at your own pace. Every level counts equally. No download needed.\nJoin here → ${url}`;
  return <div className="stack"><p className="link-box">{url}</p><a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Share team invite</a><Copy text={url} label="Copy link" /><p className="muted">Anyone with this link can join {teamName} for the next 7 days.</p></div>;
}

function Captain({ v, c, todayLink, reload }: { v: TeamView; c: NonNullable<TeamView['captain']>; todayLink: string; reload: () => Promise<void> }) {
  const pid = v.team.pid, [invite, setInvite] = useState(''), [error, setError] = useState(''), [said, setSaid] = useState(''), [busy, setBusy] = useState(false), [target, setTarget] = useState(c.nextTarget ? String(c.nextTarget) : '');
  const [ask, setAsk] = useState<null | 'close' | 'replace' | { do: 'remove' | 'transfer'; id: string; name: string }>(null);
  const run = async (path: string, body: object, done = ''): Promise<any> => {
    setBusy(true); setError(''); setSaid('');
    try { const r = await api(`t/${pid}/${path}`, body); await reload(); setSaid(done); return r; } catch (e) { setError(words(e)); return null; } finally { setBusy(false); setAsk(null); }
  };
  return (<section className="captain" aria-labelledby="captain"><h2 id="captain">Captain tools</h2>
    {c.failed && <Notice kind="error">We couldn’t send your reminder email. Today’s message is still ready to share below.</Notice>}
    {error && <Notice kind="error">{error}</Notice>}{said && <Notice kind="good">{said}</Notice>}
    <div className="card"><h3>Today’s message</h3><p>Preview it, then send it to your WhatsApp group.</p><Link className="btn" href={`/t/${pid}/share`}>Share today’s workout</Link></div>
    <div className="card"><h3>Join our team</h3><p>For new members only. Send it when someone new arrives. Don’t pin it.</p>
      {invite ? <InviteLink teamName={v.team.name} url={invite} /> : <button type="button" className="btn second" disabled={busy} onClick={async () => { const r = await run('invite', {}); if (r) setInvite(r.url); }}>Make a join link</button>}
      {c.invites > 0 && <button type="button" className="btn quiet" onClick={() => setAsk('replace')}>Turn off {plural(c.invites, 'open join link')}</button>}</div>
    <div className="card"><h3>Today’s workout</h3><p><strong>Pin this one.</strong> It always opens today’s workout and doesn’t let anyone join or see scores.</p><p className="link-box">{todayLink}</p><Copy text={todayLink} label="Copy link" /></div>
    <div className="card"><h3>Daily reminders</h3><p>We email you the message when it’s time. You send it to the group yourself.</p><ReminderForm initial={c.reminder} purpose="captain" onSave={async (r) => { try { await api(`t/${pid}/reminder`, r); return null; } catch (e) { return words(e); } }} /></div>
    <div className="card"><h3>Members ({c.members.length})</h3><ul className="members">{c.members.map((m) => <li key={m.id}><span>{m.nickname}{m.role === 'captain' && ' (captain)'}</span>{m.role !== 'captain' && <span className="row"><button type="button" className="btn quiet" onClick={() => setAsk({ do: 'transfer', id: m.id, name: m.nickname })}>Make captain<span className="sr">: {m.nickname}</span></button><button type="button" className="btn quiet" onClick={() => setAsk({ do: 'remove', id: m.id, name: m.nickname })}>Remove<span className="sr"> {m.nickname}</span></button></span>}</li>)}</ul></div>
    <div className="card"><h3>Next week’s goal</h3><p>Normally three workouts for each member. You can set your own number for next week.</p>
      <form onSubmit={(e) => { e.preventDefault(); void run('target', { target: target ? Number(target) : null }, target ? `Next week’s goal is ${target}.` : 'Next week uses the normal goal.'); }}><label className="field">Workouts (leave empty for normal)<input type="number" min={1} max={10000} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} /></label><button className="btn second" disabled={busy}>Save goal</button></form></div>
    <button type="button" className="btn quiet" onClick={() => setAsk('close')}>Close this team</button>

    {ask === 'replace' && <Dialog title="Turn off open join links?" onClose={() => setAsk(null)}><p>Links you’ve already sent will stop working. People already in the team aren’t affected.</p><button type="button" className="btn" disabled={busy} onClick={async () => { if (await run('invite-revoke', {}, 'Open join links are off.')) setInvite(''); }}>Turn them off</button></Dialog>}
    {ask === 'close' && <Dialog title={`Close ${v.team.name}?`} onClose={() => setAsk(null)}><p>Everyone loses access, and the workout link stops working. This can’t be undone.</p><button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await run('close', {})) location.href = '/'; }}>Close the team</button></Dialog>}
    {ask && typeof ask === 'object' && <Dialog title={ask.do === 'remove' ? `Remove ${ask.name}?` : `Make ${ask.name} the captain?`} onClose={() => setAsk(null)}>
      <p>{ask.do === 'remove' ? 'They lose access now. Workouts they’ve done still count for the team. They’d need a new join link to come back.' : 'They take over invites, members and goals. You stay in the team as a member, and your sharing emails stop.'}</p>
      <button type="button" className="btn" disabled={busy} onClick={() => run(ask.do, { member: ask.id }, ask.do === 'remove' ? `${ask.name} was removed.` : `${ask.name} is now the captain.`)}>{ask.do === 'remove' ? 'Remove' : 'Hand over'}</button></Dialog>}
  </section>);
}
