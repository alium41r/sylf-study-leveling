import type { CelebrationKind, CelebrationStyle } from "./styles";

/** Every beat of every sequence, in seconds. The canvas, the page pieces and the words all read these, so they cannot drift apart. */

export const STARFALL = { loosen: 0.55, gather: 1.2, impact: 2.05, number: 2.5, hang: 3.0, hung: 3.75 } as const;
export const GATE = { collapse: 1.1, seed: 1.95, reveal: 2.15, lanterns: 2.45, lanternsEnd: 4.0, seam: 4.25, open: 4.8, opened: 6.2, through: 6.75, rank: 6.95 } as const;
export const INHALE = { drift: 0.1, pull: 0.45, gone: 1.2, burst: 1.65, back: 2.75 } as const;
export const SKYBREAK = { cracks: [0.3, 0.75, 1.2], leak: 1.35, shatter: 1.85, fallen: 3.6, rise: 2.5, risen: 4.7, flare: 4.75 } as const;

export interface CelebrationTiming {
  /** When the words come in. */
  words: number;
  /** When everything has landed. Skipping jumps here. */
  settled: number;
  /** When it closes by itself. */
  end: number;
}

const TIMINGS: Record<CelebrationStyle, Record<CelebrationKind, CelebrationTiming>> = {
  starfall: {
    level: { words: 2.55, settled: 3.8, end: 7 },
    rank: { words: 7.45, settled: 8.7, end: 15 },
  },
  skybreak: {
    level: { words: 2.05, settled: 3, end: 6 },
    rank: { words: 4.95, settled: 6.1, end: 13 },
  },
};

export const celebrationTiming = (style: CelebrationStyle, kind: CelebrationKind): CelebrationTiming => TIMINGS[style][kind];
