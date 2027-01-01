import { describe, expect, it } from 'vitest';
import { buildCard, EXERCISES, LIBRARY, cardProblems, contentHash, mains, signature, swapFor, type Card } from '@/lib/library';
import { CARD_SOURCES } from '@/lib/library/cards';
import { frames, PICTURES, PROPS, savedFrames } from '@/lib/library/pictures';
import { fits, resolveLevel, variant } from '@/lib/library/prefer';
import { selectCard, type Past } from '@/lib/selection';
import { seeded, simulate } from '@/lib/simulate';
import { addDays } from '@/lib/time';

const past = (card: Card, day: string, more: Partial<Past> = {}): Past => ({ day, identity: card.identity, signature: signature(card), family: card.family, effort: card.effort, mains: mains(card), ...more });
const today = '2027-03-08';
const ago = (n: number) => addDays(today, -n);
const main = LIBRARY.filter((c) => !c.reserve);

describe('library', () => {
  it('has a picture for every exercise', () => {
    expect(Object.keys(EXERCISES).filter((id) => [false, true].some((seated) => !frames(id, seated).length || frames(id, seated).flat().some((s) => /NaN|undefined/.test(s.d))))).toEqual([]);
  });
  it('hides a picture that changed after a workout was saved, and asks for a new review', () => {
    const saved = JSON.parse(JSON.stringify(LIBRARY.find((c) => c.id === 'mobility')!.levels[0][0])), hash = contentHash(buildCard(CARD_SOURCES.find((c) => c.id === 'mobility')!));
    expect(savedFrames(saved, false)).toHaveLength(2); expect(savedFrames(saved, true)).toHaveLength(2);
    const expectHidden = () => { expect(savedFrames(saved, false)).toEqual([]); expect(savedFrames(saved, true)).toEqual([]); expect(contentHash(buildCard(CARD_SOURCES.find((c) => c.id === 'mobility')!))).not.toBe(hash); };
    const pose = PICTURES['shoulder-roll'].poses[0], hip = pose.hip;
    pose.hip = [1, 1]; try { expectHidden(); } finally { pose.hip = hip; }
    const chair = PROPS['seat-front']; PROPS['seat-front'] = 'M0 0'; try { expectHidden(); } finally { PROPS['seat-front'] = chair; } // only the sitting version uses it
    expect(savedFrames(saved, true)).toHaveLength(2);
    expect(savedFrames({ exerciseId: 'shoulder-roll' }, false)).toEqual([]); // saved before pictures existed
  });
  it('suits every preference at every level without repeating an exercise', () => {
    for (const p of ['no_floor', 'seated'] as const) for (const c of LIBRARY) c.levels.forEach((l, n) => {
      const { subs, missing } = resolveLevel(l, p), moves = l.map((i, k) => swapFor(i, subs[k]) ?? i);
      expect(missing, `${p} ${c.id} ${n + 1}`).toEqual([]); expect(moves.every((m) => fits(m, p))).toBe(true);
      expect(new Set(moves.map((m) => m.exerciseId)).size, `${p} ${c.id} ${n + 1}: ${moves.map((m) => m.exerciseId)}`).toBe(l.length);
    });
    for (const l of LIBRARY.flatMap((c) => c.levels)) expect(resolveLevel(l, null)).toEqual({ subs: l.map(() => null), missing: [] });
  });
  it('says so when nothing fits, and repeats an exercise only when there is no other way', () => {
    const [line] = LIBRARY.find((c) => c.id === 'wall-work')!.levels[1].slice(1), bare = { ...line, seated: false, alternatives: [], others: [] };
    expect(resolveLevel([bare], 'seated')).toEqual({ subs: [null], missing: [0] }); expect(resolveLevel([bare], null).missing).toEqual([]);
    const only = { ...bare, alternatives: line.alternatives };
    expect(resolveLevel([only, { ...only, exerciseId: 'other' }], 'seated')).toEqual({ subs: ['blade-squeeze', 'blade-squeeze'], missing: [] });
  });
  it('shows the same picture and equipment for a move wherever it appears', () => {
    const roll = LIBRARY.flatMap((c) => c.levels.flat()).find((i) => i.exerciseId === 'shoulder-roll')!, squat = LIBRARY.flatMap((c) => c.levels.flat()).find((i) => i.exerciseId === 'squat')!;
    expect(variant(roll, null)).toEqual({ seated: false, setup: [] }); expect(variant(roll, 'seated')).toEqual({ seated: true, setup: ['chair'] });
    expect(JSON.stringify(savedFrames(roll, true))).not.toBe(JSON.stringify(savedFrames(roll, false)));
    expect(variant(squat, 'seated')).toEqual({ seated: false, setup: [] }); expect(fits(squat, 'seated')).toBe(false); // a manual choice against the preference, which the screen labels
  });
  it('has enough complete cards, and every line has an easier option off the floor and other exercises to switch to', () => {
    expect(main.length).toBeGreaterThanOrEqual(30);
    expect(main.filter((c) => c.effort === 'gentle').length).toBeGreaterThanOrEqual(10);
    expect(new Set(LIBRARY.map(signature)).size).toBe(LIBRARY.length);
    expect(new Set(LIBRARY.map((c) => c.id)).size).toBe(LIBRARY.length);
    expect(LIBRARY.flatMap((c) => cardProblems(c).map((p) => `${c.id}: ${p}`))).toEqual([]);
  });
  it('matches the exact counts in the brief', () => {
    const text = (id: string) => LIBRARY.find((c) => c.id === id)!.levels.map((l) => l.map((i) => i.text).join(' + '));
    expect(text('push-squat')).toEqual(['10 שכיבות סמיכה', '15 שכיבות סמיכה + 10 סקוואטים', '20 שכיבות סמיכה + 15 סקוואטים + 10 כפיפות בטן']);
    expect(text('easy-steps')).toEqual(['צעידה במקום, 30 שניות', 'צעידה במקום, 45 שניות + 10 צעדי צד, סך הכול', 'צעידה במקום, 60 שניות + 16 צעדי צד, סך הכול + 10 נגיעות עקב, סך הכול']);
  });
  it('is fully in Hebrew', () => {
    const all = LIBRARY.flatMap((c) => [c.title, ...c.levels.flat().flatMap((i) => [i, ...i.alternatives, ...i.others!]).flatMap((m) => [m.text, m.oneRep, ...m.steps])]);
    expect(all.filter((t) => /[A-Za-z]/.test(t) || !/[א-ת]/.test(t))).toEqual([]);
  });
  it('changes its fingerprint when a count changes', () => {
    const copy = structuredClone(LIBRARY[0]); copy.levels[0][0].target++;
    expect(contentHash(copy)).not.toBe(contentHash(LIBRARY[0]));
  });
});

