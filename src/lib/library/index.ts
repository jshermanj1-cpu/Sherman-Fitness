import { createHash } from 'node:crypto';
import { CARD_SOURCES, type CardSource } from './cards';
import { EXERCISES } from './exercises';
import { OTHERS } from './others';
import { artOf } from './pictures';
import type { Card, Exercise, Item, Move } from './types';
export * from './types';
export { EXERCISES };

const describe = (e: Exercise, n: number) => (e.counting === 'seconds' ? `${e.verb}, ${n} שניות` : `${n} ${e.name}`);

function move(id: string, target: number): Move {
  const e = EXERCISES[id];
  if (!e) throw new Error(`Unknown exercise ${id}`);
  return { exerciseId: id, text: describe(e, target), target, counting: e.counting, setup: e.setup, seated: !!e.seated, steps: e.steps, oneRep: e.oneRep, art: artOf(id) };
}

/** Alternating moves need an even count; everything else rounds to a whole number of at least 2. */
function easierTarget(from: Exercise, to: Exercise, target: number, ratio: number) {
  let n = target * ratio;
  if (from.counting === 'seconds' && to.counting !== 'seconds') throw new Error(`${from.id} → ${to.id} needs a fixed target`);
  if (from.counting === 'total' && to.counting === 'each side') n /= 2;
  n = Math.max(2, Math.round(n));
  return to.counting === 'total' && n % 2 ? n + 1 : n;
}

function item(id: string, target: number): Item {
  const e = EXERCISES[id];
  return {
    ...move(id, target),
    alternatives: e.easier.map((a) => move(a.id, a.target ?? easierTarget(e, EXERCISES[a.id], target, a.ratio ?? 1))),
  };
}

/** Other exercises that can take a line's place, leaving out anything already in the same list. */
function others(id: string, target: number, level: string[]): Move[] {
  const [typical, ids] = OTHERS[id];
  return ids.filter((o) => !level.includes(o)).map((o) => {
    const { counting } = EXERCISES[o], step = counting === 'seconds' ? 5 : counting === 'total' ? 2 : 1;
    return move(o, Math.max(step === 5 ? 10 : 2, Math.round((target / typical) * OTHERS[o][0] / step) * step));
  });
}
/** Adds the other exercises to a list that was saved without them. */
export const withOthers = (level: Item[]): Item[] =>
  level.map((i) => (i.others || !OTHERS[i.exerciseId] ? i : { ...i, others: others(i.exerciseId, i.target, level.map((x) => x.exerciseId)) }));
/** Brings an unreviewed saved list up to date: its other exercises, what can be done sitting, and its pictures. */
export const refreshPreview = (level: Item[]): Item[] => {
  const now = <T extends Move>(m: T): T => (EXERCISES[m.exerciseId] ? { ...m, seated: !!EXERCISES[m.exerciseId].seated, art: artOf(m.exerciseId) } : m);
  // Choices saved earlier stay, because someone may have picked one. Newer choices are added after them.
  const added = withOthers(level.map((i) => ({ ...i, others: undefined })));
  return level.map((i, n) => {
    const old = i.others ?? [], known = new Set([...i.alternatives, ...old].map((m) => m.exerciseId));
    return { ...now(i), alternatives: i.alternatives.map(now), others: [...old.map(now), ...(added[n].others ?? []).filter((m) => !known.has(m.exerciseId))] };
  });
};
/** The exercise a person switched to, or undefined if the line doesn't offer it. */
export const swapFor = (i: Item, id: string | null | undefined) => [...i.alternatives, ...(i.others ?? [])].find((a) => a.exerciseId === id);

export const buildCard = (s: CardSource): Card => ({
  id: s.id, identity: s.identity ?? s.id, version: s.version, title: s.title, family: s.family, effort: s.effort,
  reserve: !!s.reserve, spacing: s.spacing, levels: s.levels.map((l) => withOthers(l.map(([id, n]) => item(id, n)))) as Card['levels'],
});

/** Every count is written out here, before review. The daily selection only ever picks whole cards. */
export const LIBRARY: Card[] = CARD_SOURCES.map(buildCard);

/** Changes whenever anything a reviewer would see changes, pictures included, so an approval can't outlive an edit. */
export const contentHash = (card: Card) => createHash('sha256').update(JSON.stringify(card)).digest('hex').slice(0, 16);

/** Cards never change once built, so derived facts are worked out once each. */
function once<T>(fn: (card: Card) => T) {
  const seen = new WeakMap<Card, T>();
  return (card: Card): T => {
    if (!seen.has(card)) seen.set(card, fn(card));
    return seen.get(card)!;
  };
}

/** Same exercises and counts in any order, under any title, is the same workout. */
export const signature = once((card) =>
  card.levels.map((l) => l.map((i) => `${i.exerciseId}:${i.target}`).sort().join(',')).join('|'));

/** Main exercise at Levels 1, 2 and 3. */
export const mains = once((card) => card.levels.map((l) => l[0].exerciseId));

/** Problems that make a card unusable regardless of approval. */
export const cardProblems = once((card): string[] => {
  const out: string[] = [];
  if (card.levels.length !== 3) out.push('needs three levels');
  card.levels.forEach((level, n) => {
    if (!level.length || level.length > 3) out.push(`level ${n + 1} needs 1 to 3 exercises`);
    for (const i of level) {
      if (!(i.target > 0)) out.push(`${i.exerciseId} has no target`);
      if (!i.alternatives.length) out.push(`${i.exerciseId} has no easier option`);
      if (i.setup.includes('floor') && !i.alternatives.some((a) => !a.setup.includes('floor'))) out.push(`${i.exerciseId} has no option off the floor`);
      if ((i.others?.length ?? 0) < 2) out.push(`${i.exerciseId} has too few other exercises`);
      const offered = [...i.alternatives, ...(i.others ?? [])];
      if (new Set(offered.map((a) => a.exerciseId)).size !== offered.length) out.push(`${i.exerciseId} offers the same exercise twice`);
      if ([i, ...offered].some((m) => m.counting === 'total' && m.target % 2)) out.push(`${i.exerciseId} has an odd total for an alternating move`);
      if (![i, ...offered].some((m) => m.seated)) out.push(`${i.exerciseId} has no seated option`);
      if (offered.some((a) => a.exerciseId === i.exerciseId)) out.push(`${i.exerciseId} offers itself`);
    }
  });
  return out;
});
