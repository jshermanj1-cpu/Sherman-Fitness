import { AppError } from './errors';

const graphemes = (s: string) => [...new Intl.Segmenter('und', { granularity: 'grapheme' }).segment(s)].map((g) => g.segment);
/** Control, zero-width and direction-changing characters can disguise a name, so they are dropped.
 *  The joiners used inside some scripts and emoji are kept. */
const tidy = (v: unknown) => (typeof v === 'string' ? v : '').normalize('NFC')
  .replace(/[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, ' ').replace(/\s+/g, ' ').trim();

function cleanName(v: unknown, max: number, label: string) {
  const name = tidy(v), n = graphemes(name).filter((g) => /[^\s\p{Cf}]/u.test(g)).length;
  if (n < 2 || graphemes(name).length > max) throw new AppError(400, 'bad_name', `${label} צריך להיות באורך 2 עד ${max} תווים.`);
  return name;
}
export const cleanNickname = (v: unknown) => cleanName(v, 24, 'הכינוי');
export const cleanTeamName = (v: unknown) => cleanName(v, 40, 'שם הקבוצה');
export const normalName = (name: string) => name.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase().normalize('NFKC');

export function suggestName(name: string, taken: Set<string>) {
  for (let n = 2; ; n++) {
    const end = ` ${n}`;
    const s = graphemes(name).slice(0, 24 - end.length).join('').trim() + end;
    if (!taken.has(normalName(s))) return s;
  }
}
