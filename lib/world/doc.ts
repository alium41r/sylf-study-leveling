/**
 * The saved island: its defaults, its limits and the one reader every copy goes through (database, device backup, request
 * body). Input is treated as hostile. Small slips are put right quietly; anything a person could miss is reported in
 * `problems`, so a caller can refuse to save over good work with a damaged copy.
 */
import { DEFAULT_LOOK, parseLook } from "./actors/looks";
import { AIR, BLOCKS } from "./blocks";
import { HOME, ISLAND_NAMES, type BlueprintProject, type GuideStep, type IslandId, type Pet, type PlacedProp, type PropKind, type Rot, type SavedBlueprint, type Wear, type WearSlot, type WorldDoc } from "./contracts";
import { BLUEPRINTS } from "./gen/blueprints";
import { ECHOES } from "./gen/echoes";
import { MARKET, WEARABLES } from "./market/catalog";
import { PROP_DEFS } from "./props";
import { LETTER_LIMIT, PROMISE_LIMIT } from "./story/chapters";
import { DEEDS, RENAMED_DEEDS } from "./story/progress";
import { decodeCells, forEachRun } from "./voxel/codec";

export const DOC_LIMITS = {
  islandName: 32,
  dragonName: 20,
  props: 400,
  projects: 12,
  blueprints: 24,
  blueprintSide: 64,
  /** Characters of `edits` text. */
  edits: 900_000,
  /** Characters of the whole document as JSON. */
  doc: 1_400_000,
} as const;

export const GUIDE_STEPS: readonly Omit<GuideStep, "done">[] = [
  { id: "golden-tree", label: "Walk to the golden tree", hint: "Take the main stairs up to the sanctuary." },
  { id: "greet-pet", label: "Greet your pet", hint: "Stand close and interact." },
  { id: "cross-home", label: "Cross to your island", hint: "Follow the west bridge." },
  { id: "open-build", label: "Open Build Mode", hint: "You can build while you are on your island." },
  { id: "place-something", label: "Place something", hint: "Pick a block or an object and set it down." },
  { id: "starter-cottage", label: "Build the starter cottage", hint: "Choose it under blueprints and follow the steps." },
  { id: "glide", label: "Glide", hint: "Jump from a height, then hold jump." },
  { id: "find-echo", label: "Find an echo", hint: "Look for the small standing stones." },
  { id: "visit-library", label: "Visit the Library", hint: "Take the southwest stairs down." },
];

const DEFAULT_ISLAND = "My island";
const DEFAULT_PET = "Ember";
const PET_THINGS: ReadonlySet<string> = new Set(MARKET.filter((item) => item.group === "pet").map((item) => item.sku));
const ID = /^[A-Za-z0-9_-]{1,40}$/;
// Control characters, invisible direction overrides and anything that looks like markup.
const UNSAFE_TEXT = /[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff<>]/gu;

type Box = readonly [number, number, number];
const span = (from: number, to: number, origin: number): [number, number] => [Math.floor((from - origin) / HOME.cell), Math.ceil((to - origin) / HOME.cell)];
const ANCHOR = {
  x: span(HOME.anchor.x0, HOME.anchor.x1, HOME.origin.x),
  y: span(HOME.anchor.y0, HOME.anchor.y1, HOME.origin.y),
  z: span(HOME.anchor.z0, HOME.anchor.z1, HOME.origin.z),
};
const VOLUME = HOME.nx * HOME.ny * HOME.nz;
const HOME_MIN: Box = [HOME.origin.x, HOME.origin.y, HOME.origin.z];
const HOME_MAX: Box = [HOME.origin.x + HOME.nx * HOME.cell, HOME.origin.y + HOME.ny * HOME.cell, HOME.origin.z + HOME.nz * HOME.cell];
// A saved design keeps its objects relative to its own corner, with a little room around it.
const RELATIVE_MIN: Box = [-4, -4, -4];
const RELATIVE_MAX: Box = [20, 20, 20];

export function defaultDoc(name: string): WorldDoc {
  return {
    v: 1,
    generator: 1,
    name: cleanName(name, DOC_LIMITS.islandName, DEFAULT_ISLAND),
    edits: "",
    props: [],
    cleared: [],
    projects: [],
    blueprints: [],
    avatar: { ...DEFAULT_LOOK },
    pet: { kind: "dragon", name: DEFAULT_PET, mode: "home", at: null, wear: [] },
    echoes: [],
    guide: [],
    wear: { head: null, neck: null, back: null, glider: null, trail: null },
    promise: "",
    letter: "",
  };
}

function cleanName(value: unknown, max: number, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const text = value.slice(0, max * 8).replace(UNSAFE_TEXT, "").replace(/\s+/g, " ").trim();
  return Array.from(text).slice(0, max).join("").trim() || fallback;
}

