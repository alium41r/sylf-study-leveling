/** What the story has done to the world so far: which lights burn, how the golden tree looks and how cold the sky is. */
import { REGIONS } from "../render/material";

export interface WorldMood {
  /** How brightly each region's windows and lamps burn, indexed as `REGIONS`. */
  lit: number[];
  /** The golden tree's colour (1 is itself) and its own light. */
  treeDim: number;
  treeGlow: number;
  /** How thickly leaves fall from it, 0 to 1. */
  petals: number;
  /** A colder sky, 0 to 1. */
  gloom: number;
}

/** A window that has not been lit yet keeps a little of its warmth, so a house is never a black hole. */
const UNLIT = 0.12;

/**
 * `chapter` is the one under way, 1 to 7, or 8 once the story is told. `started` is false until the opening has been heard.
 * Chapter 5 is the dark one: everything but the lamp by the book goes out until it ends.
 */
export function moodFor(chapter: number, started: boolean): WorldMood {
  const at = started ? Math.min(8, Math.max(1, chapter)) : 0;
  const dark = at === 5;
  const burns = (from: number): number => (dark ? 0 : at >= from ? 1 : UNLIT);
  const lit = new Array<number>(Object.keys(REGIONS).length).fill(1);
  lit[REGIONS.plaza] = burns(2);
  lit[REGIONS.bridges] = burns(3);
  lit[REGIONS.library] = burns(4);
  lit[REGIONS.market] = burns(6);
  // The far lamp is seen burning when chapter 4 starts, and stays so.
  lit[REGIONS.far] = burns(4);
  // A person's own lamps work from their first page on.
  lit[REGIONS.home] = burns(2);
  lit[REGIONS.tree] = dark ? 0 : 1;
  return {
    lit,
    treeDim: dark ? 0.38 : at === 0 ? 0.8 : 1,
    treeGlow: dark ? 0 : Math.min(0.3, at * 0.038),
    petals: dark ? 0 : at / 8,
    gloom: dark ? 1 : 0,
  };
}
