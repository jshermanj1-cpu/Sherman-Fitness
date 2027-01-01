'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, words } from './api';
import { EmailCode, NameFields } from './Join';
import { InviteLink } from './Team';
import { Copy, Notice, ZoneSelect } from './ui';

export const SignIn = ({ next }: { next: string | null }) => <EmailCode onDone={(teams) => { location.href = next ?? (teams.length === 1 ? `/t/${teams[0].pid}` : '/'); }} />;

export function CreateTeam({ signedIn }: { signedIn: boolean }) {
  const [step, setStep] = useState<'email' | 'team'>(signedIn ? 'team' : 'email'), [made, setMade] = useState<{ pid: string; invite: { url: string } } | null>(null);
  const [name, setName] = useState(''), [visible, setVisible] = useState(false), [team, setTeam] = useState(''), [zone, setZone] = useState('Europe/London'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { try { setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London'); } catch { /* keep the default */ } }, []);
  if (made) { const link = `${location.origin}/t/${made.pid}`; return (<>
    <h1>{team.trim()} is ready</h1><p>You have two links. They do different jobs.</p>
    <section className="card"><h2>1. Join our team</h2><p>Send this to your group now so people can join.</p><InviteLink teamName={team.trim()} url={made.invite.url} /></section>
    <section className="card"><h2>2. Today’s workout</h2><p><strong>Pin this one</strong> in WhatsApp, or put it in the group description. It opens the new workout every day.</p><p className="link-box">{link}</p><Copy text={link} label="Copy link" /></section>
    <Link className="btn" href={`/t/${made.pid}`}>Go to today’s workout</Link><Link className="btn quiet" href={`/t/${made.pid}/team#captain`}>Set up daily reminders</Link></>); }
  if (step === 'email') return <><h1>Create a team</h1><p>First, confirm your email.</p><EmailCode onDone={() => setStep('team')} /></>;
  return (<><h1>Create a team</h1><form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try { setMade(await api('teams', { name: team, zone, nickname: name, visible })); scrollTo(0, 0); } catch (x) { setError(words(x)); setBusy(false); } }}>
    <label className="field">Team name<input required value={team} onChange={(e) => setTeam(e.target.value)} /></label>
    <label className="field">Team time zone<ZoneSelect value={zone} onChange={setZone} /></label><p className="muted">Your team’s day ends at midnight in {zone.split('/').pop()!.replace(/_/g, ' ')}. This can’t be changed later.</p>
    <NameFields {...{ name, setName, visible, setVisible }} />{error && <Notice kind="error">{error}</Notice>}<button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create team'}</button></form></>);
}
export function Unsubscribe({ token }: { token: string }) {
  const [state, set] = useState(''), [error, setError] = useState('');
  return state ? <Notice kind="good">You won’t get these emails any more. You can turn them on again under Me or Team.</Notice> : <><p>Stop getting these reminder emails?</p>{error && <Notice kind="error">{error}</Notice>}<button type="button" className="btn" onClick={async () => { try { await api('unsubscribe', { token }); set('done'); } catch (e) { setError(words(e)); } }}>Stop these emails</button></>;
}
