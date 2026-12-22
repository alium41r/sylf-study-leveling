/**
 * Sylf World's shared contracts: the shapes every part of the world agrees on. No three.js, no React, no browser globals.
 *
 * Space: 1 unit = 1 metre, y is up, north is -z, west is -x. The origin is the centre of Dawnreach's plaza, and y = 0 is the
 * surface people stand on there.
 */
import type { ResourceId } from "./blocks";

export type Vec3 = { x: number; y: number; z: number };
export type Rot = 0 | 1 | 2 | 3; // quarter turns, counter-clockwise seen from above (three.js +y rotation of rot * PI/2)

/* ── Voxels ─────────────────────────────────────────────────────────────── */

/** A dense box of cells. `origin` is the world position of the minimum corner of cell (0,0,0). index = x + nx * (z + nz * y). */
export interface VoxelGrid {
  id: string;
  cell: number;
  origin: Vec3;
  nx: number;
  ny: number;
  nz: number;
  data: Uint8Array;
}
export interface CellChange { i: number; from: number; to: number }
export interface RayHit { grid: VoxelGrid; x: number; y: number; z: number; block: number; normal: Vec3; distance: number; point: Vec3 }

/* ── Islands ────────────────────────────────────────────────────────────── */

export type IslandId = "dawnreach" | "home" | "library" | "market";
export const ISLAND_NAMES: Record<IslandId, string> = { dawnreach: "Dawnreach", home: "Your island", library: "Library Isle", market: "Market Isle" };

export type PropKind =
  // Nature
  | "golden-tree" | "cherry-large" | "cherry-small" | "tree-round" | "tree-tall" | "bush" | "bush-flower" | "flowers" | "grass-tuft" | "mossy-rock" | "boulder"
  // Furniture and decoration
  | "bench" | "lantern-post" | "fence" | "planter" | "pots" | "crate" | "barrel" | "signpost" | "pillar" | "fountain" | "stall" | "desk" | "bookshelf" | "chair" | "bed" | "rug"
  // Library furniture
  | "armchair" | "sofa" | "stool" | "floor-cushion" | "carrel" | "table-small" | "table-round" | "table-long" | "table-low" | "bookcase-tall" | "bookcase-tall-b" | "bookcase-tall-c" | "bookcase-low" | "floor-lamp" | "book-cart" | "globe"
  // World
  | "torii" | "well" | "echo-stone" | "arrival-anchor" | "lily";

export interface PropPlacement { id: string; kind: PropKind; x: number; y: number; z: number; rot: Rot; scale?: number }

/** What stands behind a prop. Its model is a small VoxelGrid whose origin is relative to the prop's foot, centred in x and z. */
export interface PropDef {
  kind: PropKind;
  label: string;
  group: "nature" | "furniture" | "world";
  /** Null when only the world's authors place it. */
  cost: Partial<Record<ResourceId, number>> | null;
  /** Half extents of its solid part in metres, or null to walk through it. The box stands on the prop's foot. */
  solid: { hx: number; h: number; hz: number } | null;
  /** Leaves, petals and grass lean in the wind. */
  sways?: boolean;
  /** A warm light at this height, lit from dusk. */
  light?: { y: number; color: number; radius: number };
}

/** Still water with its top at `y`, or a fall from `y` down to `bottom`. Boxes are axis-aligned in x and z. */
export interface WaterBody { id: string; kind: "pool" | "fall" | "stream"; x0: number; z0: number; x1: number; z1: number; y: number; bottom: number; flow?: { x: number; z: number } }
/** Rising air. Entering it lifts a person to `top`, where they drift until they steer out. */
export interface AirColumn { id: string; x: number; z: number; radius: number; bottom: number; top: number; to: IslandId }

export type InteractKind = "echo" | "study-desk" | "sign" | "bench" | "dragon" | "anchor" | "market-board" | "dock" | "shrine";
/** Exactly where one person sits: x and z under them, y the floor under the seat, and the way they face. On "floor" they sit cross-legged. */
export interface SeatSpot { x: number; y: number; z: number; yaw: number; pose?: "chair" | "floor" }
export interface Interactable { id: string; kind: InteractKind; x: number; y: number; z: number; radius: number; prompt: string; title?: string; text?: string; seat?: SeatSpot }

export interface IslandBuild {
  id: IslandId;
  /** grids[0] is the terrain. The rest are buildings, bridges and stairs, all solid. */
  grids: VoxelGrid[];
  props: PropPlacement[];
  water: WaterBody[];
  columns: AirColumn[];
  interactables: Interactable[];
  /** Where a person stands on arrival, and which way they face (radians about y; 0 faces -z, north). */
  arrival: { x: number; y: number; z: number; yaw: number };
}

