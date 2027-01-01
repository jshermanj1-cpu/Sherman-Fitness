export type Family =
  | 'push' | 'squat' | 'core' | 'march' | 'side' | 'hinge' | 'calf' | 'upper-mobility' | 'spine-mobility' | 'posture' | 'arms';
export type Counting = 'reps' | 'total' | 'each side' | 'seconds';
export type Setup = 'floor' | 'wall' | 'chair' | 'counter';

export interface Exercise {
  id: string;
  /** Used after a number, e.g. "10 סקוואטים". Timed moves use `verb` instead. */
  name: string;
  verb?: string;
  counting: Counting;
  family: Family;
  setup: Setup[];
  /** Can be done sitting. */
  seated?: boolean;
  steps: string[];
  /** What counts as one. */
  oneRep: string;
  /** Gentler substitutes, with the share of the original target each one asks for. */
  easier: { id: string; ratio?: number; target?: number }[];
}

/** One line of a published workout. Everything is written out so the saved copy needs no lookups. */
export interface Move {
  exerciseId: string; text: string; target: number; counting: Counting; setup: Setup[]; seated: boolean;
  steps: string[]; oneRep: string;
  /** Fingerprint of the pictures reviewed with this move. A picture that no longer matches is not shown. */
  art?: string;
}
/** `others` is missing only from workouts saved before exercises could be switched. */
export interface Item extends Move { alternatives: Move[]; others?: Move[] }
export interface Card {
  id: string; identity: string; version: number; title: string; family: Family; effort: 'gentle' | 'moderate';
  reserve: boolean; levels: [Item[], Item[], Item[]];
  /** Extra spacing asked for by a reviewer: not within `days` days of these families. */
  spacing?: { families: Family[]; days: number };
}
