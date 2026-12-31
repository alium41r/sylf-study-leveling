/** What the story has done to the world so far: which lights burn, how the golden tree looks and how cold the sky is. */
import { REGIONS } from "../render/material";

export interface WorldMood {
  /** How brightly each region's windows and lamps burn, indexed as `REGIONS`. Under a half is dark. */
  lit: number[];
  /** The golden tree: brightness, its own light, the share of the crown gone and how brown the rest is. */
  tree: { dim: number; glow: number; bare: number; brown: number };
  /** How thickly leaves fall from it, 0 to 1. */
  petals: number;
  /** A cool haze early on, 0 to 1; under 0 the light is warmer than usual. */
  haze: number;
  /** The dark chapter's cold grey sky, 0 to 1. */
  gloom: number;
  /** How drained of colour everything is, 0 to 1. */
  drain: number;
  /** Small lanterns over the plaza after dusk, and smoke from a finished cottage. */
  lanterns: boolean;
  smoke: boolean;
}

/** A window not yet lit: dark glass, and no glow. */
const UNLIT = 0.12;

/** By the chapter under way: 0 before the opening, 8 once the story is told. Each finished chapter fills the tree in. */
const TREE = [
  { dim: 0.86, glow: 0.02, bare: 0.75, brown: 0.5 },
  { dim: 0.86, glow: 0.02, bare: 0.75, brown: 0.5 },
  { dim: 0.92, glow: 0.05, bare: 0.56, brown: 0.32 },
  { dim: 0.96, glow: 0.09, bare: 0.4, brown: 0.2 },
  { dim: 0.98, glow: 0.13, bare: 0.26, brown: 0.1 },
  { dim: 0.45, glow: 0, bare: 0.8, brown: 0.9 },
  { dim: 1, glow: 0.17, bare: 0.14, brown: 0 },
  { dim: 1.02, glow: 0.22, bare: 0.05, brown: 0 },
  { dim: 1.08, glow: 0.42, bare: 0, brown: 0 },
] as const;
const PETALS = [0, 0.04, 0.12, 0.22, 0.34, 0, 0.5, 0.66, 1] as const;
const HAZE = [1, 1, 0.75, 0.5, 0.25, 0, 0, -0.25, -0.5] as const;
/** The colour has not all come back yet in the early chapters. */
const FADED = [0.4, 0.4, 0.28, 0.17, 0.08, 0.82, 0, 0, 0] as const;

/**
 * `chapter` is the one under way, 1 to 7, or 8 once the story is told. `started` is false until the opening has been heard.
 * Chapter 5 is the dark one: everything but the lamp by the book and the Library goes out until it ends.
 */
export function moodFor(chapter: number, started: boolean): WorldMood {
  const at = started ? Math.min(8, Math.max(1, chapter)) : 0;
  const dark = at === 5;
  const burns = (from: number): number => (dark ? 0 : at >= from ? 1 : UNLIT);
  const lit = new Array<number>(Object.keys(REGIONS).length).fill(1);
  lit[REGIONS.plaza] = burns(2);
  lit[REGIONS.bridges] = burns(3);
  // The Library is read in from the first day, so its lamps are only dim until its windows are lit, and then brighter.
  // It is where the dark chapter's hours are studied, so it keeps its light and its colour.
  lit[REGIONS.library] = dark ? 1 : at >= 4 ? 1.5 : 0.55;
  lit[REGIONS.market] = burns(6);
  // The far lamp is seen burning when chapter 4 starts, and stays so.
  lit[REGIONS.far] = burns(4);
  // What a person has built works from the start, except in the dark.
  lit[REGIONS.home] = dark ? 0 : 1;
  lit[REGIONS.tree] = dark ? 0 : 1;
  return {
    lit,
    tree: TREE[at],
    petals: PETALS[at],
    haze: dark ? 0 : HAZE[at],
    gloom: dark ? 1 : 0,
    drain: FADED[at],
    lanterns: at === 8,
    smoke: at >= 3 && !dark,
  };
}
