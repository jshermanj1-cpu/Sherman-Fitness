'use client';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { SLOTS, slotFor } from '@/lib/slots';
import { copyText } from './api';
import { Icon } from './Icon';

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const d = ref.current!, before = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    return () => { d.close(); before?.focus?.(); };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="dialog-head"><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><button type="button" className="btn quiet small" onClick={onClose}>סגירה</button></div>
      {children}
    </dialog>
  );
}
export const Notice = ({ kind = 'info', children }: { kind?: 'info' | 'error' | 'good'; children: ReactNode }) =>
  <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;

export function Copy({ text, label, onCopied, className = 'btn second' }: { text: string; label: string; onCopied?: () => void; className?: string }) {
  const [state, set] = useState<'' | 'yes' | 'no'>('');
  return (<>
    <button type="button" className={className} onClick={async () => { const ok = await copyText(text); set(ok ? 'yes' : 'no'); if (ok) { onCopied?.(); setTimeout(() => set(''), 4000); } }}>{state === 'yes' ? '✓ הועתק' : label}</button>
    <span className="sr" role="status">{state === 'yes' ? 'הועתק' : ''}</span>
    {state === 'no' && <label className="field">לחצו לחיצה ארוכה כדי להעתיק<textarea dir="auto" readOnly rows={3} value={text} onFocus={(e) => e.target.select()} /></label>}
  </>);
}

