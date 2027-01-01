import { mains, signature, type Card } from './library';
import { selectCard, type Past } from './selection';
import { addDays } from './time';

/** Small seeded generator so a simulation can be repeated exactly. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(pool: Card[], seed: number, days = 365) {
  const random = seeded(seed), history: Past[] = [], picks: { day: string; card: Card | null; fallback: string | null }[] = [];
  let day = '2027-01-01';
  for (let i = 0; i < days; i++, day = addDays(day, 1)) {
    const { card, fallback } = selectCard(pool, history, day, random);
    picks.push({ day, card, fallback });
    history.unshift({ day, identity: card?.identity ?? null, signature: card && signature(card), family: card?.family ?? null, effort: card?.effort ?? null, mains: card ? mains(card) : [] });
    history.length = Math.min(history.length, 40);
  }
  const report = { seed, days, distinct: new Set(picks.map((p) => p.card?.id)).size, gentle: 0, fallbacks: 0, reserve: 0, restDays: 0, sameMain: [0, 0, 0], sameFamily: 0, hardRun3: 0, repeat14: 0, shortestRepeat: Infinity };
  const last = new Map<string, number>();
  picks.forEach((p, i) => {
    if (p.fallback === 'reserve') report.reserve++; else if (p.fallback === 'rest_day') report.restDays++; else if (p.fallback) report.fallbacks++;
    if (!p.card) return;
    if (p.card.effort === 'gentle') report.gentle++;
    const prev = last.get(p.card.identity);
    if (prev !== undefined) { report.shortestRepeat = Math.min(report.shortestRepeat, i - prev); if (i - prev <= 14) report.repeat14++; }
    last.set(p.card.identity, i);
    const y = picks[i - 1]?.card;
    if (y) { mains(p.card).forEach((m, l) => { if (mains(y)[l] === m) report.sameMain[l]++; }); if (y.family === p.card.family) report.sameFamily++; }
    if (i > 1 && [0, 1, 2].every((n) => picks[i - n].card?.effort === 'moderate')) report.hardRun3++;
  });
  return { picks, report };
}
