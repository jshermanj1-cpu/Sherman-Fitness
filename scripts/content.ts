import { writeFileSync } from 'node:fs';
import { approveCard, publishedCards, withdrawCard } from '../src/lib/challenge';
import { openPostgres } from '../src/lib/db';
import { resolveLevel } from '../src/lib/library/prefer';
import { cardProblems, contentHash, EXERCISES, LIBRARY, type Move } from '../src/lib/library';

const SETUP = { floor: 'רצפה', wall: 'קיר', chair: 'כיסא', counter: 'משטח מטבח' };
const setup = (m: Move) => (m.setup.length ? ` _(${m.setup.map((s) => SETUP[s]).join(', ')})_` : '');

const [command, id, reviewer, ...note] = process.argv.slice(2);
if (command === 'sheet') {
  const lines = ['<div dir="rtl">', '', '# דף בדיקה לאימונים', '', '**שום דבר כאן עדיין לא אושר.** איש או אשת מקצוע מוסמכים בתחום הכושר צריכים לבדוק כל תרגיל, כמות, אפשרות קלה יותר, תרגיל חלופי וסדר לפני השימוש. הקובץ נוצר עם `npm run content -- sheet`.', ''];
  for (const c of LIBRARY) {
    lines.push(`## ${c.title}${c.reserve ? ' (רזרבה)' : ''}`, '', `\`${c.id}\` · גרסה ${c.version} · ${c.effort === 'gentle' ? 'עדין' : 'בינוני'} · מזהה תוכן \`${contentHash(c)}\``, '');
    c.levels.forEach((l, i) => { lines.push(`**רמה ${i + 1}**`, '', ...l.map((x) => `- ${x.text}${setup(x)}. קל יותר: ${x.alternatives.map((a) => `${a.text}${setup(a)}`).join('; ')}. אפשר להחליף ל: ${x.others!.map((a) => `${a.text}${setup(a)}`).join('; ')}`), ''); });
    const twice = c.levels.flatMap((l, i) => { const ids = l.map((x, n) => resolveLevel(l, 'seated').subs[n] ?? x.exerciseId); return new Set(ids).size < ids.length ? [i + 1] : []; });
    if (twice.length) lines.push(`**לתשומת לב:** בהעדפת ”רק בישיבה“ אותו תרגיל חוזר פעמיים ברמה ${twice.join(', ')}.`, '');
    lines.push('נבדק על ידי: ____________  אישור / שינוי: ____________  תאריך: ____________', '');
  }
  lines.push('## איך עושים כל תרגיל', '', 'בתמונות מתחילים מימין ומסיימים משמאל. מה שזז צבוע בירוק בהיר.', '', '![כל התרגילים](exercise-pictures.png)', '');
  for (const e of Object.values(EXERCISES)) lines.push(`**${e.name}**`, '', ...e.steps.map((s, i) => `${i + 1}. ${s}`), '', `ספירה: ${e.oneRep}`, '');
  lines.push('</div>', '');
  writeFileSync('docs/CONTENT-REVIEW.md', lines.join('\n'));
  console.log(`Wrote ${LIBRARY.length} cards to docs/CONTENT-REVIEW.md`);
} else if (['list', 'approve', 'withdraw'].includes(command)) {
  if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL first.'); process.exit(1); }
  process.env.CONTENT_MODE = 'approved';
  const db = await openPostgres(process.env.DATABASE_URL);
  if (command === 'list') {
    const live = new Set((await publishedCards(db)).map((c) => c.id));
    for (const c of LIBRARY) console.log(`${live.has(c.id) ? 'approved ' : 'waiting  '} ${c.id} v${c.version}${cardProblems(c).length ? `  PROBLEM: ${cardProblems(c).join('; ')}` : ''}`);
    const main = LIBRARY.filter((c) => !c.reserve && live.has(c.id)), gentle = main.filter((c) => c.effort === 'gentle').length;
    console.log(`\n${main.length} regular cards approved (aim for 30), ${gentle} of them gentle (aim for 10).${main.length < 30 || gentle < 10 ? ' Switching to approved mode now can lead to rest days.' : ' Ready for approved mode.'}`);
  } else if (!id || !reviewer) console.error(`Usage: npm run content -- ${command} <card-id> "<reviewer name>" [note]`);
  else if (command === 'approve') { await approveCard(db, id, reviewer, note.join(' ')); console.log(`${id} approved by ${reviewer}`); }
  else console.log(`${id} withdrawn. ${await withdrawCard(db, id, reviewer, note.join(' '))} teams paused today.`);
  await db.close();
} else console.log('Commands: sheet | list | approve <card-id> "<reviewer>" [note] | withdraw <card-id> "<reviewer>" [reason]');
