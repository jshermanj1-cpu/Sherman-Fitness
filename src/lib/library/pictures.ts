// PREVIEW CONTENT, like the exercises. Each picture is one or two positions of a jointed figure, drawn by `drawing`.
// Coordinates are in a 100 by 100 frame with the floor at 92. People seen from the side face right here; the drawing mirrors them.

type P = [x: number, y: number];
/** A hand or foot. Two numbers place the end and the joint is worked out; a third (1 or -1) bends it the other way; four give the joint and the end. */
type Limb = P | [x: number, y: number, bend: 1 | -1] | [jx: number, jy: number, x: number, y: number];
interface Pose {
  front?: boolean; hip: P; chest: P; head?: P; spine?: P;
  arms: [Limb, Limb]; legs: [Limb, Limb]; toes?: [P, P];
  /** Limbs that do the moving, drawn in the bright color. */
  moves?: ('a0' | 'a1' | 'l0' | 'l1')[];
  arrows?: [x1: number, y1: number, x2: number, y2: number][]; circles?: [x: number, y: number, r: number][];
}
type Prop = 'seat' | 'support' | 'counter' | 'wall' | 'wall-behind' | 'seat-front' | 'support-front';
export interface Picture { props?: Prop[]; poses: Pose[] }

const both = (l: Limb): [Limb, Limb] => [l, l];
const stand: Pose = { hip: [50, 52], chest: [50, 26], arms: [[53, 50], [49, 50]], legs: [[49, 90], [52, 90]] };
const sit: Pose = { hip: [42, 70], chest: [42, 44], arms: [[58, 66], [57, 66]], legs: [[61, 90], [63, 90]] };
/** At the front of the chair, with room behind. */
const perch: Pose = { hip: [48, 70], chest: [48, 44], arms: [[63, 66], [62, 66]], legs: [[67, 90], [69, 90]] };
const hold: Pose = { hip: [53, 52], chest: [53, 26], arms: both([70, 42]), legs: [[52, 90], [55, 90]] };
const lie: Pose = { hip: [54, 86], chest: [28, 87], arms: both([51, 90]), legs: [[79, 90], [81, 90]] };
const four: Pose = { hip: [44, 70], chest: [70, 68], head: [81, 64], arms: both([71, 91]), legs: both([44, 89, 25, 90]), toes: [[-4, 1], [-4, 1]] };
const front: Pose = { front: true, hip: [50, 52], chest: [50, 27], arms: [[37, 50], [63, 50]], legs: [[45, 90], [55, 90]] };
const sitFront: Pose = { front: true, hip: [50, 71], chest: [50, 45], arms: [[40, 67], [60, 67]], legs: [[41, 77, 41, 90], [59, 77, 59, 90]] };
const holdFront: Pose = { ...front, arms: [[41, 47], [59, 47]] };

