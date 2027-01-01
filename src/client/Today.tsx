'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fits, resolveLevel, variant, type Prefer } from '@/lib/library/prefer';
import type { Item, Move } from '@/lib/library/types';
import type { SavedItem } from '@/lib/results';
import type { TodayView } from '@/lib/views';
import { api, ApiError, OfflineError, words } from './api';
import { JoinFlow } from './Join';
import { Picture } from './Picture';
import { dropOld, newKey, readWork, writeWork, type Timer, type Work } from './store';
import { Copy, Dialog, LEVELS, Nav, Notice, ReportProblem, days, exercises, workouts, zoneName } from './ui';

type Level = 1 | 2 | 3;
const SETUP = { floor: 'מקום על הרצפה', wall: 'קיר פנוי', chair: 'כיסא יציב', counter: 'משטח מטבח יציב' };
const fresh = (v: TodayView, level: Level): Work => {
  const list = v.challenge.snapshot?.levels[level - 1] ?? [], prefer = v.member?.prefer ?? null;
  return { version: v.challenge.version, level, started: false, checks: list.map(() => false), subs: resolveLevel(list, prefer).subs, timers: {}, finished: false, prefer };
};
const chosen = (item: Item, sub: string | null): Move => [...item.alternatives, ...(item.others ?? [])].find((a) => a.exerciseId === sub) ?? item;
const needs = (moves: Move[], prefer: Prefer) => [...new Set(moves.flatMap((m) => variant(m, prefer).setup))].map((s) => SETUP[s]);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ו${xs.at(-1)}`);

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
    // A preference changed since this list was made applies until the workout starts.
    if (w && v.member && !w.started && (w.prefer ?? null) !== v.member.prefer) w = fresh(v, w.level);
    const next = w ?? fresh(v, v.member?.level ?? 1);
    setView(v); setWorkState(next); if (w) writeWork(me, p, v.day, next); setReady(true);
    return expired;
  }, [submit, fromSaved]);

  const reload = useCallback(async (quiet = true) => {
    try {
      const v = await api<TodayView>(`t/${pid}/today`);
      if (settle(v)) setSay({ kind: 'info', text: 'האימון של אתמול נסגר. האימון החדש מוכן.' });
    } catch (e) { if (!quiet) setSay({ kind: 'error', text: words(e) }); }
  }, [pid, settle]);

  useEffect(() => { if (settle(initial)) setSay({ kind: 'info', text: 'האימון של אתמול נסגר. האימון החדש מוכן.' }); }, [initial, settle]);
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
  const prefer = member?.prefer ?? null, suited = resolveLevel(items, prefer);
  const need = needs(items.map((i, n) => chosen(i, work.subs[n])), prefer);
  const from = member?.cheers, cheers = from && (from.names.length ? `קיבלת 👏 מ: ${list([...from.names, ...(from.more ? [`עוד ${from.more}`] : [])])}` : from.more ? `קיבלת ${from.more} 👏` : '');
  const goalLine = goal && (goal.target === null ? `${workouts(goal.done)} של הקבוצה עד עכשיו. היעד הראשון ייקבע הלילה.` : goal.done >= goal.target ? `הגעתם ליעד! ${workouts(goal.done)} השבוע (היעד: ${goal.target}).` : `${goal.done} מתוך ${goal.target} אימונים השבוע`);

  return (<>
    <main className={member ? 'page with-nav' : 'page'}>
      <header className="top">
        <button type="button" className="team-day" onClick={() => setDialog('zone')} aria-haspopup="dialog"><strong><bdi>{team.name}</bdi></strong><span>{view.dayLabel}</span></button>
        {!member && <button type="button" className="btn quiet small" onClick={() => askJoin(false)}>{invite ? 'הצטרפות' : 'התחברות'}</button>}
      </header>
      {say && <Notice kind={say.kind}>{say.text}</Notice>}
      {challenge.preview && <p className="preview">גרסת ניסיון. האימונים עדיין לא נבדקו על ידי איש או אשת מקצוע בתחום הכושר.</p>}

      {challenge.state !== 'active' && !complete && <section className="card"><h1>יום מנוחה לכולם</h1><p>אין אימון היום. הרצפים מושהים, כך שאף אחד לא מאבד את שלו. אימון חדש מחכה מחר.</p></section>}

      {complete && <section className="card done">
        {member!.milestone && <Confetti />}
        <p className="tick" aria-hidden="true">✓</p>
        <h1 ref={doneRef} tabIndex={-1}>סיימת להיום, <bdi>{member!.nickname}</bdi>.</h1>
        {member!.milestone && <p className="party">{party(member!.milestone)}</p>}
        {cheers && <p className="cheered">{cheers}</p>}
        {member!.milestone?.kind !== 'first' && <p className="big">{totals!.week === 1 ? 'זה האימון הראשון שלך השבוע.' : `כבר ${workouts(totals!.week)} השבוע.`}</p>}
        <p>{goal!.target === null ? goalLine : goal!.done >= goal!.target ? <><strong className="gold">הגעתם ליעד!</strong> הקבוצה השלימה {workouts(goal!.done)} השבוע.</> : `הקבוצה ב-${goal!.done} מתוך ${goal!.target}.`}</p>
        <Link className="btn" href={`/t/${pid}/team`}>לקבוצה</Link>
        <button type="button" className="btn second" onClick={() => setDialog('share')}>שיתוף התוצאה שלי</button>
        <button type="button" className="btn quiet" onClick={() => setDialog('undo')}>ביטול הסימון</button>
      </section>}

      {guestDone && <section className="card done">
        <p className="tick" aria-hidden="true">✓</p>
        <h1 ref={doneRef} tabIndex={-1}>האימון הושלם בטלפון הזה.</h1>
        {later ? <p>הוא נשמר בטלפון הזה עד סוף היום. עד אז עוד אפשר להוסיף אותו לקבוצה.</p> : <p>{invite ? 'הצטרפו כדי להוסיף אותו לקבוצה.' : 'כבר בקבוצה? התחברו כדי להוסיף אותו. חדשים כאן? בקשו קישור הצטרפות ממי שמנהל את הקבוצה.'}</p>}
        <button type="button" className={later ? 'btn second' : 'btn'} onClick={() => askJoin(true)}>{invite ? 'שמירת האימון שלי' : 'התחברות ושמירה'}</button>
        {!later && <button type="button" className="btn quiet" onClick={() => setLater(true)}>אולי אחר כך</button>}
        <button type="button" className="btn quiet" onClick={() => setWork({ ...work, finished: false })}>חזרה לרשימה</button>
      </section>}

      {state === 'rest' && challenge.state === 'active' && <section className="card">
        <h1>יום המנוחה נשמר</h1><p>תיהנו. אם תשנו את דעתכם, האימון מחכה כאן עד סוף היום.</p>
        <button type="button" className="btn second" disabled={busy} onClick={() => act('undo', {}, () => setWorkState(fresh(view, member!.level)))}>בכל זאת לעשות את האימון</button>
      </section>}

      {active && <>
        <h1 ref={workRef} tabIndex={-1}>{challenge.snapshot!.title}</h1>
        <p className="muted">סבב אחד · {need.length ? `צריך ${list(need)}` : 'בלי ציוד'}</p>
        {member?.weeklyRest && !work.started && <Notice>היום יום המנוחה הקבוע שלך. הרצף נשמר גם בלי אימון, ואם בא לך להתאמן, זה ייספר.</Notice>}
        <fieldset className="levels"><legend className="sr">בחירת רמה</legend>
          {([1, 2, 3] as const).map((l) => <label key={l}><input type="radio" name="level" checked={work.level === l} disabled={!ready} onChange={() => pickLevel(l)} /><span><b>רמה {l}</b><small>{LEVELS[l]}</small></span></label>)}
        </fieldset>
        {work.started && <p className="count" role="status">הושלמו {work.checks.length - left} מתוך {work.checks.length}</p>}
        {suited.missing.length > 0 && <Notice>{suited.missing.length === items.length ? 'לאימון הזה' : 'לחלק מהתרגילים כאן'} אין היום אפשרות {prefer === 'seated' ? 'בישיבה' : 'בלי רצפה'}. אפשר לבחור רמה אחרת, להחליף תרגיל בעצמכם או לנוח היום. מה שסימנתם נשמר.</Notice>}
        <ol className="moves" aria-label={`התרגילים ברמה ${work.level}`}>
          {items.map((item, n) => <MoveRow key={`${work.level}-${item.exerciseId}`} item={item} prefer={prefer} sub={work.subs[n]} auto={work.subs[n] === suited.subs[n]} started={work.started} done={work.checks[n]} next={work.started && n === next} timer={work.timers[n]}
            onTimer={(t) => setWork({ ...work, timers: { ...work.timers, [n]: t } })} onSwap={() => setDialog({ swap: n })}
            onCheck={() => setWork({ ...work, checks: work.checks.map((c, i) => (i === n ? !c : c)) })} />)}
        </ol>
        {closing && <Notice>האימון של היום נסגר בקרוב. סיימו לפני סוף היום כדי שייספר.</Notice>}
        {work.unsaved && !busy && <Notice kind="error">עדיין לא נשמר. התחברו לאינטרנט ולחצו על ”ניסיון חוזר“.</Notice>}
        <div className={work.started && left ? "" : "action"}>
          {!work.started ? <button type="button" className="btn" disabled={!ready} onClick={start}>מתחילים</button>
            : left ? <p className="left">נשארו עוד {exercises(left)}</p>
            : <button type="button" className="btn" disabled={busy} onClick={finish}>{busy ? 'שומרים…' : work.unsaved ? 'ניסיון חוזר' : 'סיימתי'}</button>}
        </div>
        {member && work.started && left > 0 && <button type="button" className="btn second" disabled={busy} onClick={() => act('partial', { version: work.version, level: work.level, items: items.map((i, n) => ({ exerciseId: i.exerciseId, alt: work.subs[n], done: work.checks[n] })) }, () => setSay({ kind: 'good', text: 'נשמר להמשך היום. זה ייספר כשתסיימו.' }))}>לשמור ולסיים אחר כך</button>}
        {!member && !work.started && <button type="button" className="btn second" onClick={() => askJoin(false)}>{invite ? 'הצטרפות ושמירת ההתקדמות' : 'התחברות'}</button>}
        {!member && !invite && !work.started && <p className="muted center">חדשים כאן? נסו את האימון עכשיו, ובקשו קישור הצטרפות ממי שמנהל את הקבוצה כדי לשמור אותו.</p>}
        {member && !work.started && <button type="button" className="btn second" onClick={() => setDialog('rest')}>יום מנוחה</button>}
        <p className="care">התקדמו בקצב שלכם. אם כואב, עוצרים. מותר גם לנוח היום.</p>
        <WarmUp />
      </>}
      {member && !complete && goalLine && <Link className="goal-link" href={`/t/${pid}/team`}><span>{goalLine}</span><span aria-hidden="true">‹</span></Link>}
      {member && totals && totals.week === 0 && totals.all > 0 && totals.streak === 0 && active && !work.started && <p className="muted center">טוב שחזרת. בחרו רמה להיום.</p>}
      <ReportProblem page="האימון של היום" />
    </main>
    {member && <Nav pid={pid} on="today" />}

    {dialog === 'zone' && <Dialog title="מתי מתחלף היום" onClose={() => setDialog(null)}>
      <p>אימון חדש נפתח בחצות לפי <strong>{zoneName(team.zone)}</strong>, השעון של הקבוצה.</p>
      <p>בטלפון הזה זה יוצא <strong>{new Date(view.resetsAt).toLocaleString('he-IL', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}</strong>.</p></Dialog>}
    {dialog === 'join' && <Dialog title={invite ? `הצטרפות אל ${team.name}` : 'התחברות'} onClose={() => setDialog(null)}><JoinFlow invite={invite} signedIn={view.signedIn} pid={pid} onDone={joined} /></Dialog>}
    {dialog === 'rest' && <Dialog title="לקחת יום מנוחה?" onClose={() => setDialog(null)}>
      <p>יום מנוחה לא מוסיף אימון לתוצאה. {member!.weeklyRest ? 'היום יום המנוחה הקבוע שלך, אז הרצף נשמר.' : totals!.streak > 0 ? `הרצף שלך (${days(totals!.streak)}) ייקטע כשהיום ייסגר.` : 'אין לך כרגע רצף להפסיד.'}</p><p>אפשר לשנות את דעתכם עד סוף היום.</p>
      <button type="button" className="btn" disabled={busy} onClick={() => act('rest', {}, () => {})}>נחים היום</button><button type="button" className="btn second" onClick={() => setDialog(null)}>משאירים את האימון</button></Dialog>}
    {dialog === 'undo' && <Dialog title="לבטל את האימון של היום?" onClose={() => setDialog(null)}>
      <p>הוא יירד מהספירה שלך ושל הקבוצה. הרשימה תחזור, ואפשר לסיים שוב היום.</p>
      <button type="button" className="btn" disabled={busy} onClick={() => act('undo', {}, (r) => setWork(fromSaved(view, r.result.level, r.result.items)))}>לבטל</button><button type="button" className="btn second" onClick={() => setDialog(null)}>להשאיר</button></Dialog>}
    {dialog === 'share' && <ShareResult text={`סיימתי את האתגר של היום עם ${team.name}. ${totals!.week === 1 ? 'האימון הראשון שלי השבוע!' : `כבר ${workouts(totals!.week)} השבוע!`}`} onClose={() => setDialog(null)} />}
    {dialog && typeof dialog === 'object' && 'level' in dialog && <Dialog title={`לעבור לרמה ${dialog.level}?`} onClose={() => setDialog(null)}>
      <ul className="preview-list">{challenge.snapshot!.levels[dialog.level - 1].map((i, n, l) => <li key={i.exerciseId}>{chosen(i, resolveLevel(l, prefer).subs[n]).text}</li>)}</ul><p>הרשימה תתחיל מההתחלה.</p>
      <button type="button" className="btn" onClick={() => { setWork({ ...fresh(view, dialog.level), started: true }); setDialog(null); }}>לעבור לרמה {dialog.level}</button><button type="button" className="btn second" onClick={() => setDialog(null)}>להישאר ברמה {work.level}</button></Dialog>}
    {dialog && typeof dialog === 'object' && 'swap' in dialog && <Swap item={items[dialog.swap]} prefer={prefer} current={work.subs[dialog.swap]} onClose={() => setDialog(null)} onPick={(sub) => {
      const n = dialog.swap, { [n]: _, ...timers } = work.timers;
      if (sub !== work.subs[n]) setWork({ ...work, subs: work.subs.map((s, i) => (i === n ? sub : s)), checks: work.checks.map((c, i) => (i === n ? false : c)), timers });
      setDialog(null);
    }} />}
  </>);
}

const party = (m: NonNullable<NonNullable<TodayView['member']>['milestone']>) =>
  m.kind === 'first' ? '🎉 האימון הראשון שלך! איזו התחלה.' : m.kind === 'back' ? '🎉 כיף שחזרת! ממשיכים מכאן.' : `🎉 ${m.all} אימונים! כל הכבוד.`;
const Confetti = () => <span className="confetti" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} />)}</span>;

function MoveRow({ item, sub, auto, prefer, started, done, next, timer, onTimer, onSwap, onCheck }: { item: Item; sub: string | null; auto: boolean; prefer: Prefer; started: boolean; done: boolean; next: boolean; timer?: Timer; onTimer: (t: Timer) => void; onSwap: () => void; onCheck: () => void }) {
  const [open, setOpen] = useState(false), move = chosen(item, sub), way = variant(move, prefer);
  return (
    <li className={`move${done ? ' is-done' : ''}${next ? ' is-next' : ''}`}>
      {next && <p className="next">הבא בתור</p>}
      <h2>{move.text}</h2>
      <Picture move={move} seated={way.seated} />
      {!fits(move, prefer) && <p className="needs unfit">{auto ? 'לא מתאים להעדפה שלך, ואין לו תחליף מתאים היום.' : 'בחירה שלך. היא לא לפי ההעדפה ששמרת.'}</p>}
      {sub && <p className="muted">{auto && prefer && 'הוחלף לפי ההעדפה שלך. '}במקום: {item.text}. נחשב אותו דבר.</p>}
      {way.setup.length > 0 && <p className="needs">צריך {list(needs([move], prefer))}</p>}
      {started && move.counting === 'seconds' && <Countdown seconds={move.target} timer={timer ?? { elapsed: 0, since: null }} onChange={onTimer} />}
      <div className="row">
        <button type="button" className="btn quiet" aria-expanded={open} onClick={() => setOpen(!open)}>איך עושים<span className="sr">: {move.text}</span></button>
        <button type="button" className="btn quiet" onClick={onSwap}>החלפת תרגיל<span className="sr">: {item.text}</span></button>
      </div>
      {open && <HowTo move={move} />}
      {started && <button type="button" className={`btn mark${done ? ' on' : ''}`} aria-pressed={done} onClick={onCheck}>{done ? '✓ בוצע' : 'סימון כבוצע'}<span className="sr">: {move.text}</span></button>}
    </li>
  );
}
const HowTo = ({ move }: { move: Move }) => <div className="how"><ol>{move.steps.map((s) => <li key={s}>{s}</li>)}</ol><p><strong>{move.counting === 'seconds' ? 'זמן:' : 'איך סופרים:'}</strong> {move.oneRep}</p></div>;

function Swap({ item, prefer, current, onPick, onClose }: { item: Item; prefer: Prefer; current: string | null; onPick: (id: string | null) => void; onClose: () => void }) {
  const [pick, setPick] = useState(current ?? item.alternatives[0].exerciseId);
  const groups: [string, Move[]][] = [['אפשרות קלה יותר', item.alternatives], ['תרגיל אחר', item.others ?? []], ['התרגיל המקורי', [item]]];
  return (
    <Dialog title="החלפת תרגיל" onClose={onClose}>
      <p>במקום: {item.text}. כל בחירה נחשבת אותו דבר.</p>
      {groups.map(([title, moves]) => moves.length > 0 && <fieldset key={title} className="options"><legend>{title}</legend>
        {moves.map((m) => <label key={m.exerciseId}><input type="radio" name="swap" checked={pick === m.exerciseId} onChange={() => setPick(m.exerciseId)} /><span><b>{m.text}</b><small>{variant(m, prefer).setup.length ? `צריך ${list(needs([m], prefer))}` : 'בלי ציוד'}{!fits(m, prefer) && ' · לא לפי ההעדפה שלך'}</small></span></label>)}
      </fieldset>)}
      <Picture move={chosen(item, pick)} seated={variant(chosen(item, pick), prefer).seated} />
      <HowTo move={chosen(item, pick)} />
      <div className="choose"><button type="button" className="btn" onClick={() => onPick(pick === item.exerciseId ? null : pick)}>לבחור בתרגיל הזה</button></div>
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
      <span className="clock" dir="ltr" aria-hidden="true">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
      {!over && <button type="button" className="btn second" onClick={() => onChange(running ? { elapsed, since: null } : { elapsed: timer.elapsed, since: Date.now() })}>{running ? 'השהיה' : elapsed > 0 ? 'המשך' : 'הפעלת טיימר'}</button>}
      {elapsed > 0 && <button type="button" className="btn quiet" onClick={() => onChange({ elapsed: 0, since: null })}>איפוס</button>}
      <p role="status" className={over ? '' : 'sr'}>{over ? 'נגמר הזמן. סמנו כבוצע כשנוח לכם.' : ''}</p>
    </div>
  );
}
export const WarmUp = () => (
  <details className="warm"><summary>חימום קצר</summary><ol><li>צעדו במקום, או בישיבה, במשך דקה בערך.</li><li>גלגלו את הכתפיים לאט כמה פעמים.</li><li>סובבו לאט כל קרסול כמה פעמים.</li><li>קחו כמה נשימות רגועות והתחילו.</li></ol><p>לא בטוחים שזה מתאים לכם? התייעצו קודם עם איש או אשת מקצוע בתחום הבריאות.</p></details>
);
function ShareResult({ text, onClose }: { text: string; onClose: () => void }) {
  return <Dialog title="שיתוף התוצאה שלי" onClose={onClose}><p>זה בדיוק מה שישותף:</p><blockquote>{text}</blockquote>
    <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">פתיחת WhatsApp</a><Copy text={text} label="העתקת ההודעה" /></Dialog>;
}
