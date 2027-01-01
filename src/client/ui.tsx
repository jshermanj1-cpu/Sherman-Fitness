'use client';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { copyText } from './api';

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
  return <nav className="nav" aria-label="ראשי"><ul>{items.map(([id, label, path]) => <li key={id}><Link href={`/t/${pid}${path}`} prefetch={false} aria-current={on === id ? 'page' : undefined}>{label}</Link></li>)}</ul></nav>;
}
export const LEVELS = { 1: 'קצר', 2: 'רגיל', 3: 'מורחב' } as const;
/** Shown Sunday first. The number is the stored weekday, where Monday is 1. */
export const DAYS = [[7, 'ראשון'], [1, 'שני'], [2, 'שלישי'], [3, 'רביעי'], [4, 'חמישי'], [5, 'שישי'], [6, 'שבת']] as const;
/** Hebrew has its own forms for one and two. */
const counted = (one: string, two: string, many: string) => (n: number) => (n === 1 ? one : n === 2 ? two : `${n} ${many}`);
export const workouts = counted('אימון אחד', 'שני אימונים', 'אימונים');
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
export function ReminderForm({ initial, purpose, onSave }: { initial: { enabled: boolean; days: number[]; time: string; zone: string }; purpose: 'captain' | 'personal'; onSave: (r: object) => Promise<string | null> }) {
  const [r, set] = useState(initial), [busy, setBusy] = useState(false), [said, say] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = (x: Partial<typeof r>) => { set({ ...r, ...x }); say(null); };
  return (
    <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const problem = await onSave({ ...r, purpose }); setBusy(false); say(problem ? { ok: false, text: problem } : { ok: true, text: r.enabled ? 'נשמר. המיילים יתחילו במועד הבא שבחרתם.' : 'נשמר. המיילים כבויים.' }); }}>
      <label className="check"><input type="checkbox" checked={r.enabled} onChange={(e) => edit({ enabled: e.target.checked })} /><span>{purpose === 'captain' ? 'שלחו לי מייל כשמגיע הזמן לשתף' : 'תזכורת במייל'}</span></label>
      {r.enabled && <>
        <fieldset className="days"><legend>ימים</legend>{DAYS.map(([n, d]) => <label key={d}><input type="checkbox" checked={r.days.includes(n)} onChange={(e) => edit({ days: e.target.checked ? [...r.days, n] : r.days.filter((x) => x !== n) })} /><span>{d}</span></label>)}</fieldset>
        <label className="field">שעה<input type="time" dir="ltr" required value={r.time} onChange={(e) => edit({ time: e.target.value })} /></label>
        {purpose === 'captain' ? <p className="muted">לפי {zoneName(r.zone)}, השעון של הקבוצה</p> : <label className="field">אזור זמן<ZoneSelect value={r.zone} onChange={(zone) => edit({ zone })} /></label>}
      </>}
      <button className="btn second" disabled={busy}>{busy ? 'שומרים…' : 'שמירת תזכורות'}</button>
      {said && <Notice kind={said.ok ? 'good' : 'error'}>{said.text}</Notice>}
    </form>
  );
}