export const PICTURES: Record<string, Picture> = {
  'push-up': { poses: [
    { hip: [46, 73], chest: [71, 64], arms: both([73, 89]), legs: both([9, 86]), toes: [[1, 5], [1, 5]] },
    { hip: [46, 82], chest: [72, 80], arms: both([73, 90]), legs: both([9, 86]), toes: [[1, 5], [1, 5]], moves: ['a0'] }] },
  'counter-push-up': { props: ['counter'], poses: [
    { hip: [51, 56], chest: [63, 33], arms: both([80, 53]), legs: [[33, 90], [34, 90]] },
    { hip: [57, 60], chest: [73, 41], arms: both([80, 53]), legs: [[33, 90], [34, 90]], moves: ['a0'] }] },
  'wall-push-up': { props: ['wall'], poses: [
    { hip: [55, 53], chest: [63, 29], arms: both([85, 38]), legs: [[43, 90], [44, 90]] },
    { hip: [61, 56], chest: [74, 33], arms: both([85, 38]), legs: [[43, 90], [44, 90]], moves: ['a0'] }] },
  'seated-press': { props: ['seat'], poses: [{ ...sit, arms: both([50, 49]) }, { ...sit, arms: both([66, 47]), moves: ['a0'] }] },
  'squat': { poses: [{ ...stand, arms: both([70, 38]) }, { hip: [35, 69], chest: [50, 48], arms: both([74, 45]), legs: [[48, 90], [51, 90]], moves: ['l0'] }] },
  'mini-squat': { poses: [stand, { hip: [44, 59], chest: [51, 34], arms: [[58, 57], [55, 57]], legs: [[49, 90], [52, 90]], moves: ['l0'] }] },
  'chair-stand': { props: ['seat'], poses: [{ ...perch, hip: [44, 70], chest: [55, 47], arms: both([66, 68]), legs: [[61, 90], [63, 90]] }, { ...stand, hip: [61, 52], chest: [61, 26], arms: [[64, 50], [61, 50]], legs: [[61, 90], [63, 90]], moves: ['l0'] }] },
  'seated-leg-extension': { props: ['seat'], poses: [sit, { ...sit, legs: [[80, 73], [63, 90]], toes: [[2, -6], [6, 1]], moves: ['l0'] }] },
  'step-back': { poses: [stand, { hip: [47, 58], chest: [47, 32], arms: [[51, 55], [47, 55]], legs: [[25, 87], [57, 90]], toes: [[5, 4], [6, 1]], moves: ['l0'] }] },
  'sit-up': { poses: [{ ...lie, arms: both([44, 77, 1]) }, { ...lie, chest: [33, 73], head: [25, 64], arms: both([56, 70]), moves: ['a0'] }] },
  'seated-lean-back': { props: ['seat'], poses: [perch, { ...perch, chest: [37, 47], arms: both([56, 62]), arrows: [[47, 23, 34, 23]] }] },
  'knee-lift': { poses: [stand, { ...stand, legs: [[68, 58, 66, 77], [51, 90]], toes: [[6, 2], [6, 1]], moves: ['l0'] }] },
  'seated-knee-lift': { props: ['seat'], poses: [sit, { ...sit, legs: [[59, 61, 61, 80], [63, 90]], moves: ['l0'] }] },
  'heel-slide': { poses: [{ ...lie, hip: [48, 86], chest: [22, 87], arms: both([45, 90]), legs: [[70, 90], [72, 90]] }, { ...lie, hip: [48, 86], chest: [22, 87], arms: both([45, 90]), legs: [[86, 89], [72, 90]], toes: [[3, -5], [6, 1]], moves: ['l0'] }] },
  'seated-heel-slide': { props: ['seat'], poses: [sit, { ...sit, legs: [[76, 88], [63, 90]], toes: [[5, -3], [6, 1]], moves: ['l0'] }] },
  'bird-dog': { poses: [four, { ...four, head: [82, 73], arms: [[94, 55], [71, 91]], legs: [[25, 67, 6, 65], [44, 89, 25, 90]], toes: [[-4, 1], [-4, 1]], moves: ['a0', 'l0'] }] },
  'wall-bird-dog': { props: ['wall'], poses: [{ ...stand, hip: [60, 52], chest: [62, 26], arms: both([85, 34]), legs: [[59, 90], [62, 90]] }, { ...stand, hip: [60, 52], chest: [63, 26], arms: [[84, 12], [85, 34]], legs: [[36, 82], [61, 90]], toes: [[3, 5], [6, 1]], moves: ['a0', 'l0'] }] },
  'dead-bug': { poses: [{ ...lie, arms: both([29, 62]), legs: both([59, 67, 78, 68]), toes: [[2, -6], [2, -6]] }, { ...lie, arms: both([29, 62]), legs: [[69, 74, 79, 90], [59, 67, 78, 68]], toes: [[5, -3], [2, -6]], moves: ['l0'] }] },
  'plank': { poses: [{ hip: [46, 79], chest: [71, 77], arms: both([71, 90, 84, 90]), legs: both([8, 86]), toes: [[1, 5], [1, 5]] }] },
  'wall-plank': { props: ['wall'], poses: [{ hip: [62, 55], chest: [73, 32], arms: both([85, 35, 85, 22]), legs: [[45, 90], [46, 90]] }] },
  'march': { poses: [
    { ...stand, arms: [[38, 46], [63, 41]], legs: [[65, 64, 60, 82], [50, 90]], toes: [[6, 2], [6, 1]], moves: ['l0'] },
    { ...stand, arms: [[63, 41], [38, 46]], legs: [[50, 90], [65, 64, 60, 82]], toes: [[6, 1], [6, 2]], moves: ['l1'] }] },
  'seated-march': { props: ['seat'], poses: [{ ...sit, arms: [[36, 64], [58, 56]], legs: [[59, 61, 61, 80], [63, 90]], moves: ['l0'] }, { ...sit, arms: [[58, 56], [36, 64]], legs: [[61, 90], [59, 61, 62, 80]], moves: ['l1'] }] },
  'heel-tap': { poses: [stand, { ...stand, legs: [[68, 87], [51, 90]], toes: [[4, -5], [6, 1]], moves: ['l0'] }] },
  'seated-heel-dig': { props: ['seat'], poses: [sit, { ...sit, legs: [[76, 88], [63, 90]], toes: [[3, -6], [6, 1]], moves: ['l0'] }] },
  'step-forward': { poses: [stand, { ...stand, hip: [54, 54], chest: [54, 28], arms: [[58, 52], [54, 52]], legs: [[70, 90], [37, 88]], toes: [[6, 1], [5, 3]], moves: ['l0'] }] },
  'side-step': { poses: [{ ...front, legs: [[47, 90], [53, 90]] }, { ...front, hip: [58, 54], chest: [58, 29], arms: [[45, 52], [71, 52]], legs: [[43, 90], [74, 90]], moves: ['l1'] }] },
  'step-touch': { poses: [{ ...front, hip: [55, 54], chest: [55, 29], arms: [[42, 52], [68, 52]], legs: [[40, 90], [71, 90]] }, { ...front, hip: [66, 52], chest: [66, 27], arms: [[53, 50], [79, 50]], legs: [[62, 89], [71, 90]], moves: ['l0'] }] },
  'side-leg-lift': { props: ['support-front'], poses: [holdFront, { ...holdFront, legs: [[45, 90], [83, 79]], moves: ['l1'] }] },
  'seated-side-tap': { props: ['seat-front'], poses: [sitFront, { ...sitFront, legs: [[41, 77, 41, 90], [69, 77, 78, 90]], moves: ['l1'] }] },
  'glute-bridge': { poses: [lie, { ...lie, hip: [53, 73], chest: [29, 86], head: [17, 87], arms: both([52, 90]), moves: ['l0'], arrows: [[53, 62, 53, 52]] }] },
  'hip-hinge': { poses: [{ ...stand, arms: both([51, 46]) }, { hip: [39, 54], chest: [62, 42], arms: both([43, 48, -1]), legs: [[47, 90], [50, 90]], arrows: [[30, 52, 20, 52]] }] },
  'seated-hinge': { props: ['seat'], poses: [perch, { ...perch, chest: [65, 51], arms: both([68, 72]), arrows: [[62, 27, 74, 29]] }] },
  'back-leg-reach': { props: ['support'], poses: [hold, { ...hold, legs: [[31, 83], [55, 90]], toes: [[3, 5], [6, 1]], moves: ['l0'] }] },
  'seated-squeeze': { props: ['seat'], poses: [sit, { ...sit, hip: [42, 69], chest: [42, 42], arrows: [[21, 68, 31, 68], [42, 92, 42, 82]] }] },
  'leg-curl': { props: ['support'], poses: [hold, { ...hold, legs: [[52, 71, 33, 69], [55, 90]], toes: [[-1, -6], [6, 1]], moves: ['l0'] }] },
  'calf-raise': { props: ['support'], poses: [hold, { ...hold, hip: [55, 46], chest: [55, 20], legs: [[53, 84], [56, 84]], toes: [[5, 7], [5, 7]], moves: ['l0'], arrows: [[38, 60, 38, 47]] }] },
  'toe-raise': { props: ['support'], poses: [hold, { ...hold, toes: [[5, -5], [5, -5]], arrows: [[65, 82, 65, 71]] }] },
  'seated-heel-raise': { props: ['seat'], poses: [sit, { ...sit, legs: [[61, 66, 62, 84], [63, 66, 64, 84]], toes: [[5, 7], [5, 7]], moves: ['l0', 'l1'], arrows: [[50, 92, 50, 82]] }] },
  'ankle-circle': { props: ['seat'], poses: [{ ...sit, legs: [[74, 82], [61, 90]], toes: [[5, -4], [6, 1]], moves: ['l0'], circles: [[81, 76, 7]] }] },
  'heel-toe-step': { props: ['wall-behind'], poses: [{ ...stand, arms: [[54, 50], [66, 38]], legs: [[45, 90], [54, 90]] }, { ...stand, hip: [56, 52], chest: [56, 26], arms: [[60, 50], [72, 38]], legs: [[64, 90], [54, 90]], moves: ['l0'] }] },
  'shoulder-roll': { poses: [front, { ...front, chest: [50, 24], arms: [[37, 47], [63, 47]], circles: [[35, 22, 6], [65, 22, 6]] }] },
  'shoulder-shrug': { poses: [front, { ...front, chest: [50, 23], head: [50, 13], arms: [[37, 46], [63, 46]], arrows: [[33, 28, 33, 17], [67, 28, 67, 17]] }] },
  'arm-circle': { poses: [{ ...front, arms: [[18, 29], [82, 29]], moves: ['a0', 'a1'], circles: [[15, 29, 7], [85, 29, 7]] }] },
  'chest-opener': { poses: [{ ...front, arms: [[46, 41], [54, 41]] }, { ...front, arms: [[18, 30], [82, 30]], moves: ['a0', 'a1'] }] },
  'seated-reach': { props: ['seat-front'], poses: [sitFront, { ...sitFront, arms: [[40, 67], [63, 21]], moves: ['a1'] }] },
  'wrist-circle': { poses: [{ ...front, arms: [[31, 39, 36, 46], [69, 39, 64, 46]], circles: [[37, 48, 6], [63, 48, 6]] }] },
  'seated-turn': { props: ['seat-front'], poses: [{ ...sitFront, arms: [[38, 56, 52, 52], [62, 56, 48, 54]] }, { ...sitFront, chest: [51, 45], head: [54, 32], arms: [[46, 57, 60, 53], [66, 55, 57, 55]], moves: ['a0', 'a1'], arrows: [[66, 36, 78, 42]] }] },
  'cat-cow': { poses: [{ ...four, spine: [57, 47], head: [80, 77] }, { ...four, spine: [57, 84], head: [81, 56] }] },
  'seated-cat-cow': { props: ['seat'], poses: [{ ...sit, chest: [47, 48], spine: [30, 56], head: [57, 41] }, { ...sit, chest: [42, 43], spine: [52, 57], head: [47, 30] }] },
  'side-bend': { poses: [front, { ...front, chest: [59, 29], head: [66, 17], arms: [[39, 44], [71, 55]], moves: ['a1'] }] },
  'wall-slide': { props: ['wall-behind'], poses: [{ ...front, arms: [[31, 34, 32, 21], [69, 34, 68, 21]] }, { ...front, arms: [[35, 17, 39, 5], [65, 17, 61, 5]], moves: ['a0', 'a1'] }] },
  'blade-squeeze': { poses: [{ ...stand, arms: both([50, 39, 62, 40]) }, { ...stand, chest: [51, 26], arms: both([40, 34, 52, 38]), moves: ['a0'], arrows: [[30, 26, 41, 26]] }] },
  'bent-row': { poses: [{ hip: [40, 55], chest: [60, 38], arms: both([62, 63]), legs: [[47, 90], [50, 90]] }, { hip: [40, 55], chest: [60, 38], arms: both([48, 40, 58, 49]), legs: [[47, 90], [50, 90]], moves: ['a0'] }] },
  'punch': { poses: [{ ...stand, arms: both([58, 36, 60, 24]), legs: [[42, 90], [60, 90]] }, { ...stand, arms: [[75, 27], [58, 36, 60, 24]], legs: [[42, 90], [60, 90]], moves: ['a0'] }] },
  'seated-punch': { props: ['seat'], poses: [{ ...sit, arms: both([50, 54, 52, 42]) }, { ...sit, arms: [[67, 45], [50, 54, 52, 42]], moves: ['a0'] }] },
  'overhead-reach': { poses: [{ ...front, arms: [[34, 36, 40, 26], [66, 36, 60, 26]] }, { ...front, arms: [[34, 36, 40, 26], [62, 3]], moves: ['a1'] }] },
};

