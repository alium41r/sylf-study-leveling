/**
 * Market goods that work outside Sylf World as well. Pure data: the rest of Sylf imports it to ask "is this theirs?" and to say
 * where a locked thing is sold. What a person has comes from GET /api/world/goods.
 */

/** Bought more than once, kept in stock, and used up. */
export type SupplyId = "good:streak-shield" | "good:warm-tea" | "good:day-off" | "good:candle";
/** The most of each a person may keep, so nobody can store up a year of missed weeks. */
export const SUPPLY_LIMITS: Readonly<Record<SupplyId, number>> = {
  "good:streak-shield": 2,
  "good:warm-tea": 3,
  "good:day-off": 2,
  "good:candle": 5,
};

/** Bought once and kept. */
export type StudyGoodId = "good:camera" | "good:sounds" | "good:desk-pet" | "theme:lantern-night" | "theme:golden-tree" | "theme:moon-garden" | "unlock:skybreak" | "unlock:liquid" | "unlock:arcane";

/**
 * A lit candle burns for a day. Study settled while it burns earns this much extra XP a minute (study itself pays 10), up to the
 * most minutes. One burns at a time, and one can be lit per local day.
 */
export const CANDLE = { hours: 24, xpPerMinute: 5, maxMinutes: 120 } as const;

/** The answer of GET /api/world/goods. */
export interface WorldGoods {
  /** Everything bought once or earned, as ids. */
  owned: string[];
  stock: Record<SupplyId, number>;
  /** The burning candle, with the minutes it has counted so far. */
  candle: { litAt: string; endsAt: string; minutes: number } | null;
}
