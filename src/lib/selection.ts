import { cardProblems, mains, signature, type Card, type Family } from './library';
import { daysBetween, type Day } from './time';

export interface Past {
  day: Day; identity: string | null; signature: string | null; family: string | null; effort: string | null; mains: string[];
}
export interface Choice { card: Card | null; fallback: string | null }

/**
 * Picks one whole card for `today`. `history` holds this team's earlier days in any order.
 * `pool` must already contain only content that may be shown.
 */
export function selectCard(pool: Card[], history: Past[], today: Day, random: () => number): Choice {
  const ages = new Map(history.map((p) => [p, daysBetween(p.day, today)]));
  const ago = (p: Past) => ages.get(p)!;
  const at = (n: number) => history.find((p) => ago(p) === n);
  const yesterday = at(1);
  const hard = (p?: Past) => !!p && p.effort !== null && p.effort !== 'gentle';
  const needGentle = hard(yesterday) && hard(at(2));

  const allowed = pool.filter((card) => {
    if (cardProblems(card).length) return false;
    if (needGentle && card.effort !== 'gentle') return false;
    if (yesterday?.family === card.family) return false;
    if (yesterday && mains(card).some((m, level) => yesterday.mains[level] === m)) return false;
    const rule = card.spacing;
    if (rule && history.some((p) => ago(p) > 0 && ago(p) <= rule.days && rule.families.includes(p.family as Family))) return false;
    return true;
  });

  const seenWithin = (card: Card, days: number) => {
    const sig = signature(card);
    return history.some((p) => ago(p) > 0 && ago(p) <= days && (p.identity === card.identity || p.signature === sig));
  };
  const draw = (cards: Card[]) => {
    const weights = cards.map((card) => (seenWithin(card, 30) ? 1 : 2));
    let r = random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < cards.length; i++) if ((r -= weights[i]) < 0) return cards[i];
    return cards[cards.length - 1];
  };

  const main = allowed.filter((card) => !card.reserve);
  for (const window of [14, 7, 1]) {
    const cards = main.filter((card) => !seenWithin(card, window));
    if (cards.length) return { card: draw(cards), fallback: window === 14 ? null : `repeat_window_${window}` };
  }
  const reserve = allowed.filter((card) => card.reserve && !seenWithin(card, 1));
  if (reserve.length) return { card: draw(reserve), fallback: 'reserve' };
  return { card: null, fallback: 'rest_day' };
}
