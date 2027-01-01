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
      <div className="dialog-head"><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><button type="button" className="btn quiet small" onClick={onClose}>Close</button></div>
      {children}
    </dialog>
  );
}
export const Notice = ({ kind = 'info', children }: { kind?: 'info' | 'error' | 'good'; children: ReactNode }) =>
  <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;

export function Copy({ text, label, onCopied, className = 'btn second' }: { text: string; label: string; onCopied?: () => void; className?: string }) {
  const [state, set] = useState<'' | 'yes' | 'no'>('');
  return (<>
    <button type="button" className={className} onClick={async () => { const ok = await copyText(text); set(ok ? 'yes' : 'no'); if (ok) { onCopied?.(); setTimeout(() => set(''), 4000); } }}>{state === 'yes' ? '✓ Copied' : label}</button>
    <span className="sr" role="status">{state === 'yes' ? 'Copied' : ''}</span>
    {state === 'no' && <label className="field">Press and hold to copy<textarea readOnly rows={3} value={text} onFocus={(e) => e.target.select()} /></label>}
  </>);
}

export function Nav({ pid, on }: { pid: string; on: 'today' | 'team' | 'progress' | 'me' }) {
  const items = [['today', 'Today', ''], ['team', 'Team', '/team'], ['progress', 'Progress', '/progress'], ['me', 'Me', '/me']] as const;
  return <nav className="nav" aria-label="Main"><ul>{items.map(([id, label, path]) => <li key={id}><Link href={`/t/${pid}${path}`} prefetch={false} aria-current={on === id ? 'page' : undefined}>{label}</Link></li>)}</ul></nav>;
}
export const LEVELS = { 1: 'Short', 2: 'Standard', 3: 'Extra' } as const;
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function ZoneSelect({ value, onChange }: { value: string; onChange: (z: string) => void }) {
  const [zones, set] = useState<string[]>([]);
  useEffect(() => { try { set(Intl.supportedValuesOf('timeZone')); } catch { /* the current value still works */ } }, []);
  const all = value && !zones.includes(value) ? [value, ...zones] : zones;
  return <select value={value} onChange={(e) => onChange(e.target.value)}>{all.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>;
}
export function ReminderForm({ initial, purpose, onSave }: { initial: { enabled: boolean; days: number[]; time: string; zone: string }; purpose: 'captain' | 'personal'; onSave: (r: object) => Promise<string | null> }) {
  const [r, set] = useState(initial), [busy, setBusy] = useState(false), [said, say] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = (x: Partial<typeof r>) => { set({ ...r, ...x }); say(null); };
  return (
    <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const problem = await onSave({ ...r, purpose }); setBusy(false); say(problem ? { ok: false, text: problem } : { ok: true, text: r.enabled ? 'Saved. Emails start at the next time you chose.' : 'Saved. Emails are off.' }); }}>
      <label className="check"><input type="checkbox" checked={r.enabled} onChange={(e) => edit({ enabled: e.target.checked })} /><span>{purpose === 'captain' ? 'Email me when it’s time to share' : 'Remind me by email'}</span></label>
      {r.enabled && <>
        <fieldset className="days"><legend>Days</legend>{DAYS.map((d, i) => <label key={d}><input type="checkbox" checked={r.days.includes(i + 1)} onChange={(e) => edit({ days: e.target.checked ? [...r.days, i + 1] : r.days.filter((x) => x !== i + 1) })} /><span>{d}</span></label>)}</fieldset>
        <label className="field">Time<input type="time" required value={r.time} onChange={(e) => edit({ time: e.target.value })} /></label>
        {purpose === 'captain' ? <p className="muted">Team time: {r.zone.replace(/_/g, ' ')}</p> : <label className="field">Time zone<ZoneSelect value={r.zone} onChange={(zone) => edit({ zone })} /></label>}
      </>}
      <button className="btn second" disabled={busy}>{busy ? 'Saving…' : 'Save reminders'}</button>
      {said && <Notice kind={said.ok ? 'good' : 'error'}>{said.text}</Notice>}
    </form>
  );
}
