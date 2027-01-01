import { frames } from '@/lib/library/pictures';

/** Start on the right, finish on the left. The written steps say the same thing, so screen readers skip it. */
export function Picture({ id, seated = false }: { id: string; seated?: boolean }) {
  const all = frames(id, seated), w = all.length * 100 + (all.length - 1) * 24;
  if (!all.length) return null;
  return (
    <svg className={`picture${all.length === 1 ? ' one' : ''}`} viewBox={`0 0 ${w} 96`} aria-hidden="true">
      {all.map((f, n) => <g key={n} transform={`translate(${w - n * 124} 0) scale(-1 1)`}>{f.map((s, i) => <path key={i} d={s.d} className={`ink-${s.ink}`} />)}</g>)}
      {all.length > 1 && <path className="next-pose" d="M119 50H105M110 45L105 50L110 55" />}
    </svg>
  );
}