/** Like a name, but the lines the writer made are kept. */
function cleanLetter(value: unknown): string {
  if (typeof value !== "string") return "";
  const lines = value.slice(0, LETTER_LIMIT * 8).split(/\r\n?|\n/).map((line) => line.replace(UNSAFE_TEXT, "").trimEnd());
  return Array.from(lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()).slice(0, LETTER_LIMIT).join("").trim();
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const rotation = (value: unknown): Rot => (value === 1 || value === 2 || value === 3 ? value : 0);
const isKind = (value: unknown): value is PropKind => typeof value === "string" && Object.hasOwn(PROP_DEFS, value);

/** Snapped to an eighth of a metre. Adding zero turns -0 into 0, which is how it would come back from the database. */
const snap = (value: number, min: number, max: number): number => clamp(Math.round(value * 8) / 8, min, max) + 0;

const inAnchor = (x: number, y: number, z: number): boolean =>
  x >= HOME.anchor.x0 && x <= HOME.anchor.x1 && y >= HOME.anchor.y0 && y <= HOME.anchor.y1 && z >= HOME.anchor.z0 && z <= HOME.anchor.z1;

function parseProps(raw: unknown, min: Box, max: Box, home: boolean): { props: PlacedProp[]; dropped: number } {
  const source = list(raw);
  const props: PlacedProp[] = [];
  const ids = new Set<string>();
  for (const entry of source) {
    if (props.length >= DOC_LIMITS.props) break;
    if (!isRecord(entry)) continue;
    const { id, kind, x, y, z, rot } = entry;
    // Objects without a cost belong to the world's authors.
    if (typeof id !== "string" || !ID.test(id) || ids.has(id) || !isKind(kind) || !PROP_DEFS[kind].cost) continue;
    if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number" || !Number.isFinite(x + y + z)) continue;
    const prop: PlacedProp = { id, kind, x: snap(x, min[0], max[0]), y: snap(y, min[1], max[1]), z: snap(z, min[2], max[2]), rot: rotation(rot) };
    if (home && inAnchor(prop.x, prop.y, prop.z)) continue;
    ids.add(id);
    props.push(prop);
  }
  return { props, dropped: source.length - props.length };
}

function touchesAnchor(start: number, length: number): boolean {
  const end = start + length;
  for (let row = Math.floor(start / HOME.nx); row * HOME.nx < end; row++) {
    const y = Math.floor(row / HOME.nz);
    const z = row % HOME.nz;
    if (y < ANCHOR.y[0] || y >= ANCHOR.y[1] || z < ANCHOR.z[0] || z >= ANCHOR.z[1]) continue;
    const first = Math.max(start - row * HOME.nx, 0);
    const last = Math.min(end - row * HOME.nx, HOME.nx);
    if (first < ANCHOR.x[1] && last > ANCHOR.x[0]) return true;
  }
  return false;
}

const isPlaceable = (block: number): boolean => block === AIR || !!BLOCKS[block]?.resource;

/** Why these edits cannot be used, or null when they can. */
function editsProblem(edits: string): string | null {
  if (edits.length > DOC_LIMITS.edits) return "The island has too many changes to save.";
  let problem: string | null = null;
  try {
    // The reader throws on anything malformed, an unknown block or a run past the end of the island.
    forEachRun(edits, (start, length, block) => {
      if (problem) return;
      if (!isPlaceable(block)) problem = "Some changes use a block that cannot be placed.";
      else if (touchesAnchor(start, length)) problem = "The arrival anchor cannot be changed.";
    }, VOLUME);
  } catch {
    return "The island changes are unreadable.";
  }
  return problem;
}

function parseBlueprint(entry: unknown): SavedBlueprint | null {
  if (!isRecord(entry)) return null;
  const { id, name, nx, ny, nz, cells, props } = entry;
  const side = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= DOC_LIMITS.blueprintSide;
  if (typeof id !== "string" || !ID.test(id) || !side(nx) || !side(ny) || !side(nz) || typeof cells !== "string" || cells.length > DOC_LIMITS.edits) return null;
  try {
    if (!decodeCells(cells, nx * ny * nz).every(isPlaceable)) return null;
  } catch {
    return null;
  }
  return { id, name: cleanName(name, DOC_LIMITS.islandName, "Design"), nx, ny, nz, cells, props: parseProps(props, RELATIVE_MIN, RELATIVE_MAX, false).props };
}

function parseProject(entry: unknown, designs: ReadonlySet<string>): BlueprintProject | null {
  if (!isRecord(entry)) return null;
  const { id, blueprint, cx, cy, cz, rot, done } = entry;
  if (typeof id !== "string" || !ID.test(id) || typeof blueprint !== "string" || !designs.has(blueprint)) return null;
  if (!Number.isInteger(cx) || !Number.isInteger(cy) || !Number.isInteger(cz)) return null;
  const steps = list(done).filter((step): step is number => Number.isInteger(step) && (step as number) >= 0 && (step as number) < 256);
  return { id, blueprint, cx: clamp(cx as number, 0, HOME.nx - 1), cy: clamp(cy as number, 0, HOME.ny - 1), cz: clamp(cz as number, 0, HOME.nz - 1), rot: rotation(rot), done: [...new Set(steps)] };
}

/** The entries of a list that read cleanly and have an id of their own, up to `max`. */
function parseAll<T extends { id: string }>(raw: unknown, max: number, read: (entry: unknown) => T | null): { kept: T[]; dropped: number } {
  const source = list(raw);
  const kept = new Map<string, T>();
  for (const entry of source) {
    if (kept.size >= max) break;
    const value = read(entry);
    if (value && !kept.has(value.id)) kept.set(value.id, value);
  }
  return { kept: [...kept.values()], dropped: source.length - kept.size };
}

/** Known ids only, each once. */
function known(raw: unknown, ids: ReadonlySet<string>): string[] {
  return [...new Set(list(raw).filter((id): id is string => typeof id === "string" && ids.has(id)))];
}

/** Only clothes there are, each in its own place. Whether they are owned is for the server to check. */
function parseWear(value: unknown): Wear {
  const raw = isRecord(value) ? value : {};
  const worn = (slot: WearSlot) => WEARABLES.find((entry) => entry.slot === slot && entry.id === raw[slot])?.id ?? null;
  return { head: worn("head"), neck: worn("neck"), back: worn("back"), glider: worn("glider"), trail: worn("trail") };
}

/** Where a pet was told to sit. Null unless it is a real place on a known island. */
function parseSpot(value: unknown): Pet["at"] {
  if (!isRecord(value)) return null;
  const { island, x, y, z } = value;
  if (typeof island !== "string" || !Object.hasOwn(ISLAND_NAMES, island)) return null;
  const near = (n: unknown): n is number => typeof n === "number" && Math.abs(n) <= 1000;
  return near(x) && near(y) && near(z) ? { island: island as IslandId, x: x + 0, y: y + 0, z: z + 0 } : null;
}

/** `oldName` is the dragon's name from a save made before pets. Only "dragon" is a kind so far. */
function parsePet(value: unknown, oldName: unknown): Pet {
  const raw = isRecord(value) ? value : {};
  const spot = raw.mode === "sit" ? parseSpot(raw.at) : null;
  // Sitting with nowhere to sit is being at home.
  const mode = raw.mode === "follow" ? "follow" : spot ? "sit" : "home";
  return { kind: "dragon", name: cleanName(raw.name ?? oldName, DOC_LIMITS.dragonName, DEFAULT_PET), mode, at: spot, wear: known(raw.wear, PET_THINGS) };
}

/** Null when this is not a saved island at all, or one made by a newer version. */
export function parseWorldDoc(raw: unknown): { doc: WorldDoc; problems: string[] } | null {
  if (!isRecord(raw) || raw.v !== 1 || raw.generator !== 1) return null;
  const problems: string[] = [];

  let edits = typeof raw.edits === "string" ? raw.edits : "";
  const damaged = typeof raw.edits === "string" ? editsProblem(edits) : "The island changes are missing.";
  if (damaged) {
    problems.push(damaged);
    edits = "";
  }

  const props = parseProps(raw.props, HOME_MIN, HOME_MAX, true);
  if (props.dropped) problems.push("Some objects could not be kept.");
  const blueprints = parseAll(raw.blueprints, DOC_LIMITS.blueprints, parseBlueprint);
  if (blueprints.dropped) problems.push("Some saved designs could not be kept.");
  const designs = new Set([...BLUEPRINTS, ...blueprints.kept].map((design) => design.id));
  const projects = parseAll(raw.projects, DOC_LIMITS.projects, (entry) => parseProject(entry, designs));
  if (projects.dropped) problems.push("Some building projects could not be kept.");
  const cleared = list(raw.cleared).filter((id): id is string => typeof id === "string" && ID.test(id));

  const deeds = list(raw.guide).map((id) => (typeof id === "string" && Object.hasOwn(RENAMED_DEEDS, id) ? RENAMED_DEEDS[id] : id));

  const doc: WorldDoc = {
    v: 1,
    generator: 1,
    name: cleanName(raw.name, DOC_LIMITS.islandName, DEFAULT_ISLAND),
    edits,
    props: props.props,
    cleared: [...new Set(cleared)].slice(0, DOC_LIMITS.props),
    projects: projects.kept,
    blueprints: blueprints.kept,
    avatar: parseLook(raw.avatar),
    pet: parsePet(raw.pet, raw.dragon),
    echoes: known(raw.echoes, new Set(ECHOES.map((echo) => echo.id))),
    guide: known(deeds, DEEDS),
    wear: parseWear(raw.wear),
    promise: cleanName(raw.promise, PROMISE_LIMIT, ""),
    letter: cleanLetter(raw.letter),
  };
  if (JSON.stringify(doc).length > DOC_LIMITS.doc) problems.push("The island is too large to save.");
  return { doc, problems };
}

/** One saved earlier copy, as the history list shows it. */
export interface WorldVersionInfo {
  id: string;
  revision: number;
  reason: "auto" | "before-removal" | "before-restore";
  createdAt: string;
}
