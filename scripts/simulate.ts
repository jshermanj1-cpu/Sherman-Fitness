import { LIBRARY, cardProblems } from '../src/lib/library';
import { simulate } from '../src/lib/simulate';

const main = LIBRARY.filter((c) => !c.reserve);
console.log(`${main.length} cards (${main.filter((c) => c.effort === 'gentle').length} gentle), ${LIBRARY.length - main.length} reserve`);
const problems = LIBRARY.flatMap((c) => cardProblems(c).map((p) => `${c.id}: ${p}`));
if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
const seeds = Number(process.argv[2] ?? 20);
console.table(Array.from({ length: seeds }, (_, i) => { const r = simulate(LIBRARY, i + 1).report; return { ...r, sameMain: r.sameMain.join('/') }; }));
