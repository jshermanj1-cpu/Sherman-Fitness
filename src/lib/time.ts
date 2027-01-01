import { DateTime, IANAZone } from 'luxon';

/** Calendar dates are plain YYYY-MM-DD strings in the team's time zone. */
export type Day = string;

export const isZone = (zone: string) => typeof zone === 'string' && zone.length < 65 && IANAZone.isValidZone(zone);
export const localDay = (at: Date, zone: string): Day => DateTime.fromJSDate(at, { zone }).toISODate()!;
const utc = (day: Day) => DateTime.fromISO(day, { zone: 'utc' });
const DAY_MS = 86_400_000;
/** Whole days since 1970. Calendar arithmetic only, so clock changes never matter. */
const serial = (day: Day) => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / DAY_MS;
export const addDays = (day: Day, n: number): Day => new Date((serial(day) + n) * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a: Day, b: Day) => serial(b) - serial(a);
/** Monday is 1, Sunday is 7. */
export const weekday = (day: Day) => utc(day).weekday as number;
/** Weeks run Sunday to Saturday. */
export const weekStart = (day: Day): Day => addDays(day, -(weekday(day) % 7));
export const startOfDay = (day: Day, zone: string) => DateTime.fromISO(day, { zone }).startOf('day').toJSDate();
export const endOfDay = (day: Day, zone: string) => startOfDay(addDays(day, 1), zone);
export const isDay = (v: unknown): v is Day => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && utc(v).isValid;
const hebrew = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('he-IL', { ...o, timeZone: 'UTC' });
const LONG = hebrew({ weekday: 'long', day: 'numeric', month: 'long' }), NAME = hebrew({ weekday: 'long' });
/** יום שני, 8 במרץ */
export const longDate = (day: Day) => LONG.format(new Date(`${day}T12:00:00Z`));
/** יום שני */
export const dayName = (day: Day) => NAME.format(new Date(`${day}T12:00:00Z`));
export const clockTime = (at: Date, zone: string) =>
  DateTime.fromJSDate(at, { zone }).toFormat('H:mm');

/**
 * The instant a daily HH:MM reminder is due. When clocks jump over that time, this is the
 * first valid minute afterwards. When an hour repeats, it is one fixed instant.
 */
export function scheduledInstant(day: Day, time: string, zone: string): Date {
  const [hour, minute] = time.split(':').map(Number);
  for (let m = hour * 60 + minute; m < 24 * 60; m++) {
    const h = Math.floor(m / 60), mm = m % 60;
    const d = utc(day);
    const t = DateTime.fromObject({ year: d.year, month: d.month, day: d.day, hour: h, minute: mm }, { zone });
    if (t.hour === h && t.minute === mm && t.toISODate() === day) return t.toJSDate();
  }
  return endOfDay(day, zone);
}
