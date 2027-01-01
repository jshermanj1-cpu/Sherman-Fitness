import type { Challenge } from './challenge';
import { appUrl } from './secrets';
import { dayName } from './time';

export const todayUrl = (pid: string) => `${appUrl()}/t/${pid}`;
/** The dated group message, always built from the saved workout. */
export function groupMessage(c: Challenge, pid: string) {
  const day = dayName(c.day);
  if (c.state !== 'active' || !c.snapshot) return `${day} is a rest day for everyone. Streaks are safe.\nSee you tomorrow → ${todayUrl(pid)}`;
  return [
    `${day}’s challenge · ${c.snapshot.title}`,
    ...c.snapshot.levels.map((l, i) => `Level ${i + 1} — ${l.map((x) => x.text).join(' + ')}`),
    'Pick one level. Easier options count too.',
    `Open today’s workout and log it → ${todayUrl(pid)}`,
  ].join('\n');
}
