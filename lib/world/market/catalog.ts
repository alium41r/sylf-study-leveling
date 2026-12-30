/**
 * Everything Sylf World sells or gives, and what is free. Pure data, safe to import in the browser; the server charges by
 * this file and nothing the browser says about a price is ever read.
 *
 * Ids: "material:…", "design:…" (blueprints), "prop:…" (objects), "wear:…" (clothes), "pet:…", "quest:…",
 * "tool:…", "blocks:…" (sets of blocks), and goods for the rest of Sylf ("good:…", "theme:…", "unlock:…", see goods.ts). Jobs are not
 * sold here: they are taken from story/jobs.ts.
 */
import type { Bag, PropKind, WearSlot } from "../contracts";
import { BLUEPRINTS } from "../gen/blueprints";
import { PROP_DEFS } from "../props";
import { SUPPLY_LIMITS, type StudyGoodId, type SupplyId } from "./goods";
import { SIDE_QUESTS } from "../story/sidequests";

export type MarketGroup = "studies" | "materials" | "tools" | "blocks" | "designs" | "furniture" | "clothes" | "flight" | "pet" | "quests";
export interface MarketItem {
  sku: string;
  group: MarketGroup;
  name: string;
  about: string;
  /** In Sylph. */
  price: number;
  level: number;
  /** Bought at most once. Materials can be bought again and again. */
  once: boolean;
  gives: { bag?: Partial<Bag>; items?: readonly string[]; supply?: SupplyId };
  /** Where in Sylf it is used, when that is outside World. */
  where?: string;
}

/** The most bundles of a material one purchase may take. */
export const MAX_QUANTITY = 50;
/** The most of an item one purchase may take. */
export const maxQuantityOf = (entry: MarketItem): number => (entry.once ? 1 : entry.gives.supply ? SUPPLY_LIMITS[entry.gives.supply] : MAX_QUANTITY);

const item = (sku: string, group: MarketGroup, name: string, about: string, price: number, level = 1): MarketItem =>
  ({ sku, group, name, about, price, level, once: true, gives: { items: [sku] } });
const material = (id: keyof Bag, name: string, about: string, price: number, amount: number): MarketItem =>
  ({ sku: `material:${id}`, group: "materials", name, about, price, level: 1, once: false, gives: { bag: { [id]: amount } } });

/*
 * Prices follow what people really earn. Most Sylph comes from levels, not minutes: each one pays 300 times its number, so an hour
 * of study brings in about 1,000 at level 3, 1,800 at level 10 and 2,700 at level 25. An hour at level 10 buys three bundles
 * each of earth, timber and stone.
 */
const MATERIALS = [
  material("earth", "Earth", "120 earth, for gardens and ground.", 200, 120),
  material("timber", "Timber", "100 timber, for walls and floors.", 200, 100),
  material("stone", "Stone", "80 stone, for paths and chimneys.", 200, 80),
  material("lumen", "Lumen", "5 lumen, for anything that glows.", 400, 5),
];

const supply = (sku: SupplyId, name: string, about: string, where: string, price: number, level: number): MarketItem =>
  ({ sku, group: "studies", name, about, where, price, level, once: false, gives: { supply: sku } });
const study = (sku: StudyGoodId, name: string, about: string, where: string, price: number, level: number): MarketItem =>
  ({ ...item(sku, "studies", name, about, price, level), where });

/** Things that help with studying itself, everywhere in Sylf. */
const STUDIES = [
  supply("good:candle", "Keeper's candle", "Light it, then study. For a day, up to two hours of study earn half as much XP again.", "Light it here or beside the timer", 1200, 2),
  supply("good:streak-shield", "Streak shield", "Covers one missed week, so your streak carries on. It is used by itself.", "Your weekly streak", 3000, 3),
  supply("good:warm-tea", "Warm tea", "If you miss a day, it takes the damage and gives back 50 health. It is used by itself.", "Your health", 1500, 2),
  supply("good:day-off", "A day off", "One more rest day in a week that already has one. Quests move out of the way.", "Your calendar", 2500, 4),
  study("good:camera", "Keeper's camera", "Take pictures in World, and hang them behind your focus timer.", "World and the focus timer", 2500, 3),
  study("good:sounds", "World sounds", "The Library hearth, rain on the glade, crickets at night and the falls, to study to.", "Sounds in the focus timer", 3000, 4),
  study("good:desk-pet", "Desk companion", "Your pet sleeps beside the timer while you study, and wakes up for the break.", "The focus timer", 4000, 6),
  study("theme:lantern-night", "Lantern Night", "Deep blue and warm lamplight, for all of Sylf.", "Settings, Appearance", 5000, 5),
  study("theme:golden-tree", "Golden Tree", "Honey, bark and old gold, for all of Sylf.", "Settings, Appearance", 5000, 7),
  study("theme:moon-garden", "Moon Garden", "Pale lilac and blossom, for all of Sylf.", "Settings, Appearance", 5000, 9),
  study("unlock:liquid", "Liquid Glass", "The glass theme, for all of Sylf.", "Settings, Appearance", 4000, 4),
  study("unlock:arcane", "Arcane", "The theme of inlaid gold, for all of Sylf.", "Settings, Appearance", 4000, 6),
  study("unlock:skybreak", "Skybreak", "A second level-up animation: the page breathes in, and a new rank breaks the sky open.", "Settings, Appearance", 6000, 8),
];