/** Body parts are filled shapes; props, floor and hints are lines. */
export type Ink = 'kit' | 'skin' | 'far' | 'move' | 'prop' | 'plane' | 'floor' | 'hint';
export const FILLED: ReadonlySet<Ink> = new Set(['kit', 'skin', 'far', 'move', 'plane']);
export interface Stroke { d: string; ink: Ink }
const r = (n: number) => Math.round(n * 10) / 10;
const line = (...p: P[]) => p.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join('');

/** Places an elbow or knee so both halves of the limb keep their length. */
function joint(from: P, l: Limb, half: number, side: number): [P, P] {
  if (l.length === 4) return [[l[0], l[1]], [l[2], l[3]]];
  const dx = l[0] - from[0], dy = l[1] - from[1], far = Math.hypot(dx, dy) || 1, reach = Math.min(far, half * 2 - 0.1);
  if (reach > half * 1.85) half = reach * 0.502; // nearly straight should look straight
  const ux = dx / far, uy = dy / far, out = Math.sqrt(half * half - (reach / 2) ** 2) * (l[2] ?? side);
  return [[from[0] + (ux * reach) / 2 - uy * out, from[1] + (uy * reach) / 2 + ux * out], [from[0] + ux * reach, from[1] + uy * reach]];
}
function arrow(x1: number, y1: number, x2: number, y2: number) {
  const a = Math.atan2(y2 - y1, x2 - x1), tip = (t: number): P => [x2 - 4.5 * Math.cos(a + t), y2 - 4.5 * Math.sin(a + t)];
  return line([x1, y1], [x2, y2]) + line(tip(0.6), [x2, y2], tip(-0.6));
}
export const PROPS: Record<Prop, string> = {
  seat: 'M29 46L31 75H55M32 75V92M53 75V92', support: 'M70 92V42M70 74H92M91 74V92', counter: 'M79 92V55H99M97 55V92', wall: 'M88 4V92',
  'wall-behind': 'M4 92V2H96V92z', 'seat-front': 'M33 75H67M35 75V92M65 75V92M35 75V48H65V75', 'support-front': 'M38 92V47H62V92M38 62H62',
};
/** A limb segment: two circles joined by their outer tangents. All segments wind the same way, so they merge when filled. */
function taper(a: P, b: P, ra: number, rb: number): string {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (d <= Math.abs(ra - rb) + 0.01) { const [c, q] = ra > rb ? [a, ra] : [b, rb]; return `M${r(c[0] - q)} ${r(c[1])}a${q} ${q} 0 1 1 ${2 * q} 0a${q} ${q} 0 1 1 ${-2 * q} 0z`; }
  const turn = Math.atan2(b[1] - a[1], b[0] - a[0]), open = Math.acos((ra - rb) / d);
  const at = (c: P, q: number, w: number) => `${r(c[0] + q * Math.cos(w))} ${r(c[1] + q * Math.sin(w))}`;
  return `M${at(a, ra, turn + open)}A${ra} ${ra} 0 ${open < Math.PI / 2 ? 1 : 0} 1 ${at(a, ra, turn - open)}L${at(b, rb, turn - open)}A${rb} ${rb} 0 ${open > Math.PI / 2 ? 1 : 0} 1 ${at(b, rb, turn + open)}z`;
}
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** A closed shape, wound the same way as the limbs. */
const solid = (...p: P[]) => line(...(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0) > 0 ? p : [...p].reverse())) + 'z';

