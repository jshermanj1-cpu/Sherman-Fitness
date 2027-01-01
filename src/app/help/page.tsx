import Link from 'next/link';
import { WarmUp } from '@/client/Today';
export default () => <main className="page"><h1>Help</h1>
  <h2>Doing a workout</h2><p>Open your team’s link, pick a level and tap Start workout. Check off each exercise, then tap Finish workout. “How to” shows the steps. “Easier option” swaps in something gentler for the same credit.</p>
  <h2>Staying safe</h2><p>Go at your own pace. Stop if you feel pain. You can rest any day. If you’re not sure an exercise is right for you, talk to a health professional first.</p><WarmUp />
  <h2>Signing in</h2><p>We email you a six-digit code. There’s no password. To use another phone, open the same link, tap Sign in and use the same email.</p>
  <h2>Who sees what</h2><p>Your scores are private unless you choose to show them. Your captain sees your nickname, but never your level, your exercises or your email.</p>
  <h2>Joining a team</h2><p>Ask your captain for a join link. The everyday workout link doesn’t add anyone to the team.</p><Link className="btn second" href="/">Back</Link></main>;
