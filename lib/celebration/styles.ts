/**
 * Celebration styles (web): which pair of level-up and rank-up sequences plays.
 *
 * Per device, like Super Simple: it describes how this screen celebrates, not anything about the account. Pure TypeScript, so it
 * is tested without a renderer. The React store is app/components/celebration/preference.ts.
 */

import { RANK_LADDER } from "@/lib/game-engine";

export const CELEBRATION_STORAGE_KEY = "sylf.web.celebration.v1";

export type CelebrationStyle = "starfall" | "skybreak";
export type CelebrationKind = "level" | "rank";

export const DEFAULT_CELEBRATION_STYLE: CelebrationStyle = "starfall";

export interface CelebrationStyleInfo {
  id: CelebrationStyle;
  name: string;
  level: string;
  rank: string;
  detail: string;
}

export const CELEBRATION_STYLES: readonly CelebrationStyleInfo[] = [
  { id: "starfall", name: "Starfall", level: "Starfall", rank: "The Gate", detail: "Your sessions fall as stars. A new rank opens the Gate." },
  { id: "skybreak", name: "Skybreak", level: "The Inhale", rank: "Skybreak", detail: "The page breathes in. A new rank breaks the sky open." },
];

/** A stored value, or the default. Never throws. */
export function parseCelebrationStyle(raw: string | null | undefined): CelebrationStyle {
  return CELEBRATION_STYLES.find((style) => style.id === raw)?.id ?? DEFAULT_CELEBRATION_STYLE;
}

/** Where a rank sits on the ladder: 1 is E, 8 is Monarch. Unknown ranks are 1. */
export function rankTier(rank: string | undefined): number {
  const name = (rank ?? "").trim().toUpperCase();
  const index = RANK_LADDER.findIndex((rung) => rung.display === name);
  return index < 0 ? 1 : RANK_LADDER.length - index;
}
