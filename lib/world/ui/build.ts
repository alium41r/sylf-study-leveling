/** Build Mode's words and choices, and the plain sums behind its layout. */
import { B, PLACEABLE_BLOCKS, type BlockDef, type ResourceId } from "../blocks";
import { SET_BLOCKS, SETS } from "./sets";
import type { Bag, BuildCategory, BuildUi, PieceId, ScreenAnchor, TerrainTool } from "../contracts";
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
/** What a piece can be made of, with the sets a person has bought after the rest. Sets they have not bought never appear. */
export function materialsFor(piece: PieceId, owned: readonly string[] = []): BlockDef[] {
  const plain = PIECES[piece].blocks.filter((id) => !SET_BLOCKS.has(id)).flatMap((id) => PLACEABLE_BLOCKS.filter((block) => block.id === id));
  return [...plain, ...SETS.filter((set) => owned.includes(set.sku)).flatMap((set) => set.blocks)];
}

export const RESOURCES: readonly { id: ResourceId; label: string }[] = [
  { id: "earth", label: "Earth" }, { id: "timber", label: "Timber" }, { id: "stone", label: "Stone" }, { id: "lumen", label: "Lumen" },
];
export const resourceLabel = (id: ResourceId): string => RESOURCES.find((entry) => entry.id === id)!.label;

export function costLines(cost: Partial<Bag>, have: Bag): { resource: ResourceId; label: string; need: number; have: number }[] {
  return RESOURCES.filter(({ id }) => (cost[id] ?? 0) !== 0).map(({ id, label }) => ({ resource: id, label, need: cost[id]!, have: have[id] }));
}

export const hex = (color: number): string => `#${color.toString(16).padStart(6, "0")}`;
export const metres = (halves: number): string => `${halves / 2} m`;

/* ── Layout ─────────────────────────────────────────────────────────────── */

/**
 * The resting chrome of Build Mode, in CSS pixels. Widths are ceilings the stylesheet holds each part to, so the share of
 * the window they can ever cover is known from here.
 */
export const LAYOUT = {
  edge: 12,
  dock: { width: 760, height: 58 },
  line: { width: 580, height: 38 },
  cornerLeft: { width: 260, height: 40 },
  cornerRight: { width: 130, height: 40 },
  shelf: { width: 720, height: 132 },
  gap: 8,
} as const;

/** The most of a window the resting chrome can cover, from 0 to 1. */
export function coverage(view: { width: number; height: number }): number {
  const parts = [LAYOUT.dock, LAYOUT.line, LAYOUT.cornerLeft, LAYOUT.cornerRight];
  return parts.reduce((sum, part) => sum + Math.min(part.width, view.width) * part.height, 0) / (view.width * view.height);
}

/** What the slim line above the dock offers for the tool in hand. Empty means there is no line. */
export type LineField = "material" | "size" | "rotation" | "snap" | "brush" | "shape" | "ground" | "design" | "cost";
const GROUNDED = new Set<TerrainTool>(["add", "raise", "paint", "islet", "terrace"]);

export function lineFields(build: Pick<BuildUi, "category" | "action" | "piece" | "terrain">): LineField[] {
  const { category, action, piece } = build;
  if (action === "select") return [];
  if (category === "terrain") return ["brush", "shape", ...(GROUNDED.has(build.terrain) ? (["ground"] as const) : []), "cost"];
  if (action === "remove") return ["snap", "cost"];
  if (action === "paint") return ["material", "snap", "cost"];
  if (category === "objects") return ["rotation", "snap", "cost"];
  if (category === "blueprints") return ["design", "rotation", "cost"];
  // A single block is as big as the snap says and faces no way, so it offers neither size nor rotation.
  return ["material", ...(piece === "block" || !dimensionsOf(piece).length ? [] : (["size", "rotation"] as const)), "snap", "cost"];
}

/** Costs big enough to say at the cursor: more than a tenth of what is left of that material. */
export const notable = (cost: Partial<Bag>, left: Bag): ReturnType<typeof costLines> => costLines(cost, left).filter((line) => line.need > line.have / 10);