describe('daily selection', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keeps every rule for a simulated year (seed %i)', (seed) => {
    const { report, picks } = simulate(LIBRARY, seed);
    expect(report).toMatchObject({ sameMain: [0, 0, 0], sameFamily: 0, hardRun3: 0, repeat14: 0, restDays: 0, reserve: 0 });
    expect(picks.every((p) => LIBRARY.includes(p.card!))).toBe(true);
    expect(report.distinct).toBe(main.length);
  });
  it('treats a renamed, reordered copy as the same workout', () => {
    const copy = structuredClone(main[0]); copy.id = copy.identity = 'new-name'; copy.title = 'Brand new'; copy.levels.forEach((l) => l.reverse());
    expect(selectCard([copy], [past(main[0], ago(10))], today, () => 0).fallback).toBe('repeat_window_7');
  });
  it('shortens the repeat window in steps, then uses reserve, then rests', () => {
    const [a] = main;
    expect(selectCard([a], [past(a, ago(15))], today, () => 0).fallback).toBe(null);
    expect(selectCard([a], [past(a, ago(14))], today, () => 0).fallback).toBe('repeat_window_7');
    expect(selectCard([a], [past(a, ago(7))], today, () => 0).fallback).toBe('repeat_window_1');
    const reserve = LIBRARY.find((c) => c.reserve && c.family !== a.family)!;
    expect(selectCard([a, reserve], [past(a, ago(1))], today, () => 0)).toEqual({ card: reserve, fallback: 'reserve' });
    expect(selectCard([a], [past(a, ago(1))], today, () => 0)).toEqual({ card: null, fallback: 'rest_day' });
  });
  it('requires gentle after two harder days, and a rest day resets that', () => {
    const hard = main.filter((c) => c.effort === 'moderate'), days = [past(hard[0], ago(1)), past(hard[1], ago(2))];
    for (let i = 0; i < 50; i++) expect(selectCard(LIBRARY, days, today, seeded(i)).card!.effort).toBe('gentle');
    const rest: Past = { day: ago(1), identity: null, signature: null, family: null, effort: null, mains: [] };
    expect(selectCard(hard, [rest, past(hard[1], ago(2)), past(hard[2], ago(3))], today, () => 0).card).not.toBeNull();
  });
  it('respects a reviewer’s extra spacing rule', () => {
    const a = structuredClone(main.find((c) => c.family === 'core')!); a.spacing = { families: ['push'], days: 2 };
    const push = main.find((c) => c.family === 'push')!;
    expect(selectCard([a], [past(push, ago(2))], today, () => 0).card).toBeNull();
    expect(selectCard([a], [past(push, ago(3))], today, () => 0).card).toBe(a);
  });
  it('gives double weight to cards unseen for 30 days', () => {
    const [a, b] = main.filter((c) => c.effort === 'gentle' && c.family === 'calf'), random = seeded(9);
    let older = 0;
    for (let i = 0; i < 6000; i++) if (selectCard([a, b], [past(a, ago(20))], today, random).card === b) older++;
    expect(older / 6000).toBeGreaterThan(0.63); expect(older / 6000).toBeLessThan(0.7);
  });
});
