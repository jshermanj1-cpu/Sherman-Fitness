import { randomInt } from 'node:crypto';
import { now } from './clock';
import type { Db, Q } from './db';
import { LIBRARY, contentHash, mains, signature, refreshPreview, type Card, type Item } from './library';
import { selectCard, type Past } from './selection';
import { addDays, localDay, type Day } from './time';

export interface Snapshot { title: string; levels: [Item[], Item[], Item[]] }
export interface Challenge { day: Day; state: 'active' | 'rest_day' | 'withdrawn'; version: string; snapshot: Snapshot | null; preview: boolean; fallback: string | null }

export const previewMode = () => (process.env.CONTENT_MODE || (process.env.NODE_ENV === 'production' ? 'approved' : 'preview')) === 'preview';

export async function alertOperator(q: Q, kind: string, detail: string, key: string) {
  await q.query('insert into operator_alerts(kind, detail, unique_key, created_at) values ($1,$2,$3,$4) on conflict (unique_key) do nothing', [kind, detail, `${kind}:${key}`, now()]);
}

/** Cards that may be shown now. A withdrawal blocks that version and older ones; an approval covers only the exact text reviewed. */
export async function publishedCards(q: Q, library: Card[] = LIBRARY): Promise<Card[]> {
  const reviews = await q.query<{ card_id: string; version: number; content_hash: string; status: string }>('select card_id, version, content_hash, status from content_reviews');
  const withdrawn = (c: Card) => reviews.some((r) => r.status === 'withdrawn' && r.card_id === c.id && r.version >= c.version);
  const approved = new Set(reviews.filter((r) => r.status === 'approved').map((r) => `${r.card_id}/${r.version}/${r.content_hash}`));
  return library.filter((c) => !withdrawn(c) && (previewMode() || approved.has(`${c.id}/${c.version}/${contentHash(c)}`)));
}

const COLUMNS = 'day, state, version, snapshot, preview, fallback';
export async function readChallenge(q: Q, teamId: string, day: Day) {
  const [row] = await q.query<Challenge>(`select ${COLUMNS} from daily_challenges where team_id=$1 and day=$2`, [teamId, day]);
  // An unreviewed workout saved before switching existed gains the choices. A reviewed one stays exactly as approved.
  if (row?.snapshot && row.preview) row.snapshot = { ...row.snapshot, levels: row.snapshot.levels.map(refreshPreview) as Snapshot['levels'] };
  return row ?? null;
}

/** Today's saved workout, choosing it if nobody has yet. Simultaneous callers all get the first one saved. */
export async function todaysChallenge(q: Q, team: { id: string; zone: string }, library: Card[] = LIBRARY): Promise<Challenge> {
  const today = localDay(now(), team.zone);
  const saved = await readChallenge(q, team.id, today);
  if (saved?.preview && saved.state === 'active' && !previewMode()) {
    // Switching to approved-only must not leave an unreviewed workout up until midnight. Credit and streaks are kept.
    await q.query(`update daily_challenges set state='withdrawn' where team_id=$1 and day=$2 and preview`, [team.id, today]);
    return (await readChallenge(q, team.id, today))!;
  }
  if (saved) return saved;
  const history = await q.query<Past>(
    'select day, identity, signature, family, effort, mains from daily_challenges where team_id=$1 and day < $2 and day >= $3 order by day desc', [team.id, today, addDays(today, -40)]);
  const { card, fallback } = selectCard(await publishedCards(q, library), history, today, () => randomInt(2 ** 32) / 2 ** 32);
  const snapshot: Snapshot | null = card && { title: card.title, levels: card.levels };
  const inserted = await q.query(
    `insert into daily_challenges(team_id, day, state, card_id, identity, signature, family, effort, version, mains, snapshot, preview, fallback, selected_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) on conflict (team_id, day) do nothing returning day`,
    [team.id, today, card ? 'active' : 'rest_day', card?.id ?? null, card?.identity ?? null, card && signature(card), card?.family ?? null, card?.effort ?? null,
      card ? `${card.id}.${card.version}.${contentHash(card)}` : 'rest', JSON.stringify(card ? mains(card) : []), snapshot && JSON.stringify(snapshot), !!card && previewMode(), fallback, now()]);
  if (inserted.length && fallback) {
    await alertOperator(q, fallback === 'rest_day' ? 'no_workout' : 'selection_fallback', `${today}: ${fallback} for team ${team.id}`, `${team.id}:${today}`);
  }
  return (await readChallenge(q, team.id, today))!;
}

/** Emergency stop. Blocks the card everywhere, including today's saved copies. Finished workouts keep their credit. */
export async function withdrawCard(db: Db, cardId: string, reviewer: string, note: string, library: Card[] = LIBRARY) {
  const card = library.find((c) => c.id === cardId);
  return db.tx(async (q) => {
    await q.query(
      `insert into content_reviews(card_id, version, content_hash, status, reviewer, note, reviewed_at) values ($1,$2,$3,'withdrawn',$4,$5,$6)
       on conflict (card_id, version, content_hash) do update set status='withdrawn', reviewer=excluded.reviewer, note=excluded.note, reviewed_at=excluded.reviewed_at`,
      [cardId, card?.version ?? 0, card ? contentHash(card) : 'removed', reviewer, note, now()]);
    // "Today" differs by team, so close each team's own open day.
    const open = await q.query<{ team_id: string; day: Day; zone: string }>(
      `select c.team_id, c.day, t.zone from daily_challenges c join teams t on t.id=c.team_id where c.card_id=$1 and c.state='active' and c.day >= $2`, [cardId, addDays(localDay(now(), 'UTC'), -1)]);
    let closed = 0;
    for (const c of open) if (c.day === localDay(now(), c.zone)) { await q.query(`update daily_challenges set state='withdrawn' where team_id=$1 and day=$2`, [c.team_id, c.day]); closed++; }
    await alertOperator(q, 'withdrawn', `${cardId} withdrawn by ${reviewer}. ${closed} teams paused today.`, `${cardId}:${now().toISOString()}`);
    return closed;
  });
}

export async function approveCard(q: Q, cardId: string, reviewer: string, note = '', library: Card[] = LIBRARY) {
  const card = library.find((c) => c.id === cardId);
  if (!card) throw new Error(`No card called ${cardId}`);
  const earlier = await q.query(`select 1 from content_reviews where card_id=$1 and status='withdrawn' and version >= $2`, [cardId, card.version]);
  if (earlier.length) throw new Error(`${cardId} was withdrawn. Fix it, raise its version, then approve the new version.`);
  await q.query(
    `insert into content_reviews(card_id, version, content_hash, status, reviewer, note, reviewed_at) values ($1,$2,$3,'approved',$4,$5,$6)
     on conflict (card_id, version, content_hash) do update set reviewer=excluded.reviewer, note=excluded.note, reviewed_at=excluded.reviewed_at`,
    [card.id, card.version, contentHash(card), reviewer, note, now()]);
}