/* ── Placing things that follow something ───────────────────────────────── */

export interface Area { left: number; top: number; right: number; bottom: number }
interface Box { width: number; height: number }

const within = (value: number, low: number, high: number) => Math.max(low, Math.min(Math.max(low, high), value));

/** Above the thing, or below it when there is no room, and never outside the free area. */
export function placeBar(anchor: ScreenAnchor, box: Box, free: Area, gap = 10): { x: number; y: number; below: boolean } {
  const above = anchor.top - gap - box.height;
  const below = above < free.top && anchor.bottom + gap + box.height <= free.bottom;
  return {
    x: within(anchor.x - box.width / 2, free.left, free.right - box.width),
    y: within(below ? anchor.bottom + gap : above, free.top, free.bottom - box.height),
    below,
  };
}

/**
 * Beside the thing, on the right when it fits. Only its middle and height are known, so the height stands in for how wide it is.
 */
export function placeCard(anchor: ScreenAnchor, box: Box, free: Area): { x: number; y: number; side: "left" | "right" } {
  const reach = within((anchor.bottom - anchor.top) * 0.7, 72, 320);
  const side = anchor.x + reach + box.width <= free.right || anchor.x - reach - box.width < free.left ? "right" : "left";
  return {
    x: within(side === "right" ? anchor.x + reach : anchor.x - reach - box.width, free.left, free.right - box.width),
    y: within((anchor.top + anchor.bottom) / 2 - box.height / 2, free.top, free.bottom - box.height),
    side,
  };
}

/** Down and to the right of the pointer, turning away from the window's edges so it never sits on the target. */
export function placeChip(pointer: { x: number; y: number }, box: Box, view: Box, offset = 18): { x: number; y: number } {
  return {
    x: pointer.x + offset + box.width > view.width - 8 ? Math.max(8, pointer.x - offset - box.width) : pointer.x + offset,
    y: pointer.y + offset + box.height > view.height - 8 ? Math.max(8, pointer.y - offset - box.height) : pointer.y + offset,
  };
}

/* ── Quiet hands ────────────────────────────────────────────────────────── */

export interface Quiet {
  /** A button went down on the world. */
  press(x: number, y: number): void;
  move(x: number, y: number): void;
  release(): void;
  /** A flying key went down or up. */
  fly(code: string, down: boolean): void;
  dispose(): void;
}

const FLIGHT = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/**
 * Says when the hands are busy. A drag or a flying key is busy at once. A still press only after `hold`, so a plain click
 * does not make everything blink. Quiet ends `rest` after the last thing is let go.
 */
export function createQuiet(change: (quiet: boolean) => void, { hold = 120, rest = 350 } = {}): Quiet {
  let pressed: { x: number; y: number } | null = null;
  let holding: ReturnType<typeof setTimeout> | undefined;
  let resting: ReturnType<typeof setTimeout> | undefined;
  let quiet = false;
  const keys = new Set<string>();

  const busy = () => {
    clearTimeout(holding);
    clearTimeout(resting);
    if (quiet) return;
    quiet = true;
    change(true);
  };
  const settle = () => {
    clearTimeout(holding);
    if (pressed || keys.size || !quiet) return;
    clearTimeout(resting);
    resting = setTimeout(() => {
      quiet = false;
      change(false);
    }, rest);
  };

  return {
    press(x, y) {
      pressed = { x, y };
      clearTimeout(resting);
      holding = setTimeout(busy, hold);
    },
    move(x, y) {
      if (pressed && Math.hypot(x - pressed.x, y - pressed.y) > 3) busy();
    },
    release() {
      if (!pressed) return;
      pressed = null;
      settle();
    },
    fly(code, down) {
      if (!FLIGHT.has(code)) return;
      if (down) {
        keys.add(code);
        busy();
      } else if (keys.delete(code)) settle();
    },
    dispose() {
      clearTimeout(holding);
      clearTimeout(resting);
    },
  };
}
