import type { Challenge } from './challenge';
import type { Goal } from './goals';
import { appUrl } from './secrets';
import { dayName } from './time';

export const todayUrl = (pid: string) => `${appUrl()}/t/${pid}`;
/** Last week's result for the group chat. Numbers only, so nobody is singled out. */
export function weekMessage(name: string, { done, target }: Pick<Goal, 'done' | 'target'>, pid: string) {
  const count = done === 1 ? 'אימון אחד' : done === 2 ? 'שני אימונים' : `${done} אימונים`;
  return [
    `סיכום השבוע של ${name} 💪`,
    ...(done ? [`בשבוע שעבר עשינו יחד ${count}.${target ? ` היעד שלנו היה ${target}.` : ''}`] : []),
    !done ? 'שבוע חדש, התחלה חדשה. מי מתחיל?' : target && done >= target ? '★ הגענו ליעד! כל הכבוד לכולם.' : 'כל אימון נחשב. ממשיכים השבוע!',
    `לאימון של היום:\n${todayUrl(pid)}`,
  ].join('\n');
}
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
