/** One small line-icon family. Always next to words, so screen readers skip them. */
const PATHS = {
  today: 'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  team: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.8 3.5 2.8 3.5 5.6',
  progress: 'M6.5 5h11a3 3 0 0 1 3 3v9.500a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.500 10h17M8 3v4M16 3v4M9 15l2 2 4-4',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c0-4 3.300-6.500 7.500-6.500s7.500 2.500 7.500 6.500',
  swap: 'M4 8h13l-3.500-3.500M20 16H7l3.500 3.500', check: 'M5 12.500l4.500 4.500L19 7.500', how: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.01',
  praise: 'M7 11l4-7a2 2 0 0 1 2.500 2.500L12.500 10H18a2 2 0 0 1 2 2.400l-1.200 6A2 2 0 0 1 16.800 20H7zM3.500 11H7v9H3.500z',
  award: 'M12 14.500a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11zM8.500 13.300L7 21l5-2.700L17 21l-1.500-7.700',
} as const;
export const Icon = ({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) =>
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;
