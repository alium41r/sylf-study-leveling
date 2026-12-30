/**
 * Sylf World's block palette. Every voxel in every grid (terrain, buildings, trees, characters) is one of these ids.
 * Colours are sRGB hex values taken from the approved art sheets; light and weather change how they look, never the values.
 * Ids are stored in saved islands, so never renumber or reuse one: append only.
 */
export type ResourceId = "earth" | "timber" | "stone" | "lumen";

export interface BlockDef {
  id: number;
  key: string;
  label: string;
  color: number;
  /** What a cell of this block is built from. Null blocks belong to authored models and cannot be placed by a player. */
  resource: ResourceId | null;
  /** Emits its own light at dusk and night (windows, lanterns). */
  glow?: boolean;
  /** Tonal variation between neighbouring cells, 0 to 1. Defaults to 0.35. */
  grain?: number;
}

const list: BlockDef[] = [];
function block(id: number, key: string, label: string, color: number, resource: ResourceId | null, extra: Partial<BlockDef> = {}): number {
  list[id] = { id, key, label, color, resource, ...extra };
  return id;
}

export const AIR = 0;
export const B = {
  // Terrain
  grass: block(1, "grass", "Grass", 0x7fa03a, "earth"),
  grassLight: block(2, "grass-light", "Meadow grass", 0x93b04a, "earth"),
  moss: block(3, "moss", "Moss", 0x5f7a3c, "earth"),
  soil: block(4, "soil", "Terracotta soil", 0xb06b45, "earth"),
  soilDark: block(5, "soil-dark", "Deep soil", 0x8a5138, "earth"),
  path: block(6, "path", "Clay path", 0xb87a50, "earth"),
  rock: block(7, "rock", "Warm rock", 0x988679, "stone"),
  rockCool: block(8, "rock-cool", "Cool rock", 0x757881, "stone"),
  rockDark: block(9, "rock-dark", "Root rock", 0x5f5560, "stone"),
  sand: block(10, "sand", "Pale sand", 0xd9c096, "earth"),
  // Masonry
  stone: block(16, "stone", "Cut stone", 0xa39a90, "stone", { grain: 0.6 }),
  cobble: block(17, "cobble", "Cobblestone", 0x86838a, "stone", { grain: 1 }),
  sandstone: block(18, "sandstone", "Sandstone", 0xc9a882, "stone", { grain: 0.5 }),
  brick: block(19, "brick", "Clay brick", 0xb5654a, "earth", { grain: 0.8 }),
  plaster: block(20, "plaster", "Cream plaster", 0xeadfc6, "earth", { grain: 0.15 }),
  slate: block(21, "slate", "Dark slate", 0x4b4a55, "stone"),
  // Timber
  timber: block(32, "timber", "Warm timber", 0xb8703c, "timber", { grain: 0.5 }),
  plank: block(33, "plank", "Pine plank", 0xc58f53, "timber", { grain: 0.6 }),
  darkwood: block(34, "darkwood", "Dark wood", 0x624334, "timber", { grain: 0.5 }),
  vermilion: block(35, "vermilion", "Vermilion wood", 0xd2492f, "timber", { grain: 0.2 }),
  // Roofs and cloth
  tile: block(48, "tile", "Teal roof tile", 0x4f8a90, "earth", { grain: 0.4 }),
  tileDark: block(49, "tile-dark", "Teal roof shade", 0x3a6a72, "earth", { grain: 0.4 }),
  clothMint: block(50, "cloth-mint", "Mint cloth", 0xcfe5d6, "timber", { grain: 0.1 }),
  clothLilac: block(51, "cloth-lilac", "Lilac cloth", 0xd9c2e2, "timber", { grain: 0.1 }),
  clothRose: block(52, "cloth-rose", "Rose cloth", 0xdc8f96, "timber", { grain: 0.1 }),
  // Foliage
  leaf: block(64, "leaf", "Leaf", 0x5c9434, "earth", { grain: 0.6 }),
  leafDark: block(65, "leaf-dark", "Forest leaf", 0x3f7440, "earth", { grain: 0.6 }),
  sakura: block(66, "sakura", "Cherry blossom", 0xf1afc1, "earth", { grain: 0.5 }),
  sakuraLight: block(67, "sakura-light", "Pale blossom", 0xffd0c6, "earth", { grain: 0.4 }),
  sakuraDark: block(68, "sakura-dark", "Deep blossom", 0xce8c8e, "earth", { grain: 0.4 }),
  gold: block(69, "gold", "Golden leaf", 0xefb23f, "earth", { grain: 0.6 }),
  goldLight: block(70, "gold-light", "Sunlit leaf", 0xf7cc5a, "earth", { grain: 0.5 }),
  amber: block(71, "amber", "Amber leaf", 0xe19f45, "earth", { grain: 0.5 }),
  goldwood: block(72, "goldwood", "Golden trunk", 0xa8662f, "timber", { grain: 0.7 }),
  flowerRed: block(73, "flower-red", "Red petals", 0xd8453f, "earth", { grain: 0.1 }),
  flowerWhite: block(74, "flower-white", "White petals", 0xf6f1e4, "earth", { grain: 0.1 }),
  flowerYellow: block(75, "flower-yellow", "Yellow petals", 0xf3c93c, "earth", { grain: 0.1 }),
  // Light
  window: block(80, "window", "Paper window", 0xffd58a, "lumen", { glow: true, grain: 0.05 }),
  lantern: block(81, "lantern", "Lantern glass", 0xffc65e, "lumen", { glow: true, grain: 0 }),
  magic: block(82, "magic", "Sky glass", 0x9ed5cf, "lumen", { glow: true, grain: 0.1 }),
  // Sets sold in the Market (market/catalog.ts, BLOCK_SETS)
  marble: block(96, "marble", "White marble", 0xeceae6, "stone", { grain: 0.35 }),
  marbleDark: block(97, "marble-dark", "Dark marble", 0x3b3f4a, "stone", { grain: 0.35 }),
  brass: block(98, "brass", "Brass", 0xc79a3e, "stone", { grain: 0.15 }),
  seaGlass: block(99, "sea-glass", "Sea glass", 0x7cc7b8, "stone", { grain: 0.2 }),
  coral: block(100, "coral", "Coral", 0xe9836b, "earth", { grain: 0.6 }),
  driftwood: block(101, "driftwood", "Driftwood", 0xb3a48f, "timber", { grain: 0.7 }),
  terracotta: block(102, "terracotta", "Terracotta", 0xc96f4a, "earth", { grain: 0.3 }),
  lavender: block(103, "lavender", "Lavender", 0x9b86cf, "earth", { grain: 0.6 }),
  ivy: block(104, "ivy", "Ivy", 0x2f6b4a, "earth", { grain: 0.7 }),
  midnight: block(105, "midnight", "Midnight stone", 0x1f2747, "stone", { grain: 0.4 }),
  starGlass: block(106, "star-glass", "Star glass", 0xbcd4ff, "lumen", { glow: true, grain: 0.1 }),
  moonstone: block(107, "moonstone", "Moonstone", 0xc9cfe6, "stone", { grain: 0.35 }),
} as const;

export const BLOCKS: readonly (BlockDef | undefined)[] = list;
export const BLOCK_LIST: readonly BlockDef[] = list.filter(Boolean);
export const PLACEABLE_BLOCKS: readonly BlockDef[] = BLOCK_LIST.filter((entry) => entry.resource !== null);
export const isBlock = (id: number): boolean => id === AIR || !!list[id];
