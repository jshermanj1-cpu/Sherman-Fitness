import { describe, expect, it } from 'vitest';
import { EXERCISES, LIBRARY, cardProblems, contentHash, mains, signature, swapFor, type Card } from '@/lib/library';
import { frames, PICTURES } from '@/lib/library/pictures';
import { fits, preferred } from '@/lib/library/prefer';
import { selectCard, type Past } from '@/lib/selection';
import { seeded, simulate } from '@/lib/simulate';
import { addDays } from '@/lib/time';

const past = (card: Card, day: string, more: Partial<Past> = {}): Past => ({ day, identity: card.identity, signature: signature(card), family: card.family, effort: card.effort, mains: mains(card), ...more });
const today = '2027-03-08';
const ago = (n: number) => addDays(today, -n);
const main = LIBRARY.filter((c) => !c.reserve);

describe('library', () => {
  it('has a picture for every exercise, and a changed picture needs a new review', () => {
    expect(Object.keys(EXERCISES).filter((id) => !frames(id).length || frames(id).flat().some((s) => /NaN|undefined/.test(s.d)))).toEqual([]);
    const before = contentHash(LIBRARY[0]), pose = PICTURES['push-up'].poses[0], was = pose.hip;
    pose.hip = [1, 1]; const after = contentHash(LIBRARY[0]); pose.hip = was;
    expect(after).not.toBe(before); expect(contentHash(LIBRARY[0])).toBe(before);
  });
  it('suits every preference at every level', () => {
    for (const p of ['no_floor', 'seated'] as const) for (const i of LIBRARY.flatMap((c) => c.levels.flat())) expect(fits(swapFor(i, preferred(i, p)) ?? i, p), `${p} ${i.exerciseId}`).toBe(true);
    expect(LIBRARY.flatMap((c) => c.levels.flat()).every((i) => preferred(i, null) === null)).toBe(true);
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
