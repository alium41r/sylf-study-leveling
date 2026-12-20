import type { SkyStar, StudyStar } from "@/lib/celebration/sky";

/** What every scene is told about the moment it celebrates. */
export interface SceneInput {
  level: number;
  previousLevel: number;
  /** The rank as it is shown, such as "C" or "MONARCH". */
  rank: string;
  previousRank: string;
  /** 1..8 on the rank ladder. */
  tier: number;
  /** The CSS font stack of the theme's voice. */
  voice: string;
  /** The theme's accent, in linear light. */
  accent: readonly [number, number, number];
  /** One star per level, newest last. */
  stars: readonly SkyStar[];
  /** Recent study sessions. Empty until they load, and it may stay empty. */
  study: () => readonly StudyStar[];
}

export interface Scene {
  resize(width: number, height: number): void;
  /** Draws the moment `t`, in seconds. Any moment can be drawn at any time. */
  render(t: number): void;
}

/** The same hue at full strength, for light that has to carry on a dark sky. */
export function glowOf([r, g, b]: readonly [number, number, number]): [number, number, number] {
  const peak = Math.max(r, g, b, 0.02);
  return [0.12 + (0.88 * r) / peak, 0.12 + (0.88 * g) / peak, 0.12 + (0.88 * b) / peak];
}

/** A neighbouring hue, so a one-accent sky still has depth. */
export const beside = ([r, g, b]: readonly [number, number, number]): [number, number, number] => [b * 0.55 + r * 0.25, r * 0.25 + g * 0.45, b * 0.7 + g * 0.3];
