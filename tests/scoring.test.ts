import { describe, expect, it } from 'vitest';
import { cleanNickname, normalName, suggestName } from '@/lib/names';
import { isRestDay, restSetting, skipped } from '@/lib/rest';
import { milestone, rank, totals } from '@/lib/scoring';
import { dueDay } from '@/lib/reminders';
import { endOfDay, localDay, scheduledInstant, startOfDay, weekStart } from '@/lib/time';

const none = new Set<string>();
describe('totals', () => {
  it('matches the worked example in section 6', () => {
    const days = ['2027-03-05', '2027-03-06', '2027-03-07']; // Friday to Sunday
    expect(totals(days, none, '2027-03-08')).toEqual({ week: 1, all: 3, streak: 3, best: 3 }); // weeks start on Sunday
    expect(totals([...days, '2027-03-08'], none, '2027-03-08')).toEqual({ week: 2, all: 4, streak: 4, best: 4 });
    expect(totals([...days, '2027-03-08'], none, '2027-03-09').streak).toBe(4); // Tuesday is still open
    expect(totals([...days, '2027-03-08'], none, '2027-03-10')).toEqual({ week: 2, all: 4, streak: 0, best: 4 });
  });
  it('skips paused days without adding to the run', () => {
    expect(totals(['2027-03-01', '2027-03-03'], new Set(['2027-03-02']), '2027-03-03')).toMatchObject({ streak: 2, best: 2 });
    expect(totals(['2027-03-01'], new Set(['2027-03-02', '2027-03-03']), '2027-03-04').streak).toBe(1);
    expect(totals(['2027-03-01', '2027-03-02'], new Set(['2027-03-02']), '2027-03-02').streak).toBe(2); // credit earned before a withdrawal
  });
  it('carries runs across month ends and leap days', () => {
    expect(totals(['2028-02-28', '2028-02-29', '2028-03-01'], none, '2028-03-01').streak).toBe(3);
  });
});
describe('weekly rest day', () => {
  const saturday = [{ from_day: '2027-03-01', weekday: 6 }];
  it('keeps the streak without adding to it, and still counts a workout done that day', () => {
    const off = skipped(none, saturday), fri = '2027-03-05', sat = '2027-03-06', sun = '2027-03-07';
    expect(totals([fri, sun], off, sun)).toMatchObject({ streak: 2, best: 2, all: 2 });
    expect(totals([fri, sat, sun], off, sun)).toMatchObject({ streak: 3, all: 3 });
    expect(totals([fri], off, sun).streak).toBe(1);
    expect(totals([fri], off, '2027-03-08').streak).toBe(0); // Sunday was missed
    expect(totals([fri, sun], none, sun).streak).toBe(1);
  });
  it('follows the rule that applied on each day', () => {
    const rows = [...saturday, { from_day: '2027-03-14', weekday: 2 }, { from_day: '2027-03-21', weekday: null }];
    expect(['2027-02-27', '2027-03-06', '2027-03-20', '2027-03-16', '2027-03-23'].map((d) => isRestDay(rows, d))).toEqual([false, true, false, true, false]);
    expect(restSetting(rows, '2027-03-10')).toEqual({ now: 6, next: { weekday: null } }); expect(restSetting([], '2027-03-10')).toEqual({ now: null, next: null });
  });
});
it('celebrates a first workout, round numbers and a return, only on a finished day', () => {
  const run = (n: number, from = '2027-01-01') => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10));
  const on = (d: string[], today = d.at(-1)!) => milestone(d, none, today);
  expect(on(['2027-01-01'])).toEqual({ kind: 'first', all: 1 }); expect(on(run(10))).toEqual({ kind: 'total', all: 10 }); expect(on(run(11))).toBeNull();
  expect(on(run(10), '2027-01-11')).toBeNull();
  expect(on(['2027-01-01', '2027-01-09'])).toEqual({ kind: 'back', all: 2 }); expect(on(['2027-01-01', '2027-01-08'])).toBeNull();
});
it('shares ranks, skips places, hides zeros and sorts ties by name', () => {
  const rows = [['River', 4], ['Jo', 3], ['Mo', 5], ['Sunny', 4], ['Zed', 0]].map(([nickname, n]) => ({ nickname: nickname as string, n: n as number }));
  expect(rank(rows, (r) => r.n).map((r) => [r.rank, r.nickname])).toEqual([[1, 'Mo'], [2, 'River'], [2, 'Sunny'], [4, 'Jo']]);
});
describe('dates', () => {
  it('uses the team’s calendar, not the phone’s or UTC', () => {
    const at = new Date('2027-03-08T03:30:00Z');
    expect(localDay(at, 'America/New_York')).toBe('2027-03-07'); expect(localDay(at, 'Asia/Jerusalem')).toBe('2027-03-08');
    expect(weekStart('2027-03-06')).toBe('2027-02-28'); expect(weekStart('2027-03-07')).toBe('2027-03-07'); expect(weekStart('2027-03-08')).toBe('2027-03-07');
  });
  it('handles 23 and 25 hour days', () => {
    const hours = (d: string) => (endOfDay(d, 'Europe/London').getTime() - startOfDay(d, 'Europe/London').getTime()) / 3.6e6;
    expect([hours('2027-03-28'), hours('2027-10-31'), hours('2027-03-27')]).toEqual([23, 25, 24]);
  });
  it('moves a skipped reminder to the next valid time and fires a repeated one once', () => {
    expect(scheduledInstant('2027-03-28', '01:30', 'Europe/London').toISOString()).toBe('2027-03-28T01:00:00.000Z'); // 02:00 local
    const r = { days: [7], time: '01:30', zone: 'Europe/London', effective_from: new Date(0) };
    const first = scheduledInstant('2027-10-31', '01:30', 'Europe/London');
    expect(dueDay(r, 'Europe/London', first)).toBe('2027-10-31');
    expect(dueDay(r, 'Europe/London', new Date(first.getTime() + 3.6e6))).toBe('2027-10-31'); // same key, so the log blocks a second email
  });
  it('doesn’t send for a time that had already passed when it was saved, or on another day', () => {
    const r = { days: [1], time: '08:00', zone: 'Europe/London', effective_from: new Date('2027-03-08T09:00:00Z') };
    expect(dueDay(r, 'Europe/London', new Date('2027-03-08T10:00:00Z'))).toBeNull();
    expect(dueDay(r, 'Europe/London', new Date('2027-03-15T08:01:00Z'))).toBe('2027-03-15');
    expect(dueDay(r, 'Europe/London', new Date('2027-03-16T08:01:00Z'))).toBeNull();
  });
});
describe('nicknames', () => {
  it('accepts international names and trims spaces', () => {
    expect(cleanNickname('  José   María ')).toBe('José María'); expect(cleanNickname('שירה')).toBe('שירה'); expect(cleanNickname('👩‍👩‍👧 Li')).toContain('Li');
  });
  it.each(['', 'a', ' \u200b ', 'x'.repeat(25), null])('refuses %j', (v) => expect(() => cleanNickname(v)).toThrow());
  it('compares without case or look-alike invisible characters', () => {
    expect(normalName('SUNNY')).toBe(normalName('sunny')); expect(normalName('Sun\u200Dny')).toBe(normalName('sunny'));
    expect(suggestName('Sunny', new Set(['sunny', 'sunny 2']))).toBe('Sunny 3'); expect(suggestName('x'.repeat(24), new Set()).length).toBe(24);
  });
});
