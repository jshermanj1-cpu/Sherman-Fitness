'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, words } from './api';
import { EmailCode, NameFields } from './Join';
import { InviteLink } from './Team';
import { Copy, Notice, zoneName, ZoneSelect } from './ui';

export const SignIn = ({ next }: { next: string | null }) => <EmailCode onDone={(teams) => { location.href = next ?? (teams.length === 1 ? `/t/${teams[0].pid}` : '/'); }} />;

export function CreateTeam({ signedIn }: { signedIn: boolean }) {
  const [step, setStep] = useState<'email' | 'team'>(signedIn ? 'team' : 'email'), [made, setMade] = useState<{ pid: string; invite: { url: string } } | null>(null);
  const [name, setName] = useState(''), [visible, setVisible] = useState(false), [team, setTeam] = useState(''), [zone, setZone] = useState('Asia/Jerusalem'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { try { setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem'); } catch { /* keep the default */ } }, []);
  if (made) { const link = `${location.origin}/t/${made.pid}`; return (<>
    <h1><bdi>{team.trim()}</bdi> מוכנה</h1><p>יש לך שני קישורים, ולכל אחד תפקיד אחר.</p>
    <section className="card"><h2>1. הצטרפות לקבוצה</h2><p>שלחו אותו עכשיו לקבוצה כדי שאנשים יוכלו להצטרף.</p><InviteLink teamName={team.trim()} url={made.invite.url} /></section>
    <section className="card"><h2>2. האימון של היום</h2><p><strong>את זה כדאי לנעוץ</strong> ב-WhatsApp או לשים בתיאור הקבוצה. הוא פותח כל יום את האימון החדש.</p><p className="link-box" dir="ltr">{link}</p><Copy text={link} label="העתקת הקישור" /></section>
    <Link className="btn" href={`/t/${made.pid}`}>לאימון של היום</Link><Link className="btn quiet" href={`/t/${made.pid}/team#captain`}>הגדרת תזכורות יומיות</Link></>); }
  if (step === 'email') return <><h1>יצירת קבוצה</h1><p>קודם נאשר את המייל שלך.</p><EmailCode onDone={() => setStep('team')} /></>;
  return (<><h1>יצירת קבוצה</h1><form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try { setMade(await api('teams', { name: team, zone, nickname: name, visible })); scrollTo(0, 0); } catch (x) { setError(words(x)); setBusy(false); } }}>
    <label className="field">שם הקבוצה<input dir="auto" required value={team} onChange={(e) => setTeam(e.target.value)} /></label>
    <label className="field">אזור הזמן של הקבוצה<ZoneSelect value={zone} onChange={setZone} /></label><p className="muted">היום של הקבוצה מסתיים בחצות לפי {zoneName(zone)}. אי אפשר לשנות את זה אחר כך.</p>
    <NameFields {...{ name, setName, visible, setVisible }} />{error && <Notice kind="error">{error}</Notice>}<button className="btn" disabled={busy}>{busy ? 'יוצרים…' : 'יצירת הקבוצה'}</button></form></>);
}
export function Unsubscribe({ token }: { token: string }) {
  const [state, set] = useState(''), [error, setError] = useState('');
  return state ? <Notice kind="good">לא יישלחו אליך עוד מיילים כאלה. אפשר להפעיל אותם שוב במסך ”אני“ או ”הקבוצה“.</Notice> : <><p>להפסיק לקבל את מיילי התזכורת?</p>{error && <Notice kind="error">{error}</Notice>}<button type="button" className="btn" onClick={async () => { try { await api('unsubscribe', { token }); set('done'); } catch (e) { setError(words(e)); } }}>הפסקת המיילים</button></>;
}
