import { useMemo } from 'react';
import { savedFrames, type Stroke } from '@/lib/library/pictures';
import type { Move } from '@/lib/library/types';

const Shapes = ({ of }: { of: Stroke[] }) => of.map((s, i) => <path key={i} d={s.d} className={`ink-${s.ink}`} />);
const useFrames = (move: Move, seated: boolean) => useMemo(() => savedFrames(move, seated), [move.exerciseId, move.art, seated]);

/** Start on the right, finish on the left. The written steps say the same thing, so screen readers skip it. */
export function Picture({ move, seated }: { move: Move; seated: boolean }) {
  const all = useFrames(move, seated), w = all.length * 100 + (all.length - 1) * 24;
  if (!all.length) return null;
  return (
    <svg className={`picture${all.length === 1 ? ' one' : ''}`} viewBox={`0 0 ${w} 96`} aria-hidden="true">
      {all.map((f, n) => <g key={n} transform={`translate(${w - n * 124} 0) scale(-1 1)`}><Shapes of={f} /></g>)}
      {all.length > 1 && <path className="next-pose" d="M119 50H105M110 45L105 50L110 55" />}
    </svg>
  );
}
/** Only the finished position, for small or decorative places. */
export function Pose({ move, seated, className }: { move: Move; seated: boolean; className: 'figure' | 'thumb' }) {
  const last = useFrames(move, seated).at(-1);
  return last ? <svg className={className} viewBox="0 0 100 96" aria-hidden="true"><g transform="translate(100 0) scale(-1 1)"><Shapes of={last} /></g></svg> : null;
}