/** The player's editable volume: fixed for every account, so a saved island always means the same place. */
export const HOME = {
  cell: 0.25,
  nx: 192, ny: 128, nz: 192, // 48 x 32 x 48 m
  origin: { x: -108, y: -18, z: -24 },
  /** Cells nobody may change: the arrival anchor and its clearance, inclusive, in world metres. */
  anchor: { x0: -63.5, x1: -60, y0: -3, y1: 3.5, z0: -2, z1: 2 },
  generator: 1,
} as const;

/* ── Saved island ───────────────────────────────────────────────────────── */

export interface AvatarLook { skin: number; hair: number; hairStyle: 0 | 1 | 2 | 3; tunic: number; trim: number; trousers: number; boots: number; eyes: number }
export interface PlacedProp { id: string; kind: PropKind; x: number; y: number; z: number; rot: Rot }
/** A design being built. `done` holds finished step indexes; its position is the minimum corner, in home cells. */
export interface BlueprintProject { id: string; blueprint: string; cx: number; cy: number; cz: number; rot: Rot; done: number[] }
export interface SavedBlueprint { id: string; name: string; nx: number; ny: number; nz: number; cells: string; props: PlacedProp[] }

export interface WorldDoc {
  v: 1;
  generator: 1;
  name: string;
  /** Cells that differ from the generated island, as encodeDiff writes them. */
  edits: string;
  props: PlacedProp[];
  /** Ids of generated home props the player has cleared away. */
  cleared: string[];
  projects: BlueprintProject[];
  blueprints: SavedBlueprint[];
  avatar: AvatarLook;
  dragon: string;
  /** Echo ids found. */
  echoes: string[];
  /** Guide step ids completed. */
  guide: string[];
}

/** A blueprint ready to place: cells at HOME.cell, and for each cell the assembly step it belongs to. */
export interface Blueprint { id: string; name: string; summary: string; nx: number; ny: number; nz: number; data: Uint8Array; step: Uint8Array; steps: string[]; props: PlacedProp[] }

export type Bag = Record<ResourceId, number>;
export interface WorldPlayer { name: string; level: number; rank: string; studyMinutes: number }
export interface WorldLoad { doc: WorldDoc | null; revision: number; player: WorldPlayer; allowance: Bag }

/* ── Sky ────────────────────────────────────────────────────────────────── */

export type SkyState = "dawn" | "day" | "sunset" | "dusk" | "night";
export type Weather = "clear" | "cloudy" | "overcast" | "rain" | "mist" | "petals";
/** "cycle": a full day passes in 24 minutes. "local": the person's own clock. Otherwise the sky holds still. */
export type SkyMode = "cycle" | "local" | SkyState;

/* ── The live world, as the interface sees it ───────────────────────────── */

export type Quality = "auto" | "low" | "medium" | "high";
export interface WorldSettings { quality: Quality; sky: SkyMode; weather: Weather | "auto"; volume: number; muted: boolean; sensitivity: number; invertY: boolean; reducedMotion: boolean }

export type BuildCategory = "build" | "terrain" | "objects" | "blueprints";
export type BuildAction = "select" | "place" | "remove" | "paint";
export type PieceId = "block" | "wall" | "window" | "door" | "floor" | "roof" | "pillar" | "stairs" | "fence" | "foundation";
export type TerrainTool = "raise" | "lower" | "flatten" | "terrace" | "add" | "remove" | "paint" | "islet";
export interface BuildUi {
  category: BuildCategory;
  action: BuildAction;
  piece: PieceId;
  block: number;
  terrain: TerrainTool;
  terrainBlock: number;
  prop: PropKind;
  blueprint: string | null;
  rot: Rot;
  /** Size of the piece in half metres, where it applies. */
  size: { w: number; h: number; d: number };
  /** Snapping step in metres. */
  snap: 1 | 0.5 | 0.25;
  /** Brush radius in metres, and its shape. */
  brush: number;
  brushShape: "round" | "square";
  /** Free experiments that cost nothing until they are kept. */
  draft: boolean;
  camera: "orbit" | "fly";
  canUndo: boolean;
  canRedo: boolean;
  /** What the hovered placement would do. */
  hover: { ok: boolean; reason: string | null; cost: Partial<Bag> } | null;
  selection: { label: string; cells: number; props: number; cost: Partial<Bag> } | null;
  project: { id: string; blueprint: string; name: string; step: number; steps: string[]; percent: number; needs: { resource: ResourceId; need: number; have: number }[]; canBuild: boolean } | null;
  /** Draft changes nobody has decided on yet, and whether they can be paid for. */
  pending: { cells: number; affordable: boolean } | null;
  /** An open draft found on this device from an earlier visit, waiting for "resume-draft" or "drop-draft". */
  resumable: { cells: number; savedAt: number } | null;
}