/** New ways to build. Every tool that Build Mode already had stays free. */
const TOOLS = [
  item("tool:mirror", "tools", "Mirror", "Build one side, and the other side builds itself.", 3500, 5),
  item("tool:roller", "tools", "Paint roller", "Changes a whole wall from one block to another in one go.", 2500, 3),
];

/** Sets of extra building blocks, by block key. Placing them still costs materials. */
export const BLOCK_SETS: Readonly<Record<string, readonly string[]>> = {
  "blocks:marble": ["marble", "marble-dark", "brass"],
  "blocks:sea": ["sea-glass", "coral", "driftwood"],
  "blocks:garden": ["terracotta", "lavender", "ivy"],
  "blocks:night": ["midnight", "star-glass", "moonstone"],
};
const BLOCKS_FOR_SALE = [
  item("blocks:garden", "blocks", "Garden set", "Terracotta, lavender and ivy.", 1500, 3),
  item("blocks:sea", "blocks", "Sea set", "Sea glass, coral and driftwood.", 2000, 5),
  item("blocks:marble", "blocks", "Marble set", "White marble, dark marble and brass.", 3000, 8),
  item("blocks:night", "blocks", "Night set", "Midnight stone, moonstone, and star glass that glows.", 4500, 12),
];

const FREE_DESIGNS = ["cozy-cottage", "stone-well-garden", "garden-gazebo"];
const DESIGN_PRICES: Record<string, [price: number, level: number]> = {
  "arched-bridge": [1500, 4],
  "market-stall-corner": [2000, 5],
  "lookout-tower": [5000, 9],
  "forest-shrine": [9000, 14],
};
const DESIGNS = BLUEPRINTS.filter((design) => Object.hasOwn(DESIGN_PRICES, design.id)).map((design) =>
  item(`design:${design.id}`, "designs", design.name, design.summary, ...DESIGN_PRICES[design.id]),
);

// The well is free because the free courtyard garden is built around one.
const FREE_FURNITURE: readonly PropKind[] = ["bench", "lantern-post", "fence", "planter", "pots", "crate", "barrel", "signpost", "chair", "bed", "rug", "desk", "bookshelf", "table-small", "stool", "well"];
const FURNITURE_PRICES: Partial<Record<PropKind, [price: number, level: number]>> = {
  "floor-cushion": [300, 2],
  "table-low": [400, 2],
  armchair: [700, 3],
  "table-round": [700, 3],
  "bookcase-low": [900, 4],
  "floor-lamp": [900, 4],
  pillar: [1000, 5],
  "book-cart": [1000, 5],
  globe: [1200, 5],
  sofa: [1500, 6],
  carrel: [1800, 7],
  "bookcase-tall": [2200, 8],
  "table-long": [2400, 8],
  fountain: [3500, 10],
  torii: [4500, 12],
};
const FURNITURE = (Object.entries(FURNITURE_PRICES) as [PropKind, [number, number]][]).map(([kind, [price, level]]) =>
  item(`prop:${kind}`, "furniture", PROP_DEFS[kind].label, "Opens it in Build Mode. Each one you place still costs materials.", price, level),
);

