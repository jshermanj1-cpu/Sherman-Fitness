import type { Challenge } from './challenge';
import { appUrl } from './secrets';
import { dayName } from './time';

export const todayUrl = (pid: string) => `${appUrl()}/t/${pid}`;
/** The dated group message, always built from the saved workout. */
export function groupMessage(c: Challenge, pid: string) {
  const day = dayName(c.day);
  if (c.state !== 'active' || !c.snapshot) return `${day}: יום מנוחה לכולם. הרצפים נשמרים.\nנתראה מחר:\n${todayUrl(pid)}`;
  return [
    `האתגר של ${day} · ${c.snapshot.title}`,
    ...c.snapshot.levels.map((l, i) => `רמה ${i + 1}: ${l.map((x) => x.text).join(' + ')}`),
    'בוחרים רמה אחת. גם אפשרות קלה יותר נחשבת.',
    `פותחים את האימון של היום ומסמנים:\n${todayUrl(pid)}`,
  ].join('\n');
}
