/** Words and choices for Build Mode: what each category offers and which fields its inspector shows. */
import { B, PLACEABLE_BLOCKS, type BlockDef, type ResourceId } from "../blocks";
import type { Bag, BuildCategory, BuildUi, PieceId, TerrainTool } from "../contracts";
import { PIECES } from "../gen/pieces";

export const CATEGORIES: readonly { id: BuildCategory; label: string; heading: string }[] = [
  { id: "build", label: "Build", heading: "Build menu" },
  { id: "terrain", label: "Terrain", heading: "Terrain tools" },
  { id: "objects", label: "Objects", heading: "Objects" },
  { id: "blueprints", label: "Blueprints", heading: "Blueprints" },
];

type Size = BuildUi["size"];
export type Dimension = keyof Size;
export const DIMENSION_LABEL: Record<Dimension, string> = { w: "Width", h: "Height", d: "Depth" };
export const PIECE_IDS = Object.keys(PIECES) as PieceId[];

/** Only the sides a piece lets a person change. */
export const dimensionsOf = (piece: PieceId): Dimension[] => (["w", "h", "d"] as const).filter((side) => PIECES[piece].max[side] > PIECES[piece].min[side]);

export const TERRAIN_TOOLS: readonly { id: TerrainTool; label: string; hint: string }[] = [
  { id: "raise", label: "Raise", hint: "Lift the ground under the brush." },
  { id: "lower", label: "Lower", hint: "Press the ground down." },
  { id: "flatten", label: "Flatten", hint: "Level everything to where you start." },
  { id: "terrace", label: "Terrace", hint: "Shape neat steps into a slope." },
  { id: "add", label: "Add", hint: "Add ground, even over the edge." },
  { id: "remove", label: "Remove", hint: "Carve ground away." },
  { id: "paint", label: "Paint", hint: "Change what the surface is made of." },
  { id: "islet", label: "New islet", hint: "Raise a small floating island nearby." },
];

const TERRAIN_IDS = new Set<number>([B.grass, B.grassLight, B.moss, B.soil, B.soilDark, B.path, B.rock, B.rockCool, B.rockDark, B.sand]);
export const TERRAIN_BLOCKS: readonly BlockDef[] = PLACEABLE_BLOCKS.filter((block) => TERRAIN_IDS.has(block.id));
export const materialsFor = (piece: PieceId): BlockDef[] => PIECES[piece].blocks.flatMap((id) => PLACEABLE_BLOCKS.filter((block) => block.id === id));

export const RESOURCES: readonly { id: ResourceId; label: string }[] = [
  { id: "earth", label: "Earth" }, { id: "timber", label: "Timber" }, { id: "stone", label: "Stone" }, { id: "lumen", label: "Lumen" },
];
export const resourceLabel = (id: ResourceId): string => RESOURCES.find((entry) => entry.id === id)!.label;

export function costLines(cost: Partial<Bag>, have: Bag): { resource: ResourceId; label: string; need: number; have: number }[] {
  return RESOURCES.filter(({ id }) => (cost[id] ?? 0) !== 0).map(({ id, label }) => ({ resource: id, label, need: cost[id]!, have: have[id] }));
}

export const hex = (color: number): string => `#${color.toString(16).padStart(6, "0")}`;
export const metres = (halves: number): string => `${halves / 2} m`;
