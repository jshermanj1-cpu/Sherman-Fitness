/** The job runs every half hour (see vercel.json) and may start late, so only times it can really serve are offered. */
export const LAST_SLOT = '23:00';
export const SLOTS = Array.from({ length: 47 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
/** The first offered time at or after this one, for reminders saved before the list existed. */
export const slotFor = (time: string) => SLOTS.find((s) => s >= time) ?? LAST_SLOT;
