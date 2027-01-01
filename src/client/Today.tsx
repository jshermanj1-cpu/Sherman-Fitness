'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Item, Move } from '@/lib/library/types';
import type { SavedItem } from '@/lib/results';
import type { TodayView } from '@/lib/views';
import { api, ApiError, OfflineError, words } from './api';
import { JoinFlow } from './Join';
import { dropOld, newKey, readWork, writeWork, type Timer, type Work } from './store';
import { Copy, Dialog, LEVELS, Nav, Notice, plural } from './ui';

type Level = 1 | 2 | 3;
const SETUP = { floor: 'floor space', wall: 'a clear wall', chair: 'a steady chair', counter: 'a sturdy counter' };
const fresh = (v: TodayView, level: Level): Work => {
  const n = v.challenge.snapshot?.levels[level - 1].length ?? 0;
  return { version: v.challenge.version, level, started: false, checks: Array(n).fill(false), subs: Array(n).fill(null), timers: {}, finished: false };
};
const chosen = (item: Item, sub: string | null): Move => item.alternatives.find((a) => a.exerciseId === sub) ?? item;
const needs = (moves: Move[]) => [...new Set(moves.flatMap((m) => m.setup))].map((s) => SETUP[s]);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

export function Today({ initial, invite = null, message = '' }: { initial: TodayView; invite?: string | null; message?: string }) {
  const router = useRouter();
  const [view, setView] = useState(initial), [work, setWorkState] = useState<Work>(() => fresh(initial, initial.member?.level ?? 1));
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [say, setSay] = useState<{ kind: 'info' | 'error' | 'good'; text: string } | null>(message ? { kind: 'info', text: message } : null);
  const [dialog, setDialog] = useState<null | 'join' | 'rest' | 'undo' | 'share' | 'zone' | { level: Level } | { swap: number }>(null);
  const [later, setLater] = useState(false);
  const doneRef = useRef<HTMLHeadingElement>(null), workRef = useRef<HTMLHeadingElement>(null);
  const { team, day, challenge, member } = view, pid = team.pid, who = member?.id ?? 'guest', items = challenge.snapshot?.levels[work.level - 1] ?? [];
  const state = member?.result.state ?? 'none';
  const skew = useMemo(() => new Date(view.now).getTime() - Date.now(), [view]);

  const setWork = useCallback((w: Work) => { setWorkState(w); writeWork(who, pid, day, w); }, [who, pid, day]);
  const fromSaved = useCallback((v: TodayView, level: Level, saved: SavedItem[]): Work => ({ ...fresh(v, level), started: true, checks: saved.map((i) => !!i.done), subs: saved.map((i) => i.alt) }), []);

  const submit = useCallback(async (v: TodayView, w: Work) => {
    const m = v.member!, moves = v.challenge.snapshot!.levels[w.level - 1], me = m.id;
    const keep = (x: Work) => { setWorkState(x); writeWork(me, v.team.pid, v.day, x); };
    const sending = { ...w, key: w.key ?? newKey(), finished: false, saveOnJoin: false, unsaved: true };
    keep(sending); setBusy(true); setSay(null);
    try {
      const r = await api(`t/${v.team.pid}/finish`, { day: v.day, version: w.version, level: w.level, revision: m.result.revision, key: sending.key, items: moves.map((i, n) => ({ exerciseId: i.exerciseId, alt: w.subs[n], done: w.checks[n] })) });
      keep({ ...sending, unsaved: false, key: undefined });
      setView({ ...v, member: { ...m, level: w.level, ...r } });
      setTimeout(() => doneRef.current?.focus(), 50);
    } catch (e) {
      if (e instanceof ApiError) {
        keep({ ...sending, unsaved: false, key: undefined });
        setSay({ kind: 'error', text: e.message });
        if (e.code === 'signed_out' || e.code === 'not_member') setDialog('join'); else await reload(false);
      } else setSay(null); // the “not saved yet” message below covers this
    }
    setBusy(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Settles what this phone remembers against what the server says. */
  const settle = useCallback((v: TodayView) => {
    const me = v.member?.id ?? 'guest', p = v.team.pid, valid = (w: Work | null) => (w && w.version === v.challenge.version ? w : null);
    const expired = dropOld(me, p, v.day);
    let w = valid(readWork(me, p, v.day));
    if (v.member) {
      const g = valid(readWork('guest', p, v.day)), r = v.member.result;
      writeWork('guest', p, v.day, null);
      if (g?.started && r.state !== 'complete' && (!w?.started || g.finished)) {
        w = g; writeWork(me, p, v.day, w);
        if (g.finished && g.saveOnJoin && r.state !== 'rest') { setView(v); setWorkState(w); setReady(true); void submit(v, w); return; }
        w = { ...g, finished: false };
      }
      if (r.state === 'complete' || r.state === 'rest') w = null;
      else if (!w && r.level && r.items.length) w = fromSaved(v, r.level, r.items);
    }
    const next = w ?? fresh(v, v.member?.level ?? 1);
    setView(v); setWorkState(next); if (w) writeWork(me, p, v.day, next); setReady(true);
    return expired;
  }, [submit, fromSaved]);

  const reload = useCallback(async (quiet = true) => {
    try {
      const v = await api<TodayView>(`t/${pid}/today`);
      if (settle(v)) setSay({ kind: 'info', text: 'Yesterday’s challenge has closed. Your new workout is ready.' });
    } catch (e) { if (!quiet) setSay({ kind: 'error', text: words(e) }); }
  }, [pid, settle]);

  useEffect(() => { if (settle(initial)) setSay({ kind: 'info', text: 'Yesterday’s challenge has closed. Your new workout is ready.' }); }, [initial, settle]);
  useEffect(() => {
    // Same link, new day: check whenever the page comes back into view, and right after reset.
    let last = Date.now();
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 5000) { last = Date.now(); void reload(); } };
    const shown = (e: PageTransitionEvent) => { if (e.persisted) void reload(); };
    const wait = new Date(view.resetsAt).getTime() - (Date.now() + skew) + 1500;
    const id = wait > 0 && wait < 2 ** 31 ? setTimeout(() => void reload(), wait) : undefined;
    document.addEventListener('visibilitychange', back); window.addEventListener('pageshow', shown);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', shown); };
  }, [view.resetsAt, skew, reload]);

  const pickLevel = (level: Level) => { if (work.started) setDialog({ level }); else setWork(fresh(view, level)); };
  const start = () => {
    setWork({ ...work, started: true }); setSay(null);
    if (member && member.level !== work.level) void api(`t/${pid}/me`, { level: work.level }).catch(() => {});
    setTimeout(() => workRef.current?.focus(), 50);
  };
  const finish = () => {
    if (member) return void submit(view, work);
    setWork({ ...work, finished: true }); setLater(false); setTimeout(() => doneRef.current?.focus(), 50);
  };
  const act = async (path: 'rest' | 'undo' | 'partial', body: object, after: (r: any) => void) => {
    setBusy(true); setSay(null);
    try { const r = await api(`t/${pid}/${path}`, { day, revision: member!.result.revision, key: newKey(), ...body }); setView({ ...view, member: { ...member!, ...r } }); after(r); } catch (e) { setSay({ kind: 'error', text: words(e) }); if (e instanceof ApiError) await reload(false); }
    setBusy(false); setDialog(null);
  };
  const joined = () => { setDialog(null); if (invite) router.replace(`/t/${pid}`); else void reload(false); };
  const askJoin = (save: boolean) => { if (save) setWork({ ...work, saveOnJoin: true }); setDialog('join'); };

  const left = work.checks.filter((c) => !c).length, next = work.checks.indexOf(false);
  const goal = member?.goal, totals = member?.totals, complete = state === 'complete', guestDone = !member && work.finished;
  const active = challenge.state === 'active' && !complete && !guestDone && state !== 'rest';
  const closing = new Date(view.resetsAt).getTime() - (Date.now() + skew) < 20 * 60_000;
  const need = needs(items.map((i, n) => chosen(i, work.subs[n])));
  const goalLine = goal && (goal.target === null ? `${plural(goal.done, 'team workout')} so far. Your first goal will be set tonight.` : goal.done >= goal.target ? `Goal reached. ${goal.done} workouts this week (goal ${goal.target}).` : `${goal.done} of ${goal.target} workouts this week`);

  return (<>
    <main className={member ? 'page with-nav' : 'page'}>
      <header className="top">
        <button type="button" className="team-day" onClick={() => setDialog('zone')} aria-haspopup="dialog"><strong>{team.name}</strong><span>{view.dayLabel}</span></button>
        {!member && <button type="button" className="btn quiet small" onClick={() => askJoin(false)}>{invite ? 'Join' : 'Sign in'}</button>}
      </header>
      {say && <Notice kind={say.kind}>{say.text}</Notice>}
      {challenge.preview && <p className="preview">Test version. These workouts haven’t been checked by a fitness professional yet.</p>}

      {challenge.state !== 'active' && !complete && <section className="card"><h1>Rest day for everyone</h1><p>There’s no workout today. Streaks are paused, so nobody loses theirs. Come back tomorrow for a new one.</p></section>}

      {complete && <section className="card done">
        <p className="tick" aria-hidden="true">✓</p>
        <h1 ref={doneRef} tabIndex={-1}>Done for today, {member!.nickname}.</h1>
        <p className="big">{totals!.week === 1 ? 'That’s your first workout this week.' : `That’s ${totals!.week} workouts this week.`}</p>
        <p>{goal!.target === null ? goalLine : goal!.done >= goal!.target ? <><strong className="gold">Goal reached.</strong> Your team has done {goal!.done} workouts this week.</> : `Your team is at ${goal!.done} of ${goal!.target}.`}</p>
        <Link className="btn" href={`/t/${pid}/team`}>See team</Link>
        <button type="button" className="btn second" onClick={() => setDialog('share')}>Share my result</button>
        <button type="button" className="btn quiet" onClick={() => setDialog('undo')}>Undo completion</button>
      </section>}

      {guestDone && <section className="card done">
        <p className="tick" aria-hidden="true">✓</p>
        <h1 ref={doneRef} tabIndex={-1}>Workout complete on this phone.</h1>
        {later ? <p>It stays on this phone until the day ends. You can still add it before then.</p> : <p>{invite ? 'Join to add it to the team.' : 'Already in the team? Sign in to add it. New here? Ask your captain for a join link.'}</p>}
        <button type="button" className={later ? 'btn second' : 'btn'} onClick={() => askJoin(true)}>{invite ? 'Save my workout' : 'Sign in to save it'}</button>
        {!later && <button type="button" className="btn quiet" onClick={() => setLater(true)}>Maybe later</button>}
        <button type="button" className="btn quiet" onClick={() => setWork({ ...work, finished: false })}>Back to the checklist</button>
      </section>}

      {state === 'rest' && challenge.state === 'active' && <section className="card">
        <h1>Rest day saved</h1><p>Enjoy it. If you change your mind, today’s workout is here until the day ends.</p>
        <button type="button" className="btn second" disabled={busy} onClick={() => act('undo', {}, () => setWorkState(fresh(view, member!.level)))}>Do today’s workout instead</button>
      </section>}

      {active && <>
        <h1 ref={workRef} tabIndex={-1}>{challenge.snapshot!.title}</h1>
        <p className="muted">One round · {need.length ? `You’ll need ${list(need)}` : 'No equipment'}</p>
        <fieldset className="levels"><legend className="sr">Choose a level</legend>
          {([1, 2, 3] as const).map((l) => <label key={l}><input type="radio" name="level" checked={work.level === l} disabled={!ready} onChange={() => pickLevel(l)} /><span><b>Level {l}</b><small>{LEVELS[l]}</small></span></label>)}
        </fieldset>
        {work.started && <p className="count" role="status">{work.checks.length - left} of {work.checks.length} done</p>}
        <ol className="moves" aria-label={`Level ${work.level} exercises`}>
          {items.map((item, n) => <MoveRow key={`${work.level}-${item.exerciseId}`} item={item} sub={work.subs[n]} started={work.started} done={work.checks[n]} next={work.started && n === next} timer={work.timers[n]}
            onTimer={(t) => setWork({ ...work, timers: { ...work.timers, [n]: t } })} onSwap={() => setDialog({ swap: n })}
            onCheck={() => setWork({ ...work, checks: work.checks.map((c, i) => (i === n ? !c : c)) })} />)}
        </ol>
        {closing && <Notice>Today’s workout closes soon. Finish before the day ends for it to count.</Notice>}
        {work.unsaved && !busy && <Notice kind="error">Not saved yet. Reconnect and tap Retry.</Notice>}
        <div className={work.started && left ? "" : "action"}>
          {!work.started ? <button type="button" className="btn" disabled={!ready} onClick={start}>Start workout</button>
            : left ? <p className="left">{plural(left, 'exercise')} to go</p>
            : <button type="button" className="btn" disabled={busy} onClick={finish}>{busy ? 'Saving…' : work.unsaved ? 'Retry' : 'Finish workout'}</button>}
        </div>
        {member && work.started && left > 0 && <button type="button" className="btn second" disabled={busy} onClick={() => act('partial', { version: work.version, level: work.level, items: items.map((i, n) => ({ exerciseId: i.exerciseId, alt: work.subs[n], done: work.checks[n] })) }, () => setSay({ kind: 'good', text: 'Saved for later today. It will count once you finish.' }))}>Save and finish later</button>}
        {!member && !work.started && <button type="button" className="btn second" onClick={() => askJoin(false)}>{invite ? 'Join & save progress' : 'Sign in'}</button>}
        {!member && !invite && !work.started && <p className="muted center">New here? Try the workout now, and ask your captain for a join link to save it.</p>}
        {member && !work.started && <button type="button" className="btn second" onClick={() => setDialog('rest')}>Take a rest day</button>}
        <p className="care">Go at your own pace. Stop if you feel pain. You can rest today.</p>
        <WarmUp />
      </>}
      {member && !complete && goalLine && <Link className="goal-link" href={`/t/${pid}/team`}><span>{goalLine}</span><span aria-hidden="true">›</span></Link>}
      {member && totals && totals.week === 0 && totals.all > 0 && totals.streak === 0 && active && !work.started && <p className="muted center">Welcome back. Pick a level for today.</p>}
    </main>
    {member && <Nav pid={pid} on="today" />}

    {dialog === 'zone' && <Dialog title="When the day changes" onClose={() => setDialog(null)}>
      <p>A new workout opens at midnight in <strong>{team.zone.replace(/_/g, ' ')}</strong>. That’s your team’s time zone.</p>
      <p>On this phone, that’s <strong>{new Date(view.resetsAt).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}</strong>.</p></Dialog>}
    {dialog === 'join' && <Dialog title={invite ? `Join ${team.name}` : 'Sign in'} onClose={() => setDialog(null)}><JoinFlow invite={invite} signedIn={view.signedIn} pid={pid} onDone={joined} /></Dialog>}
    {dialog === 'rest' && <Dialog title="Take a rest day?" onClose={() => setDialog(null)}>
      <p>A rest day adds no workout to your score. {totals!.streak > 0 ? `Your ${totals!.streak}-day streak will end when today closes.` : 'You have no streak to lose.'}</p><p>You can change your mind until the day ends.</p>
      <button type="button" className="btn" disabled={busy} onClick={() => act('rest', {}, () => {})}>Rest today</button><button type="button" className="btn second" onClick={() => setDialog(null)}>Keep my workout</button></Dialog>}
    {dialog === 'undo' && <Dialog title="Undo today’s workout?" onClose={() => setDialog(null)}>
      <p>This takes it off your total and the team’s. Your checklist comes back, so you can finish again today.</p>
      <button type="button" className="btn" disabled={busy} onClick={() => act('undo', {}, (r) => setWork(fromSaved(view, r.result.level, r.result.items)))}>Undo it</button><button type="button" className="btn second" onClick={() => setDialog(null)}>Keep it</button></Dialog>}
    {dialog === 'share' && <ShareResult text={`I finished today’s challenge for ${team.name}. ${totals!.week === 1 ? 'That’s my first this week!' : `That’s ${totals!.week} this week!`}`} onClose={() => setDialog(null)} />}
    {dialog && typeof dialog === 'object' && 'level' in dialog && <Dialog title={`Change to Level ${dialog.level}?`} onClose={() => setDialog(null)}>
      <ul className="preview-list">{challenge.snapshot!.levels[dialog.level - 1].map((i) => <li key={i.exerciseId}>{i.text}</li>)}</ul><p>Your checklist will start again.</p>
      <button type="button" className="btn" onClick={() => { setWork({ ...fresh(view, dialog.level), started: true }); setDialog(null); }}>Change to Level {dialog.level}</button><button type="button" className="btn second" onClick={() => setDialog(null)}>Stay on Level {work.level}</button></Dialog>}
    {dialog && typeof dialog === 'object' && 'swap' in dialog && <Swap item={items[dialog.swap]} current={work.subs[dialog.swap]} onClose={() => setDialog(null)} onPick={(sub) => {
      const n = dialog.swap, { [n]: _, ...timers } = work.timers;
      if (sub !== work.subs[n]) setWork({ ...work, subs: work.subs.map((s, i) => (i === n ? sub : s)), checks: work.checks.map((c, i) => (i === n ? false : c)), timers });
      setDialog(null);
    }} />}
  </>);
}

function MoveRow({ item, sub, started, done, next, timer, onTimer, onSwap, onCheck }: { item: Item; sub: string | null; started: boolean; done: boolean; next: boolean; timer?: Timer; onTimer: (t: Timer) => void; onSwap: () => void; onCheck: () => void }) {
  const [open, setOpen] = useState(false), move = chosen(item, sub);
  return (
    <li className={`move${done ? ' is-done' : ''}${next ? ' is-next' : ''}`}>
      {next && <p className="next">Next</p>}
      <h2>{move.text}</h2>
      {sub && <p className="muted">Easier option for {item.text}. Same credit.</p>}
      {move.setup.length > 0 && <p className="needs">Needs {list(needs([move]))}</p>}
      {started && move.counting === 'seconds' && <Countdown seconds={move.target} timer={timer ?? { elapsed: 0, since: null }} onChange={onTimer} />}
      <div className="row">
        <button type="button" className="btn quiet" aria-expanded={open} onClick={() => setOpen(!open)}>How to<span className="sr"> do {move.text}</span></button>
        <button type="button" className="btn quiet" onClick={onSwap}>{sub ? 'Change option' : 'Easier option'}<span className="sr"> for {item.text}</span></button>
      </div>
      {open && <HowTo move={move} />}
      {started && <button type="button" className={`btn mark${done ? ' on' : ''}`} aria-pressed={done} onClick={onCheck}>{done ? '✓ Done' : 'Mark as done'}<span className="sr">: {move.text}</span></button>}
    </li>
  );
}
const HowTo = ({ move }: { move: Move }) => <div className="how"><ol>{move.steps.map((s) => <li key={s}>{s}</li>)}</ol><p><strong>{move.counting === 'seconds' ? 'Timing:' : 'Counting:'}</strong> {move.oneRep}</p></div>;

function Swap({ item, current, onPick, onClose }: { item: Item; current: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
  const [pick, setPick] = useState(current ?? item.alternatives[0].exerciseId);
  const all: Move[] = [...item.alternatives, item];
  return (
    <Dialog title="Easier options" onClose={onClose}>
      <p>Each one earns the same credit.</p>
      <fieldset className="options"><legend className="sr">Choose an exercise</legend>
        {all.map((m) => <label key={m.exerciseId}><input type="radio" name="swap" checked={pick === m.exerciseId} onChange={() => setPick(m.exerciseId)} /><span><b>{m.text}</b><small>{m === item ? 'Original. ' : ''}{m.setup.length ? `Needs ${list(needs([m]))}` : 'No equipment'}</small></span></label>)}
      </fieldset>
      <HowTo move={all.find((m) => m.exerciseId === pick)!} />
      <button type="button" className="btn" onClick={() => onPick(pick === item.exerciseId ? null : pick)}>Use this one</button>
    </Dialog>
  );
}

/** Counts from the clock rather than from ticks, so a locked screen doesn't slow it down. */
function Countdown({ seconds, timer, onChange }: { seconds: number; timer: Timer; onChange: (t: Timer) => void }) {
  const [, redraw] = useState(0), running = timer.since !== null;
  const elapsed = timer.elapsed + (running ? Date.now() - timer.since! : 0), left = Math.max(0, Math.ceil(seconds - elapsed / 1000)), over = left === 0;
  useEffect(() => { if (!running || over) return; const id = setInterval(() => redraw((n) => n + 1), 250); return () => clearInterval(id); }, [running, over]);
  return (
    <div className="timer">
      <span className="clock" aria-hidden="true">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
      {!over && <button type="button" className="btn second" onClick={() => onChange(running ? { elapsed, since: null } : { elapsed: timer.elapsed, since: Date.now() })}>{running ? 'Pause' : elapsed > 0 ? 'Resume' : 'Start timer'}</button>}
      {elapsed > 0 && <button type="button" className="btn quiet" onClick={() => onChange({ elapsed: 0, since: null })}>Reset</button>}
      <p role="status" className={over ? '' : 'sr'}>{over ? 'Time’s up. Mark it done when you’re ready.' : ''}</p>
    </div>
  );
}
export const WarmUp = () => (
  <details className="warm"><summary>Short warm-up</summary><ol><li>March on the spot, or sitting down, for about a minute.</li><li>Roll your shoulders slowly a few times.</li><li>Make a few slow circles with each ankle.</li><li>Take a few easy breaths, then start.</li></ol><p>Not sure this is right for you? Talk to a health professional first.</p></details>
);
function ShareResult({ text, onClose }: { text: string; onClose: () => void }) {
  return <Dialog title="Share my result" onClose={onClose}><p>This is exactly what will be shared:</p><blockquote>{text}</blockquote>
    <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Open WhatsApp</a><Copy text={text} label="Copy message" /></Dialog>;
}