function strokes(p: Pose): Stroke[] {
  const out: Stroke[] = [], tx = p.chest[0] - p.hip[0], ty = p.chest[1] - p.hip[1], len = Math.hypot(tx, ty) || 1;
  const across: P = [-ty / len, tx / len]; // from the left shoulder to the right one, seen from the front
  const off = (c: P, w: number): P => [c[0] + across[0] * w, c[1] + across[1] * w];
  const root = (c: P, w: number, n: number): P => (p.front ? off(c, n ? w : -w) : c);
  const limb = (kind: 'a' | 'l', n: 0 | 1) => {
    const arm = kind === 'a', from = root(arm ? p.chest : p.hip, arm ? 8 : 4, n), l = (arm ? p.arms : p.legs)[n];
    const [mid, end] = joint(from, l, arm ? 12.6 : 19.6, p.front ? (n ? -1 : 1) : arm ? 1 : -1);
    const toe: P = p.front ? [n ? 4 : -4, 1] : p.toes?.[n] ?? [6, 1];
    const d = arm ? taper(from, mid, 3, 2.3) + taper(mid, end, 2.3, 1.7) + taper(end, end, 2.1, 2.1)
      : taper(from, mid, 4.7, 3.4) + taper(mid, mix(mid, end, 0.35), 3.2, 3.3) + taper(mix(mid, end, 0.35), end, 3.3, 2) + taper(end, [end[0] + toe[0], end[1] + toe[1]], 2.2, 1.7);
    out.push({ d, ink: p.moves?.includes(`${kind}${n}`) ? 'move' : n && !p.front ? 'far' : arm ? 'skin' : 'kit' });
  };
  if (!p.front) limb('a', 1);
  limb('l', 1);
  const [hx, hy] = p.head ?? [p.chest[0] + (tx / len) * 13, p.chest[1] + (ty / len) * 13], tilt = Math.atan2(hy - p.chest[1], hx - p.chest[0]), deg = r((tilt * 180) / Math.PI);
  const crown = [r(hx + 6.4 * Math.cos(tilt)), r(hy + 6.4 * Math.sin(tilt))], chin = [r(hx - 6.4 * Math.cos(tilt)), r(hy - 6.4 * Math.sin(tilt))];
  out.push({ d: taper(p.chest, [hx, hy], 2.6, 2.2) + `M${chin.join(' ')}A6.4 5.2 ${deg} 1 1 ${crown.join(' ')}A6.4 5.2 ${deg} 1 1 ${chin.join(' ')}z`, ink: 'skin' });
  limb('l', 0);
  if (p.spine) {
    const on = (s: number): P => mix(mix(p.hip, p.spine!, s), mix(p.spine!, p.chest, s), s), w = (s: number) => r(4.7 + 0.8 * s);
    out.push({ d: [0, 1, 2, 3, 4, 5].map((i) => taper(on(i / 6), on((i + 1) / 6), w(i / 6), w((i + 1) / 6))).join(''), ink: 'kit' });
  } else if (p.front) {
    const waist = mix(p.chest, p.hip, 0.62), side = (n: number): P[] => [root(p.chest, 7.4, n), root(waist, 3.3, n), root(p.hip, 3.7, n)], [l, q] = [side(0), side(1)];
    out.push({ d: solid(l[0], q[0], q[1], q[2], l[2], l[1]) + [l, q].map((s) => taper(s[0], s[1], 3.2, 2.9) + taper(s[1], s[2], 2.9, 3.6)).join('') + taper(l[0], q[0], 3.2, 3.2), ink: 'kit' });
  } else { const waist = mix(p.chest, p.hip, 0.6); out.push({ d: taper(p.chest, waist, 5.3, 4.1) + taper(waist, p.hip, 4.1, 4.9), ink: 'kit' }); }
  // Legs in the same colour join the body, so no seam shows at the hip.
  const body = out.pop()!, joined = out.splice(0).filter((s) => s.ink !== 'kit' || ((body.d += s.d), false));
  out.push(...joined, body);
  if (p.front) limb('a', 1);
  limb('a', 0);
  for (const a of p.arrows ?? []) out.push({ d: arrow(...a), ink: 'hint' });
  for (const [x, y, c] of p.circles ?? []) out.push({ d: `M${r(x + c)} ${y}A${c} ${c} 0 1 1 ${x} ${y - c}` + line([x - 3.5, y - c - 3], [x + 1, y - c], [x - 3, y - c + 3.5]), ink: 'hint' });
  return out;
}
/** The same upper body on a chair, for moves that work sitting or standing. */
function onChair(pic: Picture): Picture {
  const dx = pic.poses[0].front ? 0 : -8, dy = 18;
  const move = <T extends number[]>(l: T) => l.map((v, i) => (l.length === 3 && i === 2 ? v : v + (i % 2 ? dy : dx))) as T;
  return { props: [pic.poses[0].front ? 'seat-front' : 'seat'], poses: pic.poses.map((p) => ({
    ...p, hip: p.front ? sitFront.hip : sit.hip, legs: p.front ? sitFront.legs : sit.legs, chest: move(p.chest), head: p.head && move(p.head),
    arms: [move(p.arms[0]), move(p.arms[1])], arrows: p.arrows?.map(move), circles: p.circles?.map(move),
  })) };
}
/** Frames in reading order. Each is 100 wide and already mirrored, so motion runs right to left like the text. */
export const frames = (id: string, seated = false): Stroke[][] => {
  const own = PICTURES[id], pic = own && seated && !own.props ? onChair(own) : own;
  return pic ? pic.poses.map((p) => [...(pic.props ?? []).map((k) => ({ d: PROPS[k], ink: k === 'wall-behind' ? 'plane' as const : 'prop' as const })), { d: 'M2 93H98', ink: 'floor' as const }, ...strokes(p)]) : [];
};

/** Fingerprint of what is really drawn, standing and seated, so a change to a chair or to the drawing code counts too. */
export function artOf(id: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of JSON.stringify([frames(id), frames(id, true)])) { const c = ch.charCodeAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}
/** The picture for a saved move, or nothing when this version of the site draws it differently from what was saved. */
export const savedFrames = (m: { exerciseId: string; art?: string }, seated: boolean) => (m.art && m.art === artOf(m.exerciseId) ? frames(m.exerciseId, seated) : []);
