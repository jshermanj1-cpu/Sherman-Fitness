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
import { Icon } from './Icon';
import { Picture, Pose } from './Picture';
import { mergeWork, type Merged } from './merge';
import { dropOld, newKey, readWork, writeWork, type Timer, type Work } from './store';
import { Copy, Dialog, Nav, Notice, ReportProblem, days, exercises, exercisesDone, exercisesLeft, workouts, workoutsLeft, zoneName } from './ui';

type Level = 1 | 2 | 3;
const SETUP = { floor: 'מקום על הרצפה', wall: 'קיר פנוי', chair: 'כיסא יציב', counter: 'משטח מטבח יציב' };
const fresh = (v: TodayView, level: Level): Work => {
  const list = v.challenge.snapshot?.levels[level - 1] ?? [], prefer = v.member?.prefer ?? null;
  const checks = list.map(() => false), subs = resolveLevel(list, prefer).subs;
  return { version: v.challenge.version, level, started: false, checks, subs, timers: {}, finished: false, prefer, revision: v.member?.result.revision ?? 0, base: { level, checks, subs } };
};
const chosen = (item: Item, sub: string | null): Move => [...item.alternatives, ...(item.others ?? [])].find((a) => a.exerciseId === sub) ?? item;
const needs = (moves: Move[], prefer: Prefer) => [...new Set(moves.flatMap((m) => variant(m, prefer).setup))].map((s) => SETUP[s]);
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ו${xs.at(-1)}`);

export function Today({ initial, invite = null, message = '' }: { initial: TodayView; invite?: string | null; message?: string }) {
  const router = useRouter();
  const [view, setView] = useState(initial), [work, setWorkState] = useState<Work>(() => fresh(initial, initial.member?.level ?? 1));
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [say, setSay] = useState<{ kind: 'info' | 'error' | 'good'; text: string } | null>(message ? { kind: 'info', text: message } : null);
  const [dialog, setDialog] = useState<null | 'join' | 'stop' | 'rest' | 'undo' | 'share' | 'zone' | { level: Level } | { swap: number } | { clash: NonNullable<Merged['clash']> }>(null);
  const [later, setLater] = useState(false), [stored, setStored] = useState(true);
  const doneRef = useRef<HTMLHeadingElement>(null), workRef = useRef<HTMLHeadingElement>(null);
  const { team, day, challenge, member } = view, pid = team.pid, who = member?.id ?? 'guest', items = challenge.snapshot?.levels[work.level - 1] ?? [];
  const state = member?.result.state ?? 'none';
  const skew = useMemo(() => new Date(view.now).getTime() - Date.now(), [view]);

  const setWork = useCallback((w: Work) => { setWorkState(w); setStored(writeWork(who, pid, day, w)); }, [who, pid, day]);
  const fromSaved = useCallback((v: TodayView, level: Level, saved: SavedItem[]): Work => {
    const checks = saved.map((i) => !!i.done), subs = saved.map((i) => i.alt);
    return { ...fresh(v, level), started: true, checks, subs, base: { level, checks, subs } };
  }, []);

  const submit = useCallback(async (v: TodayView, w: Work) => {
    const m = v.member!, moves = v.challenge.snapshot!.levels[w.level - 1], me = m.id;
    const keep = (x: Work) => { setWorkState(x); writeWork(me, v.team.pid, v.day, x); };
    const sending = { ...w, key: w.key ?? newKey(), finished: false, saveOnJoin: false, unsaved: true };
    keep(sending); setBusy(true); setSay(null);
    try {
      const r = await api(`t/${v.team.pid}/finish`, { day: v.day, version: w.version, level: w.level, revision: w.revision ?? m.result.revision, key: sending.key, items: moves.map((i, n) => ({ exerciseId: i.exerciseId, alt: w.subs[n], done: w.checks[n] })) });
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
        // Finished here and asked to save: that is a decision about the whole workout, so it builds on whatever was saved.
        if (g.finished && g.saveOnJoin && r.state !== 'rest') { w = { ...g, revision: r.revision }; setView(v); setWorkState(w); setReady(true); void submit(v, w); return; }
        w = { ...g, finished: false };
      }
      if (r.state === 'complete' || r.state === 'rest') w = null;
      else if (w) { const m = mergeWork(w, r); w = m.work; if (m.clash) setDialog({ clash: m.clash }); }
      else if (r.level && r.items.some((i) => i.done)) w = fromSaved(v, r.level, r.items);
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
  /** Changing level is a change like any other, so it keeps what the list was compared with. */
  const relevel = (level: Level): Work => ({ ...fresh(view, level), started: true, revision: work.revision, base: work.base });
  const act = async (path: 'rest' | 'undo' | 'partial', body: object, after: (r: any) => void) => {
    setBusy(true); setSay(null);
    try { const r = await api(`t/${pid}/${path}`, { day, revision: member!.result.revision, key: newKey(), ...body }); setView({ ...view, member: { ...member!, ...r } }); after(r); } catch (e) { setDialog(null); setSay({ kind: 'error', text: words(e) }); if (e instanceof ApiError) await reload(false); setBusy(false); return; }
    setBusy(false); setDialog(null);
  };
  const joined = () => { setDialog(null); if (invite) router.replace(`/t/${pid}`); else void reload(false); };
  const askJoin = (save: boolean) => { if (save) setWork({ ...work, saveOnJoin: true }); setDialog('join'); };

  const left = work.checks.filter((c) => !c).length, next = work.checks.indexOf(false);
  const change = (w: Work) => { if (say?.kind === 'good') setSay(null); setWork(w); };
  const body = () => ({ revision: work.revision ?? member!.result.revision, version: work.version, level: work.level, items: items.map((i, n) => ({ exerciseId: i.exerciseId, alt: work.subs[n], done: work.checks[n] })) });
  const resume = (r: any) => (r.result.items.some((i: SavedItem) => i.done) ? setWork(fromSaved({ ...view, member: { ...member!, ...r } }, r.result.level, r.result.items)) : setWork(fresh({ ...view, member: { ...member!, ...r } }, member!.level)));
  const goal = member?.goal, totals = member?.totals, complete = state === 'complete', guestDone = !member && work.finished;
  const active = challenge.state === 'active' && !complete && !guestDone && state !== 'rest';
  const restNote = !member ? '' : member.weeklyRest ? 'היום יום המנוחה הקבוע שלך, אז הרצף נשמר.' : totals!.streak > 0 ? `הרצף שלך (${days(totals!.streak)}) ייקטע כשהיום ייסגר.` : '';
  const closing = new Date(view.resetsAt).getTime() - (Date.now() + skew) < 20 * 60_000;
  const prefer = member?.prefer ?? null, suited = resolveLevel(items, prefer);
  const need = needs(items.map((i, n) => chosen(i, work.subs[n])), prefer);
  const from = member?.cheers, cheers = from && (from.names.length ? `קיבלת פרגון מ: ${list([...from.names, ...(from.more ? [`עוד ${from.more}`] : [])])}` : from.more ? from.more === 1 ? 'קיבלת פרגון אחד מהקבוצה' : `קיבלת ${from.more} פרגונים מהקבוצה` : '');
  const toGo = goal?.target ? goal.target - goal.done : null, crossed = toGo !== null && toGo <= 0;
  const goalLine = goal && (toGo === null ? `השלמנו יחד ${workouts(goal.done)} עד עכשיו. היעד הראשון ייקבע הלילה.` : crossed ? `הגענו ליעד! השבוע השלמנו יחד ${workouts(goal.done)}.` : `השבוע השלמנו יחד ${goal.done} מתוך ${goal.target} אימונים`);
  // Someone holding an invitation is asked to join first; trying without signing up stays one tap away.
  const inviting = !!invite && !member && !work.started, nearby = active && work.started;

  return (<>
    <main className={member ? 'page with-nav' : 'page'}>
      <section className={`hero${complete || guestDone ? ' done' : ''}`}>
      <header className="top">
        <button type="button" className="team-day" onClick={() => setDialog('zone')} aria-haspopup="dialog"><strong><bdi>{team.name}</bdi></strong><span>{view.dayLabel}</span></button>
        {!member && work.started && !work.finished && <button type="button" className="btn quiet small" onClick={() => askJoin(false)}>{invite ? 'הצטרפות' : 'התחברות'}</button>}
      </header>
      {say && !nearby && <Notice kind={say.kind}>{say.text}</Notice>}
      {challenge.state !== 'active' && !complete && <><h1>יום מנוחה לכולם</h1><p>אין אימון היום. הרצפים מושהים, כך שאף אחד לא מאבד את שלו. אימון חדש מחכה מחר.</p></>}

      {complete && <>
        <p className="tick" aria-hidden="true"><Icon name="check" size={38} /></p>
        <h1 ref={doneRef} tabIndex={-1}>כל הכבוד, <bdi>{member!.nickname}</bdi>!</h1>
        {member!.milestone && <p className="party"><Icon name="award" />{party(member!.milestone)}</p>}
        <dl className="stats"><div><dt>שלי השבוע</dt><dd>{totals!.week}</dd></div><div><dt>רצף ימים</dt><dd>{totals!.streak}</dd></div><div><dt>הקבוצה</dt><dd><bdi dir="ltr">{goal!.done}{goal!.target !== null && `/${goal!.target}`}</bdi></dd></div></dl>
        {cheers && <p className="cheered"><Icon name="praise" />{cheers}</p>}
        <p>{crossed ? <><strong className="gold">הגענו ליעד יחד!</strong> השבוע השלמנו {workouts(goal!.done)}.</> : toGo !== null && toGo <= 3 ? <strong>{toGo === 1 ? 'עוד אימון אחד' : `עוד ${workouts(toGo)}`} ונגיע ליעד השבועי.</strong> : toGo === null ? 'הוספת אימון לקבוצה. היעד הראשון ייקבע הלילה.' : `הוספת אימון לקבוצה. עוד ${workouts(toGo)} ונגיע ליעד השבועי.`}</p>
        {crossed && <button type="button" className="btn" onClick={() => setDialog('share')}>לשתף את ההישג</button>}
        <Link className={crossed ? 'btn second' : 'btn'} href={`/t/${pid}/team`}>{toGo === null ? 'לראות איפה אנחנו עומדים' : 'לראות את ההתקדמות של הקבוצה'}</Link>
        {!crossed && <button type="button" className="btn second" onClick={() => setDialog('share')}>שיתוף התוצאה שלי</button>}
        <button type="button" className="btn quiet" onClick={() => setDialog('undo')}>ביטול הסימון</button>
      </>}

      {guestDone && <>
        <p className="tick" aria-hidden="true"><Icon name="check" size={38} /></p>
        <h1 ref={doneRef} tabIndex={-1}>{invite ? 'כל הכבוד, סיימת!' : 'האימון של היום הושלם!'}</h1>
        <p><strong>האימון עדיין לא נספר לקבוצה.</strong> {invite ? 'אפשר להצטרף עד סוף היום ולשמור אותו.' : 'כבר בקבוצה? אפשר להתחבר ולשמור. להצטרפות חדשה צריך קישור ממי שמנהל את הקבוצה.'}</p>
        {!stored ? <Notice kind="error">הדפדפן הזה לא שומר את הסימונים. השאירו את הדף פתוח עד שתשמרו.</Notice> : later && <p>הסימונים שמורים במכשיר הזה עד סוף היום.</p>}
        <button type="button" className={later ? 'btn second' : 'btn'} onClick={() => askJoin(true)}>{invite ? 'להצטרף ולשמור את האימון' : 'להתחבר ולשמור'}</button>
        {!later && <button type="button" className="btn quiet" onClick={() => setLater(true)}>אולי אחר כך</button>}
        <button type="button" className="btn quiet" onClick={() => setWork({ ...work, finished: false })}>חזרה לרשימה</button>
      </>}

      {state === 'rest' && challenge.state === 'active' && <>
        <h1>יום המנוחה נשמר</h1><p>תיהנו. אם תשנו את דעתכם, האימון מחכה כאן עד סוף היום.</p>
        <button type="button" className="btn second" disabled={busy} onClick={() => act('undo', {}, resume)}>{member!.result.items.some((i) => i.done) ? 'להמשיך מאיפה שעצרתי' : 'בכל זאת לעשות את האימון'}</button>
      </>}

      {active && <>
        <div className="lead"><div>
          <h1 ref={workRef} tabIndex={-1}>{inviting ? `היום מתחילים עם ${chosen(items[0], work.subs[0]).text}` : challenge.snapshot!.title}</h1>
          <p className="muted">{inviting ? 'בוחרים רמה אחת. כל רמה נחשבת אימון אחד לקבוצה.' : `סבב אחד · ${need.length ? `צריך ${list(need)}` : 'בלי ציוד'}`}</p>
        </div>{!work.started && <Pose move={chosen(items[0], work.subs[0])} seated={variant(chosen(items[0], work.subs[0]), prefer).seated} className="figure" />}</div>
        <fieldset className="levels"><legend className="sr">בחירת רמה</legend>
          {([1, 2, 3] as const).map((l) => <label key={l}><input type="radio" name="level" checked={work.level === l} disabled={!ready} onChange={() => pickLevel(l)} /><span><b>רמה {l}</b><small>{exercises(challenge.snapshot!.levels[l - 1].length)}</small></span></label>)}
        </fieldset>
      </>}
      {challenge.preview && <p className="preview">גרסת ניסיון. האימונים עדיין לא נבדקו על ידי איש או אשת מקצוע בתחום הכושר.</p>}
      </section>

      {active && <>
        {member?.weeklyRest && !work.started && <Notice>היום יום המנוחה הקבוע שלך. הרצף נשמר גם בלי אימון, ואם בא לך להתאמן, זה ייספר.</Notice>}
        {goalLine && !work.started && <Link className="goal-link" href={`/t/${pid}/team`}><span>{goalLine}</span><span aria-hidden="true">‹</span></Link>}
        {work.started && <div className="progress"><p role="status">{left ? exercisesLeft(left) : 'כל התרגילים בוצעו'}</p><span aria-hidden="true">{work.checks.map((c, n) => <i key={n} className={c ? 'on' : ''} />)}</span></div>}
        {suited.missing.length > 0 && <Notice>{suited.missing.length === items.length ? 'לאימון הזה' : 'לחלק מהתרגילים כאן'} אין היום אפשרות {prefer === 'seated' ? 'בישיבה' : 'בלי רצפה'}. אפשר לבחור רמה אחרת, להחליף תרגיל בעצמכם או לנוח היום. מה שסימנתם נשמר.</Notice>}
        <ol className="moves" aria-label={`התרגילים ברמה ${work.level}`}>
          {items.map((item, n) => <MoveRow key={`${work.level}-${item.exerciseId}`} item={item} prefer={prefer} sub={work.subs[n]} auto={work.subs[n] === suited.subs[n]} started={work.started} done={work.checks[n]} next={work.started && n === next} timer={work.timers[n]}
            onTimer={(t) => change({ ...work, timers: { ...work.timers, [n]: t } })} onSwap={() => setDialog({ swap: n })}
            onCheck={() => change({ ...work, checks: work.checks.map((c, i) => (i === n ? !c : c)) })} />)}
        </ol>
        {closing && <Notice>האימון של היום נסגר בקרוב. סיימו לפני סוף היום כדי שייספר.</Notice>}
        {work.unsaved && !busy && <Notice kind="error">עדיין לא נשמר. התחברו לאינטרנט ולחצו על ”ניסיון חוזר“.</Notice>}
        {say && nearby && <Notice kind={say.kind}>{say.text}</Notice>}
        {!stored && work.started && !member && <Notice>הדפדפן הזה לא שומר את הסימונים. השאירו את הדף פתוח עד שתסיימו.</Notice>}
        {(!work.started || !left) && <div className="action">
          {inviting ? <><button type="button" className="btn" disabled={!ready} onClick={() => askJoin(false)}>להצטרף ולשמור התקדמות</button><button type="button" className="btn quiet" disabled={!ready} onClick={start}>לנסות קודם בלי הרשמה</button></>
            : !work.started ? <button type="button" className="btn" disabled={!ready} onClick={start}>מתחילים</button>
            : <button type="button" className="btn" disabled={busy} onClick={finish}>{busy ? 'שומרים…' : work.unsaved ? 'ניסיון חוזר' : 'סיימתי את האימון'}</button>}
        </div>}
        {member && work.started && <button type="button" className="btn quiet" disabled={busy} onClick={() => setDialog('stop')}>לעצור להיום</button>}
        {!member && !invite && !work.started && <><button type="button" className="btn second" onClick={() => askJoin(false)}>התחברות</button><p className="muted center">חדשים כאן? אפשר לנסות את האימון עכשיו בלי להירשם. כדי שהוא ייספר לקבוצה, בקשו קישור הצטרפות ממי שמנהל אותה.</p></>}
        {member && !work.started && <button type="button" className="btn second" onClick={() => setDialog('rest')}>יום מנוחה</button>}
        <p className="care">התקדמו בקצב שלכם. אם כואב, עוצרים. מותר גם לנוח היום.</p>
        <WarmUp />
      </>}
      {member && totals && totals.week === 0 && totals.all > 0 && totals.streak === 0 && active && !work.started && <p className="muted center">טוב שחזרת! מה מתאים לך היום?</p>}
      <ReportProblem page="האימון של היום" />
    </main>
    {member && <Nav pid={pid} on="today" />}

    {dialog === 'zone' && <Dialog title="מתי מתחלף היום" onClose={() => setDialog(null)}>
      <p>אימון חדש נפתח בחצות לפי <strong>{zoneName(team.zone)}</strong>, השעון של הקבוצה.</p>
      <p>בטלפון הזה זה יוצא <strong>{new Date(view.resetsAt).toLocaleString('he-IL', { weekday: 'long', hour: 'numeric', minute: '2-digit' })}</strong>.</p></Dialog>}
    {dialog === 'join' && <Dialog title={invite ? `הצטרפות אל ${team.name}` : 'התחברות'} onClose={() => setDialog(null)}><JoinFlow invite={invite} signedIn={view.signedIn} pid={pid} onDone={joined} /></Dialog>}
    {dialog === 'stop' && <Dialog title="לעצור להיום" onClose={() => setDialog(null)}>
      <p>{left < work.checks.length ? 'מה שסימנתם נשמר בשתי האפשרויות, ואפשר לחזור אליו עד חצות.' : 'אפשר לחזור לאימון עד חצות.'} האימון ייספר רק אחרי שתסיימו אותו.</p>{restNote && <p>יום מנוחה: {restNote}</p>}
      <button type="button" className="btn" disabled={busy} onClick={() => act('partial', body(), (r) => { setWork({ ...work, revision: r.result.revision, base: { level: work.level, checks: work.checks, subs: work.subs } }); setSay({ kind: 'good', text: 'נשמר להמשך היום. האימון ייספר כשתסיימו אותו.' }); })}>לשמור להמשך היום</button>
      <button type="button" className="btn second" disabled={busy} onClick={() => act('rest', body(), () => {})}>לסמן יום מנוחה</button></Dialog>}
    {dialog === 'rest' && <Dialog title="לקחת יום מנוחה?" onClose={() => setDialog(null)}>
      <p>היום נחים. אפשר לחזור לאימון עד חצות.</p>{restNote && <p>{restNote}</p>}
      <button type="button" className="btn" disabled={busy} onClick={() => act('rest', {}, () => {})}>נחים היום</button><button type="button" className="btn second" onClick={() => setDialog(null)}>משאירים את האימון</button></Dialog>}
    {dialog === 'undo' && <Dialog title="להסיר את האימון מהספירה?" onClose={() => setDialog(null)}>
      <p>הוא יירד מהספירה שלך ושל הקבוצה. הרשימה תחזור, ואפשר לסיים שוב היום.</p>
      <button type="button" className="btn" onClick={() => setDialog(null)}>להשאיר את האימון</button><button type="button" className="btn second" disabled={busy} onClick={() => act('undo', {}, resume)}>להסיר מהספירה</button></Dialog>}
    {dialog === 'share' && <ShareResult title={crossed ? 'לשתף את ההישג' : 'שיתוף התוצאה שלי'} text={crossed ? `הגענו ליעד יחד! השבוע השלמנו ${workouts(goal!.done)} ב${team.name} 🎉` : `סיימתי את האתגר של היום עם ${team.name}. ${totals!.week === 1 ? 'האימון הראשון שלי השבוע!' : `כבר ${workouts(totals!.week)} השבוע!`}`} onClose={() => setDialog(null)} />}
    {dialog && typeof dialog === 'object' && 'level' in dialog && <Dialog title={`לעבור לרמה ${dialog.level}?`} onClose={() => setDialog(null)}>
      <ul className="preview-list">{challenge.snapshot!.levels[dialog.level - 1].map((i, n, l) => <li key={i.exerciseId}>{chosen(i, resolveLevel(l, prefer).subs[n]).text}</li>)}</ul><p>הרשימה תתחיל מההתחלה.</p>
      <button type="button" className="btn" onClick={() => { setWork(relevel(dialog.level)); setDialog(null); }}>לעבור לרמה {dialog.level}</button><button type="button" className="btn second" onClick={() => setDialog(null)}>להישאר ברמה {work.level}</button></Dialog>}
    {dialog && typeof dialog === 'object' && 'clash' in dialog && <Dialog title="האימון השתנה בשני מכשירים" onClose={() => setDialog(null)}>
      <p>סימנתם דברים שונים כאן ובמכשיר אחר. מה להשאיר?</p>
      {([['mine', 'מה שסימנתי כאן', 'btn'], ['theirs', 'מה שבמכשיר השני', 'btn second']] as const).map(([k, label, look]) => { const w = dialog.clash[k], l = challenge.snapshot!.levels[w.level - 1]; return <section key={k} className="card">
        <p><strong>רמה {w.level}.</strong> {exercisesDone(w.checks.filter(Boolean).length, w.checks.length)}</p>
        <ul className="rows">{l.map((i, n) => <li key={i.exerciseId}>{chosen(i, w.subs[n]).text} <span className={w.checks[n] ? 'ok' : 'muted'}>{w.checks[n] ? '✓ בוצע' : 'עוד לא'}</span></li>)}</ul>
        <button type="button" className={look} onClick={() => { setWork(w); setSay(null); setDialog(null); }}>{label}</button></section>; })}</Dialog>}
    {dialog && typeof dialog === 'object' && 'swap' in dialog && <Swap item={items[dialog.swap]} prefer={prefer} current={work.subs[dialog.swap]} onClose={() => setDialog(null)} onPick={(sub) => {
      const n = dialog.swap, { [n]: _, ...timers } = work.timers;
      if (sub !== work.subs[n]) setWork({ ...work, subs: work.subs.map((s, i) => (i === n ? sub : s)), checks: work.checks.map((c, i) => (i === n ? false : c)), timers });
      setDialog(null);
    }} />}
  </>);
}

const party = (m: NonNullable<NonNullable<TodayView['member']>['milestone']>) =>
  m.kind === 'first' ? 'האימון הראשון שלך! איזו התחלה.' : m.kind === 'back' ? 'כיף שחזרת! ממשיכים מכאן.' : `${m.all} אימונים! כל הכבוד.`;
/** "10 סקוואטים" as a large number with its name beside it. Screen readers get the plain sentence. */
function Title({ move }: { move: Move }) {
  const timed = move.counting === 'seconds', name = timed ? move.text.slice(0, move.text.lastIndexOf(',')) : move.text.replace(/^\d+ /, '').replace(/, סך הכול$/, '');
  return <><span className="sr">{move.text}</span><span className="amount" aria-hidden="true"><b>{move.target}</b>{(timed || move.counting === 'total') && <small>{timed ? 'שניות' : 'סך הכול'}</small>}</span><span aria-hidden="true">{name}</span></>;
}

function MoveRow({ item, sub, auto, prefer, started, done, next, timer, onTimer, onSwap, onCheck }: { item: Item; sub: string | null; auto: boolean; prefer: Prefer; started: boolean; done: boolean; next: boolean; timer?: Timer; onTimer: (t: Timer) => void; onSwap: () => void; onCheck: () => void }) {
  const [open, setOpen] = useState(false), move = chosen(item, sub), way = variant(move, prefer);
  // The button keeps its place in the page when a row folds, so keyboard focus stays on it.
  return (
    <li className={`move${done ? ' is-done' : ''}${next ? ' is-next' : ''}`}>
      {next && <p className="next">הבא בתור</p>}
      <div className="move-head"><h2>{done ? <><span className="ok"><Icon name="check" size={18} /> בוצע</span>{move.text}</> : <Title move={move} />}</h2>
        {!done && !next && !open && <Pose move={move} seated={way.seated} className="thumb" />}</div>
      {!done && <>
        {(next || open) && <Picture move={move} seated={way.seated} />}
        {!fits(move, prefer) && <p className="needs unfit">{auto ? 'לא מתאים להעדפה שלך, ואין לו תחליף מתאים היום.' : 'בחירה שלך. היא לא לפי ההעדפה ששמרת.'}</p>}
        {sub && <p className="muted">{auto && prefer && 'הוחלף לפי ההעדפה שלך. '}במקום: {item.text}</p>}
        {way.setup.length > 0 && <p className="needs">צריך {list(needs([move], prefer))}</p>}
        {started && move.counting === 'seconds' && <Countdown seconds={move.target} timer={timer ?? { elapsed: 0, since: null }} onChange={onTimer} />}
      </>}
      {started && <button key="mark" type="button" className={`btn mark${done ? ' quiet' : next ? '' : ' second'}`} onClick={onCheck}>{done ? 'ביטול סימון' : 'סיימתי את התרגיל'}<span className="sr">: {move.text}</span></button>}
      {!done && <><div className="row">
        <button type="button" className="btn quiet" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="how" size={20} />איך עושים?<span className="sr"> {move.text}</span></button>
        <button type="button" className="btn quiet" onClick={onSwap}><Icon name="swap" size={20} />החלפת תרגיל<span className="sr">: {item.text}</span></button>
      </div>
      {open && <HowTo move={move} />}</>}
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
function ShareResult({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  return <Dialog title={title} onClose={onClose}><p>זה בדיוק מה שישותף:</p><blockquote>{text}</blockquote>
    <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">פתיחת WhatsApp</a><Copy text={text} label="העתקת ההודעה" /></Dialog>;
}
