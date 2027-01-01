'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, words } from './api';
import { note } from './store';
import { Notice } from './ui';

interface Sent { email: string; until: number }
/** Email, then a six-digit code, without leaving the page. Survives a reload while the person checks their inbox. */
export function EmailCode({ onDone }: { onDone: (teams: { pid: string; name: string }[]) => void }) {
  const [email, setEmail] = useState(''), [sent, setSent] = useState<Sent | null>(null), [code, setCode] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [left, setLeft] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const s = note.get<Sent>('code'); if (s && s.until > Date.now() - 9 * 60_000) { setSent(s); setEmail(s.email); } }, []);
  useEffect(() => {
    if (!sent) return;
    codeRef.current?.focus();
    const t = () => setLeft(Math.max(0, Math.ceil((sent.until - Date.now()) / 1000)));
    t(); const id = setInterval(t, 1000);
    return () => clearInterval(id);
  }, [sent]);

  const ask = async () => {
    setBusy(true); setError('');
    const waiting = (s: Sent) => { setSent(s); note.set('code', s); };
    try { const r = await api('auth/code', { email }); waiting({ email: r.email, until: Date.now() + r.resendIn * 1000 }); setCode(''); } catch (e) {
      if (e instanceof ApiError && e.code === 'wait') waiting({ email: email.trim().toLowerCase(), until: Date.now() + e.extra.wait * 1000 }); // a code is already on its way
      else setError(words(e));
    }
    setBusy(false);
  };
  const verify = async (value: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try { const r = await api('auth/verify', { email: sent!.email, code: value }); note.set('code', null); onDone(r.teams); } catch (e) { setError(words(e)); setBusy(false); codeRef.current?.select(); }
  };

  if (!sent) return (
    <form onSubmit={(e) => { e.preventDefault(); ask(); }}>
      <label className="field">Your email<input type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <p className="muted">We’ll send a six-digit code. No password needed. Your team never sees your email.</p>
      {error && <Notice kind="error">{error}</Notice>}
      <button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send my code'}</button>
    </form>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); verify(code); }}>
      <p role="status">We sent a code to <strong className="wrap">{sent.email}</strong>. Keep this page open while you check.</p>
      <label className="field">Six-digit code
        <input ref={codeRef} className="code" inputMode="numeric" autoComplete="one-time-code" required value={code} aria-invalid={!!error}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6 && v !== code) verify(v); }} />
      </label>
      {error && <Notice kind="error">{error}</Notice>}
      <button className="btn" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
      <div className="row">
        <button type="button" className="btn quiet" disabled={left > 0 || busy} onClick={ask}>{left > 0 ? `New code in ${left}s` : 'Send a new code'}</button>
        <button type="button" className="btn quiet" onClick={() => { setSent(null); note.set('code', null); setError(''); }}>Change email</button>
      </div>
    </form>
  );
}

export function NameFields({ name, setName, visible, setVisible }: { name: string; setName: (v: string) => void; visible: boolean; setVisible: (v: boolean) => void }) {
  return (<>
    <label className="field">What should your team call you?<input name="nickname" autoComplete="nickname" required value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /><span>Show my nickname and scores on the team board</span></label>
    <p className="muted">If this is off, your workouts still count in the team total. Your captain can see your nickname so they can manage the team.</p>
  </>);
}

/** Joins with an invitation, or only signs in when there is none. */
export function JoinFlow({ invite, signedIn, pid, onDone }: { invite: string | null; signedIn: boolean; pid: string; onDone: () => void }) {
  const [step, setStep] = useState<'email' | 'name' | 'outside'>(signedIn ? (invite ? 'name' : 'outside') : 'email');
  const [name, setName] = useState(''), [visible, setVisible] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [tip, setTip] = useState('');
  if (step === 'email') return <EmailCode onDone={(teams) => (teams.some((t) => t.pid === pid) ? onDone() : setStep(invite ? 'name' : 'outside'))} />;
  if (step === 'outside') return <Notice>You’re signed in, but not in this team yet. Ask your captain for a join link and open it on this phone.</Notice>;
  return (
    <form onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError(''); setTip('');
      try { await api('join', { token: invite, nickname: name, visible }); onDone(); } catch (x) { setError(words(x)); if (x instanceof ApiError) setTip(x.extra.suggestion ?? ''); setBusy(false); }
    }}>
      <NameFields {...{ name, setName, visible, setVisible }} />
      {error && <Notice kind="error">{error}</Notice>}
      {tip && <button type="button" className="btn second" onClick={() => { setName(tip); setTip(''); setError(''); }}>Use “{tip}”</button>}
      <button className="btn" disabled={busy}>{busy ? 'Joining…' : 'Join team'}</button>
    </form>
  );
}