export function Nav({ pid, on }: { pid: string; on: 'today' | 'team' | 'progress' | 'me' }) {
  const items = [['today', 'היום', ''], ['team', 'הקבוצה', '/team'], ['progress', 'ההתקדמות', '/progress'], ['me', 'אני', '/me']] as const;
  return <nav className="nav" aria-label="ראשי"><ul>{items.map(([id, label, path]) => <li key={id}><Link href={`/t/${pid}${path}`} prefetch={false} aria-current={on === id ? 'page' : undefined}><Icon name={id} />{label}</Link></li>)}</ul></nav>;
}
/** What a tester sends with a problem. Names the screen, never the address, because join links must stay private. */
function problemText(page: string) {
  const u = navigator.userAgent, has = (r: RegExp) => r.test(u);
  const phone = has(/iPhone/) ? 'iPhone' : has(/iPad/) ? 'iPad' : has(/Android/) ? 'Android' : 'מחשב';
  const browser = has(/WhatsApp/) ? 'WhatsApp' : has(/SamsungBrowser/) ? 'Samsung Internet' : has(/Edg/) ? 'Edge' : has(/FxiOS|Firefox/) ? 'Firefox' : has(/CriOS|Chrome/) ? 'Chrome' : has(/Safari/) ? 'Safari' : 'אחר';
  return `מצאתי בעיה באתר האימון היומי\nמסך: ${page}\nמכשיר: ${phone}, ${browser}, ${innerWidth}×${innerHeight}\n\nמה קרה: `;
}
export function ReportProblem({ page }: { page: string }) {
  const [text, set] = useState<string | null>(null);
  return (<>
    <button type="button" className="btn quiet report" onClick={() => set(problemText(page))}>מצאתי בעיה</button>
    {text !== null && <Dialog title="מצאתי בעיה" onClose={() => set(null)}>
      <p>כתבו מה קרה, ושלחו למי שמנהל את הקבוצה. אפשר לצרף ב-WhatsApp גם צילום מסך.</p>
      <label className="field">ההודעה<textarea dir="auto" rows={7} value={text} onChange={(e) => set(e.target.value)} /></label>
      <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">פתיחת WhatsApp</a><Copy text={text} label="העתקת ההודעה" /></Dialog>}
  </>);
}
export const LEVELS = { 1: 'קצר', 2: 'רגיל', 3: 'מורחב' } as const;
/** Shown Sunday first. The number is the stored weekday, where Monday is 1. */
export const DAYS = [[7, 'ראשון'], [1, 'שני'], [2, 'שלישי'], [3, 'רביעי'], [4, 'חמישי'], [5, 'שישי'], [6, 'שבת']] as const;
/** Hebrew has its own forms for one and two. */
const counted = (one: string, two: string, many: string) => (n: number) => (n === 1 ? one : n === 2 ? two : `${n} ${many}`);
export const workouts = counted('אימון אחד', 'שני אימונים', 'אימונים');
export const workoutsLeft = (n: number) => (n === 1 ? 'נשאר עוד אימון אחד' : `נשארו עוד ${workouts(n)}`);
export const exercisesLeft = (n: number) => (n === 1 ? 'נשאר עוד תרגיל אחד' : `נשארו עוד ${exercises(n)}`);
export const exercisesDone = (n: number, of: number) => (n === 1 ? `הושלם תרגיל אחד מתוך ${of}` : `הושלמו ${n ? exercises(n) : '0 תרגילים'} מתוך ${of}`);
export const days = counted('יום אחד', 'יומיים', 'ימים');
export const exercises = counted('תרגיל אחד', 'שני תרגילים', 'תרגילים');
/** “שעון ישראל” for Asia/Jerusalem, or the plain name where the browser has nothing better. */
export function zoneName(zone: string) {
  try { return new Intl.DateTimeFormat('he-IL', { timeZone: zone, timeZoneName: 'longGeneric' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? zone; } catch { return zone; }
}

export function ZoneSelect({ value, onChange }: { value: string; onChange: (z: string) => void }) {
  const [zones, set] = useState<string[]>([]);
  useEffect(() => { try { set(Intl.supportedValuesOf('timeZone')); } catch { /* the current value still works */ } }, []);
  const all = value && !zones.includes(value) ? [value, ...zones] : zones;
  return <select dir="ltr" value={value} onChange={(e) => onChange(e.target.value)}>{all.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>;
}
type Kept = { enabled: boolean; days: number[]; time: string; zone: string; early?: boolean };
export function ReminderForm({ initial, purpose, onSave }: { initial: Kept; purpose: 'captain' | 'personal'; onSave: (r: object) => Promise<Kept | string> }) {
  const slot = slotFor(initial.time), moved = slot !== initial.time;
  const [r, set] = useState({ ...initial, time: slot }), [busy, setBusy] = useState(false), [said, say] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = (x: Partial<typeof r>) => { set({ ...r, ...x, ...('time' in x || 'zone' in x ? { early: false } : {}) }); say(null); };
  return (
    <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const saved = await onSave({ ...r, purpose }); setBusy(false); if (typeof saved !== 'string') set({ ...r, early: saved.early }); say(typeof saved === 'string' ? { ok: false, text: saved } : { ok: true, text: r.enabled ? 'נשמר. המיילים יתחילו במועד הבא שבחרתם.' : 'נשמר. המיילים כבויים.' }); }}>
      <label className="check"><input type="checkbox" checked={r.enabled} onChange={(e) => edit({ enabled: e.target.checked })} /><span>{purpose === 'captain' ? 'שלחו לי מייל כשמגיע הזמן לשתף' : 'תזכורת במייל'}</span></label>
      {r.enabled && <>
        <fieldset className="days"><legend>ימים</legend>{DAYS.map(([n, d]) => <label key={d}><input type="checkbox" checked={r.days.includes(n)} onChange={(e) => edit({ days: e.target.checked ? [...r.days, n] : r.days.filter((x) => x !== n) })} /><span>{d}</span></label>)}</fieldset>
        <label className="field">שעה<select dir="ltr" value={r.time} onChange={(e) => edit({ time: e.target.value })}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</select></label>
        {moved && <p className="muted">השעה ששמרתם, <bdi>{initial.time}</bdi>, הותאמה ל-<bdi>{slot}</bdi>. לחצו על שמירה כדי לאשר.</p>}
        <p className="muted">המייל יוצא בשעה הזו או עד כחצי שעה אחריה.</p>
        {r.early && <Notice>בחלק מהשנה השעה הזו קרובה מאוד לחצות של הקבוצה. בימים האלה המייל יישלח עד שעה מוקדם יותר, כדי שלא יתפספס.</Notice>}
        {purpose === 'captain' ? <p className="muted">לפי {zoneName(r.zone)}, השעון של הקבוצה</p> : <label className="field">אזור זמן<ZoneSelect value={r.zone} onChange={(zone) => edit({ zone })} /></label>}
      </>}
      <button className="btn second" disabled={busy}>{busy ? 'שומרים…' : 'שמירת תזכורות'}</button>
      {said && <Notice kind={said.ok ? 'good' : 'error'}>{said.text}</Notice>}
    </form>
  );
}