export interface Wearable { id: string; name: string; slot: WearSlot; about: string }
const wearable = (id: string, slot: WearSlot, name: string, about: string): Wearable => ({ id: `wear:${id}`, slot, name, about });
export const WEARABLES: readonly Wearable[] = [
  wearable("hat-wool", "head", "Woollen hat", "Warm over the ears."),
  wearable("scarf-green", "neck", "Green scarf", "The colour of new leaves."),
  wearable("satchel", "back", "Satchel", "Room for a book and something to eat."),
  wearable("cape-plain", "back", "Plain cape", "It moves when you glide."),
  wearable("hat-ribbon", "head", "Big ribbon", "A very large bow. Nobody will miss you."),
  wearable("lantern-belt", "back", "Lantern belt", "A small light that follows you about."),
  wearable("crown-flower", "head", "Flower crown", "Picked this morning. It never wilts."),
  wearable("hat-explorer", "head", "Explorer's hat", "A wide brim, for high places."),
  wearable("cap-scholar", "head", "Scholar's cap", "The tassel is on the correct side."),
  wearable("headphones", "head", "Big headphones", "Do not disturb, but friendly."),
  wearable("scarf-star", "neck", "Star scarf", "Long, dark, and full of small lights."),
  wearable("pack-books", "back", "Stack of books", "Tied with string. You will read them all."),
  wearable("wings-paper", "back", "Paper wings", "Folded from pages you have finished."),
  wearable("glider-sakura", "glider", "Blossom glider", "Pale pink sails."),
  wearable("glider-paper", "glider", "Paper plane", "Somebody's old homework, much improved."),
  wearable("glider-dusk", "glider", "Dusk glider", "Dark sails with a gold edge."),
  wearable("trail-petals", "trail", "Petals", "They fall behind you as you run and glide."),
  wearable("trail-stars", "trail", "Stars", "A line of light through the air."),
  // Rewards. These are never sold.
  wearable("scarf-red", "neck", "Red scarf", "The same red as a certain mitten."),
  wearable("hat-cat", "head", "Cat-ear hat", "Given by someone who was right about the cat."),
  wearable("hat-straw", "head", "Straw hat", "A gardener's second best."),
  wearable("cape-dusk", "back", "Dusk cape", "It waited behind the Library door."),
  wearable("cape-night", "back", "Night cape", "Dark blue, with stars."),
  wearable("hood-keeper", "head", "Keeper's hood", "Yours. It always was."),
];

const clothes = (id: string, price: number, level = 1): MarketItem => {
  const wear = WEARABLES.find((entry) => entry.id === `wear:${id}`)!;
  return item(wear.id, "clothes", wear.name, wear.about, price, level);
};
const CLOTHES = [clothes("hat-wool", 500), clothes("scarf-green", 400), clothes("satchel", 1000, 3), clothes("cape-plain", 2000, 5), clothes("hat-ribbon", 1400, 4), clothes("lantern-belt", 4000, 10),
  clothes("crown-flower", 900, 2), clothes("hat-explorer", 1600, 4), clothes("headphones", 2400, 6), clothes("cap-scholar", 5000, 12), clothes("scarf-star", 3200, 9), clothes("pack-books", 1800, 5), clothes("wings-paper", 8000, 15)];
const flight = (id: string, price: number, level: number): MarketItem => ({ ...clothes(id, price, level), group: "flight" });
const FLIGHT = [flight("glider-sakura", 2500, 4), flight("glider-paper", 3000, 6), flight("glider-dusk", 6000, 11), flight("trail-petals", 3500, 7), flight("trail-stars", 7000, 13)];

const PET = [
  item("pet:scarf-pet", "pet", "Little scarf", "For your pet, when the wind gets up.", 600),
  item("pet:bell", "pet", "Small bell", "So you can hear them coming.", 400),
  item("pet:ribbon-pet", "pet", "Ribbon", "Tied with great care, and soon crooked.", 500),
];

const QUESTS: MarketItem[] = SIDE_QUESTS.map((quest) => item(`quest:${quest.id}`, "quests", quest.title, quest.about, quest.price, quest.level));

/** What the Market lists. Things that can only be earned are not here. */
export const MARKET: readonly MarketItem[] = [...STUDIES, ...MATERIALS, ...TOOLS, ...BLOCKS_FOR_SALE, ...DESIGNS, ...FURNITURE, ...CLOTHES, ...FLIGHT, ...PET, ...QUESTS];

/** Objects a chapter gives and nothing sells. Reward clothes are the WEARABLES that MARKET does not list. */
export const REWARD_PROPS: readonly string[] = ["prop:pet-bed", "prop:keeper-lamp"];

const FREE: ReadonlySet<string> = new Set([
  ...FREE_DESIGNS.map((id) => `design:${id}`),
  ...Object.values(PROP_DEFS).filter((def) => def.cost && (def.group === "nature" || FREE_FURNITURE.includes(def.kind))).map((def) => `prop:${def.kind}`),
]);

const BY_SKU: ReadonlyMap<string, MarketItem> = new Map(MARKET.map((entry) => [entry.sku, entry]));

export const itemOf = (sku: string): MarketItem | null => BY_SKU.get(sku) ?? null;
export const isFree = (sku: string): boolean => FREE.has(sku);
/** Whether a person with these purchases and rewards may use something. */
export const isOwned = (owned: readonly string[], sku: string): boolean => FREE.has(sku) || owned.includes(sku);