export interface WorldDialog { kind: "echo" | "text" | "study" | "market" | "dragon"; title: string; text: string; echo?: string }
export interface GuideStep { id: string; label: string; hint: string; done: boolean }

export type SaveState = "saved" | "saving" | "unsaved" | "device" | "failed" | "conflict";
export interface WorldUiState {
  phase: "loading" | "ready" | "error" | "lost";
  progress: number;
  progressLabel: string;
  error: string | null;
  mode: "explore" | "build";
  paused: boolean;
  island: IslandId | null;
  prompt: { id: string; text: string } | null;
  dialog: WorldDialog | null;
  toast: { id: number; text: string; tone: "plain" | "good" | "warn" } | null;
  save: SaveState;
  bag: Bag;
  allowance: Bag;
  echoes: string[];
  guide: GuideStep[];
  sky: SkyState;
  weather: Weather;
  /** 0 to 1 through the day. */
  time: number;
  gliding: boolean;
  settings: WorldSettings;
  build: BuildUi;
  name: string;
  avatar: AvatarLook;
  dragon: string;
  savedBlueprints: { id: string; name: string }[];
  fps: number;
}

/** A thing's box on screen: its horizontal centre, top and bottom. */
export interface ScreenAnchor { x: number; top: number; bottom: number }

/** Everything the interface can ask of the running world. */
/** A top-down picture. Its north-west corner is at (x, z) in metres, north is up, and each pixel covers `metres` square. */
export interface MapPicture { island: IslandId; x: number; z: number; width: number; height: number; metres: number; rgba: Uint8ClampedArray<ArrayBuffer>; version: number }
/** Yaw as elsewhere: radians about y, 0 faces -z (north). */
export interface Whereabouts { x: number; z: number; yaw: number; dragon: { x: number; z: number } | null }

export interface WorldEngine {
  getState(): WorldUiState;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  /** Stops all work and releases every GPU resource. Safe to call twice. */
  dispose(): void;
  setPaused(paused: boolean): void;
  interact(): void;
  closeDialog(): void;
  travel(island: IslandId): void;
  /** Back to safe ground when stuck or lost. Never touches what was built. */
  unstick(): void;
  setSettings(patch: Partial<WorldSettings>): void;
  setAvatar(look: AvatarLook): void;
  rename(patch: { island?: string; dragon?: string }): void;
  enterBuild(): void;
  /** Leaves Build Mode. With undecided draft changes, `draft` says what to do; without it the call returns false. */
  exitBuild(draft?: "keep" | "discard"): boolean;
  setBuild(patch: Partial<Pick<BuildUi, "category" | "action" | "piece" | "block" | "terrain" | "terrainBlock" | "prop" | "blueprint" | "rot" | "size" | "snap" | "brush" | "brushShape" | "draft" | "camera">>): void;
  undo(): void;
  redo(): void;
  buildOp(op: "delete" | "duplicate" | "rotate" | "move" | "focus" | "reset-view" | "keep-draft" | "discard-draft" | "resume-draft" | "drop-draft" | "next-step" | "build-all" | "cancel-project"): void;
  saveBlueprint(name: string): boolean;
  deleteBlueprint(id: string): void;
  saveNow(): Promise<void>;
  resolveConflict(choice: "mine" | "theirs"): Promise<void>;
  /**
   * Where something in Build Mode sits on screen, in CSS pixels from the canvas corner, so the interface can place controls
   * beside it. Null when there is none or it is out of view. Cheap enough to read every frame; the returned object is reused.
   */
  anchor(what: "hover" | "selection" | "project"): ScreenAnchor | null;
  /** The parts of the canvas the interface covers, in CSS pixels: the build camera centres its subject in what is left. */
  setInsets(insets: { top: number; right: number; bottom: number; left: number }): void;
  /**
   * An island seen from straight above, drawn from its real blocks, props and water, with the person's own changes on
   * home. Null until that island has been made. The same object comes back until something on the island changes.
   */
  mapOf(island: IslandId): MapPicture | null;
  /** Where the person and the dragon are, for the map's markers. Cheap enough to read every frame; the object is reused. */
  whereabouts(): Whereabouts | null;
  /** Development only: a picture from a fixed viewpoint. */
  look?(from: Vec3, at: Vec3): void;
}
