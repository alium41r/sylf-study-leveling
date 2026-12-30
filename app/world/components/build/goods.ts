/** What the Market sells to builders: which of it this person has, and what to say about the rest. */
import type { WorldEngine } from "@/lib/world/contracts";
import { itemOf } from "@/lib/world/market/catalog";
import { SETS } from "@/lib/world/ui/sets";
import { useWorld } from "../../useWorld";

const NONE: readonly string[] = [];
export const useOwned = (engine: WorldEngine): readonly string[] => useWorld(engine, (s) => s.story?.owned ?? NONE);

export interface Good { sku: string; name: string; price: string; colors: readonly number[] }

export function goodOf(sku: string): Good {
  const item = itemOf(sku)!;
  return { sku, name: item.name, price: item.price.toLocaleString("en-GB"), colors: SETS.find((set) => set.sku === sku)?.blocks.map((block) => block.color) ?? [] };
}
