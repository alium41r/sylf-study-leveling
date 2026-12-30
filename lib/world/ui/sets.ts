/** The block sets the Market sells, as blocks. Pure data, so the interface and the building code can both ask. */
import { BLOCK_LIST, type BlockDef } from "../blocks";
import { BLOCK_SETS } from "../market/catalog";

export const SETS: readonly { sku: string; blocks: readonly BlockDef[] }[] = Object.entries(BLOCK_SETS).map(([sku, keys]) => ({
  sku,
  blocks: keys.flatMap((key) => BLOCK_LIST.filter((block) => block.key === key)),
}));
export const SET_BLOCKS: ReadonlySet<number> = new Set(SETS.flatMap((set) => set.blocks.map((block) => block.id)));
