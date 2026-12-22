/**
 * The seven slots at hand in each category. Whatever is picked from the shelf takes the slot used longest ago, so the
 * things a person actually builds with stay put. Kept per person on this device.
 */
import type { BuildCategory, PropKind, TerrainTool } from "../contracts";
import { PIECES } from "../gen/pieces";
import { PROP_DEFS } from "../props";
import { TERRAIN_TOOLS } from "./build";

export const SLOTS = 7;
export const NARROW_SLOTS = 5;

export interface Bar {
  slots: (string | null)[];
  /** When each slot was last reached for. Higher is more recent. */
  used: number[];
}
export type Hotbar = Record<BuildCategory, Bar>;

const CATEGORIES: readonly BuildCategory[] = ["build", "terrain", "objects", "blueprints"];

const DEFAULTS: Record<BuildCategory, readonly string[]> = {
  build: ["block", "wall", "window", "door", "floor", "roof", "stairs"],
  terrain: ["raise", "lower", "flatten", "add", "remove", "paint", "terrace"] satisfies TerrainTool[],
  objects: ["bench", "lantern-post", "tree-round", "cherry-small", "bush-flower", "fence", "crate"] satisfies PropKind[],
  blueprints: [],
};

const known: Record<BuildCategory, (id: string) => boolean> = {
  build: (id) => Object.hasOwn(PIECES, id),
  terrain: (id) => TERRAIN_TOOLS.some((tool) => tool.id === id),
  objects: (id) => Object.hasOwn(PROP_DEFS, id) && !!PROP_DEFS[id as PropKind].cost,
  // Saved designs come and go, so any short id is kept. A slot whose design has gone shows as empty.
  blueprints: (id) => id.length > 0 && id.length <= 80,
};

function bar(ids: readonly (string | null)[], used: readonly number[] = []): Bar {
  const slots = Array.from({ length: SLOTS }, (_, i) => ids[i] ?? null);
  // Without a history the rightmost slots count as the oldest, so the first picks land at the far end.
  return { slots, used: slots.map((id, i) => (id === null ? 0 : (used[i] ?? SLOTS - i))) };
}

/** Good starting slots. `designs` are the ready made blueprints. */
export function defaultHotbar(designs: readonly string[] = []): Hotbar {
  return { build: bar(DEFAULTS.build), terrain: bar(DEFAULTS.terrain), objects: bar(DEFAULTS.objects), blueprints: bar(designs) };
}

/** Reads a stored hotbar. Anything that cannot be understood falls back, one category at a time. */
export function parseHotbar(raw: string | null, designs: readonly string[] = []): Hotbar {
  const fallback = defaultHotbar(designs);
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? "null");
  } catch {
    return fallback;
  }
  if (!stored || typeof stored !== "object") return fallback;
  const out = { ...fallback };
  for (const category of CATEGORIES) {
    const entry = (stored as Partial<Record<BuildCategory, Partial<Bar>>>)[category];
    if (!entry || !Array.isArray(entry.slots)) continue;
    const seen = new Set<string>();
    const slots = Array.from({ length: SLOTS }, (_, i) => {
      const id: unknown = entry.slots![i];
      if (typeof id !== "string" || seen.has(id) || !known[category](id)) return null;
      seen.add(id);
      return id;
    });
    const used = slots.map((_, i) => {
      const at: unknown = entry.used?.[i];
      return typeof at === "number" && Number.isFinite(at) ? at : 0;
    });
    if (seen.size) out[category] = bar(slots, used);
  }
  return out;
}

const later = (held: Bar): number => Math.max(0, ...held.used) + 1;

/** Marks a slot as just used. */
export function touch(held: Bar, index: number): Bar {
  if (held.slots[index] == null) return held;
  const used = [...held.used];
  used[index] = later(held);
  return { slots: held.slots, used };
}

/** Puts `id` in slot `index`. If it already sat elsewhere, the two change places, so nothing is lost or doubled. */
export function assign(held: Bar, id: string, index: number): Bar {
  if (index < 0 || index >= SLOTS) return held;
  const slots = [...held.slots];
  const used = [...held.used];
  const from = slots.indexOf(id);
  if (from >= 0) {
    slots[from] = slots[index];
    used[from] = used[index];
  }
  slots[index] = id;
  used[index] = later(held);
  return { slots, used };
}

/** Something was chosen from the shelf: it must end up within the `visible` slots, at the cost of the stalest one. */
export function choose(held: Bar, id: string, visible = SLOTS): Bar {
  const at = held.slots.indexOf(id);
  if (at >= 0 && at < visible) return touch(held, at);
  let stalest = 0;
  for (let i = 1; i < visible; i++) if (rank(held, i) < rank(held, stalest)) stalest = i;
  return assign(held, id, stalest);
}

const rank = (held: Bar, i: number): number => (held.slots[i] === null ? -1 : held.used[i]);

export const hotbarKey = (userKey: string): string => `sylf:world:${userKey}:hotbar`;

/** Reaching for storage can itself throw, so it is handed over as a way to get it. */
type Store = () => Pick<Storage, "getItem" | "setItem">;

export function loadHotbar(store: Store, userKey: string, designs: readonly string[] = []): Hotbar {
  try {
    return parseHotbar(store().getItem(hotbarKey(userKey)), designs);
  } catch {
    return defaultHotbar(designs);
  }
}

export function saveHotbar(store: Store, userKey: string, hotbar: Hotbar): void {
  try {
    store().setItem(hotbarKey(userKey), JSON.stringify(hotbar));
  } catch {
    // Private browsing or a full store: the slots last for this visit only.
  }
}
