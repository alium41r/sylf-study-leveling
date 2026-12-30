/**
 * One visit to Build Mode: the tool settings, the live island and every gesture on it. The engine feeds it pointer hits and
 * keys, and draws what `view()` describes. Nothing is consumed by a refusal.
 */
import { AIR, BLOCKS } from "../blocks";
import type { Bag, BlueprintProject, BuildUi, CellChange, PlacedProp, PropPlacement, RayHit, SavedBlueprint, Vec3, VoxelGrid, WorldDoc, WorldEngine } from "../contracts";
import { DOC_LIMITS } from "../doc";
import { costOfCells, overBudget } from "../economy";
import { PIECES } from "../gen/pieces";
import { PROP_DEFS } from "../props";
import { applyDiff, decodeCells, encodeDiff } from "../voxel/codec";
import { SET_BLOCKS } from "../ui/sets";
import type { Command } from "../ui/shortcuts";
import { createJournal, type BuildState } from "./journal";
import { middleAt, mirrorAt, mirrorLine, mirrorPlan, type LinePiece } from "./mirror";
import { rollerPlan } from "./roller";
import { buildPlan, nextStep, percentBuilt, placedDesign, placeProject, projectBox, remaining, type Remaining } from "./projects";
import { deletePlan, duplicatePlan, pickProp, selectArea, selectionBox, selectionFoot, selectStructure, toBlueprint, transformPlan, type Selection } from "./selection";
import { aimedCell, anchorCells, blockPlan, brushFootprint, createLedger, finish, inCells, isTerrain, newStroke, isletOutline, objectPlan, piecePlan, propProblem, REASONS, RESOURCES, shortOf, terrainPlan, within, type Aim, type Box, type Footprint, type Plan, type TerrainStroke, type ToolContext } from "./tools";

export { matchShortcut, SHORTCUTS, type Command, type Shortcut } from "../ui/shortcuts";

export type BuildOp = Parameters<WorldEngine["buildOp"]>[0];
export type BuildPatch = Parameters<WorldEngine["setBuild"]>[0];
export interface Ray { origin: Vec3; dir: Vec3 }
export type SavedIsland = Pick<WorldDoc, "edits" | "props" | "cleared" | "projects" | "blueprints">;

const WIDE_BRUSH = 2.5;
/** Islets above this brush size are too big to work out on every pointer move, so their ghost waits for a rest. */
const LARGE_ISLET = 2;
const REST_MS = 120;
const NEARLY = 0.9;
/** More characters than one changed cell can add to the saved edits. */
const CHARS_PER_CHANGE = 16;
/** Room in the saved document for the name, the look, echoes and guide steps, which the session does not hold. */
const DOC_RESERVE = 4000;

/**
 * Walks saved runs as far as they can be read. Unlike the codec's strict reader it carries on past a block it does not
 * know, so a damaged device copy still gives back all it can.
 */
function readRuns(edits: string, length: number, visit: (start: number, length: number, block: number) => void): { end: number; damaged: boolean; outside: boolean } {
  let end = 0;
  let binary: string;
  try {
    binary = atob(edits);
  } catch {
    return { end, damaged: true, outside: false };
  }
  let at = 0;
  const read = (): number => {
    let value = 0;
    for (let shift = 0; shift <= 28 && at < binary.length; shift += 7) {
      const byte = binary.charCodeAt(at++);
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
    return -1;
  };
  while (at < binary.length) {
    const skip = read();
    const run = read();
    const block = read();
    if (skip < 0 || run < 1 || block < 0 || block > 255) return { end, damaged: true, outside: false };
    const start = end + skip;
    if (start + run > length) return { end, damaged: false, outside: true };
    visit(start, run, block);
    end = start + run;
  }
  return { end, damaged: false, outside: false };
}

/** Whether a saved design's cells can be read. */
function readsBack(design: SavedBlueprint): boolean {
  const sides = [design?.nx, design?.ny, design?.nz];
  if (!sides.every((side) => Number.isInteger(side) && side >= 1 && side <= DOC_LIMITS.blueprintSide) || !Array.isArray(design.props)) return false;
  try {
    return decodeCells(design.cells, design.nx * design.ny * design.nz).every((block) => block === AIR || !!BLOCKS[block]?.resource);
  } catch {
    return false;
  }
}

/** The box round a terrain brush, for when a wide one has no plan to measure. */
function footprintBox(squares: readonly Footprint[]): Box | null {
  if (!squares.length) return null;
  const box: Box = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (const { x, y, z, size } of squares) {
    box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y); box.z0 = Math.min(box.z0, z);
    box.x1 = Math.max(box.x1, x + size); box.y1 = Math.max(box.y1, y); box.z1 = Math.max(box.z1, z + size);
  }
  return box;
}

/** A refusal with nothing to outline still happens somewhere. */
const pointBox = (at: Vec3 | null): Box | null => at && { x0: at.x - 0.25, y0: at.y, z0: at.z - 0.25, x1: at.x + 0.25, y1: at.y + 0.5, z1: at.z + 0.25 };

/** Everything the preview draws. The counters move only when their part changes. */
export interface BuildView {
  version: number;
  plan: Plan | null;
  brush: Footprint[];
  /** World boxes to place controls beside: the hovered plan (or brush), the selection and the current project. */
  planBox: Box | null;
  selection: Box | null;
  projectBox: Box | null;
  /** Where the pointer rests, for the guide lines. */
  cursor: Vec3 | null;
  /** The mirror's line along the ground, while it has a say. */
  mirror: LinePiece[];
  ghosts: { version: number; rest: CellChange[]; next: CellChange[] };
}

export interface BuildSessionOptions {
  /** The live home grid. The saved edits are written into it straight away. */
  grid: VoxelGrid;
  /** The generated island's cells, untouched. */
  base: Uint8Array;
  doc: WorldDoc;
  allowance: Bag;
  /** The generated island's own objects. */
  scenery?: readonly PropPlacement[];
  onCells(changes: readonly CellChange[]): void;
  onProps(): void;
  onDoc(): void;
  onUi(): void;
  /** A plain sentence about why something did not happen. */
  onRefuse?(reason: string): void;
  /** A heads up that did not stop anything. Falls back to onRefuse. */
  onWarn?(message: string): void;
  /** The last step of a design was just built. The project itself is gone from the island by then. */
  onFinished?(blueprint: string): void;
}

type Tool = "line" | "move" | "select" | "terrain" | "remove" | "paint" | "block" | "piece" | "object" | "blueprint";
interface Gesture { tool: Tool; aim: Aim; cell: Vec3; stroke: TerrainStroke; told?: boolean }

/** The tool settings a visit starts with. A fresh copy each time. */
export const defaultBuildUi = (): BuildUi => ({
  category: "build", action: "place", piece: "block", block: 33, terrain: "raise", terrainBlock: 1, prop: "bench", blueprint: null, rot: 0,
  size: { w: 4, h: 6, d: 1 }, snap: 0.5, brush: 1.5, brushShape: "round", draft: false, camera: "orbit",
  canUndo: false, canRedo: false, hover: null, selection: null, project: null, pending: null, resumable: null,
  mirror: null, placingMirror: false, roller: false,
});

export function createBuildSession(options: BuildSessionOptions) {
  const { grid, base, doc } = options;
  grid.data.set(applyDiff(base, doc.edits));
  let allowance = options.allowance;
  let blueprints: SavedBlueprint[] = [...doc.blueprints];

  const scenery = new Map((options.scenery ?? []).map(({ id, kind, x, y, z, rot }) => [id, { id, kind, x, y, z, rot } as PlacedProp]));
  const sceneryIds = new Set(scenery.keys());
  const state: BuildState = { grid, props: new Map(), cleared: new Set(doc.cleared), projects: [...doc.projects] };
  for (const [id, prop] of scenery) if (!state.cleared.has(id)) state.props.set(id, prop);
  for (const prop of doc.props) state.props.set(prop.id, prop);
  const ledger = createLedger(base, grid.data, sceneryIds, state.props.values());

  let ui: BuildUi = defaultBuildUi();
  let pointer: { hit: RayHit | null; ray?: Ray } = { hit: null };
  let gesture: Gesture | null = null;
  let selection: Selection | null = null;
  let moving = false;
  let current: string | null = state.projects[state.projects.length - 1]?.id ?? null;
  let draftStart: { saved: Omit<SavedIsland, "blueprints">; bill: Bag } | null = null;

  // Bumped only when cells change, so an unchanged island is never encoded twice.
  let cellsRevision = 0;
  let encoded: { revision: number; edits: string } | null = null;

  // Revisions, so derived things are worked out once and only when something they read has changed.
  let worldRevision = 0;
  let toolRevision = 0;
  let planKey = "";
  const view: BuildView = { version: 0, plan: null, brush: [], planBox: null, selection: null, projectBox: null, cursor: null, mirror: [], ghosts: { version: 0, rest: [], next: [] } };
  let ghostKey = "";
  let lineKey = "";
  /** Where the island was last pointed at, which is where a new mirror line goes. */
  let lastAim: Vec3 | null = null;
  let uiKey = "";
  let leftCache: { key: string; left: Remaining } | null = null;

  /* ── The saved document's limits ─────────────────────────────────────── */

  // The edits are only encoded exactly when an upper bound on their length gets close to a limit.
  let editsKnown = encodeDiff(base, grid.data).length;
  let editsGrowth = 0;
  let designsLength = JSON.stringify(blueprints).length;
  let warned = false;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let resting = false;

  const owned = (): number => {
    let count = 0;
    for (const id of state.props.keys()) if (!sceneryIds.has(id)) count++;
    return count;
  };

  /** Characters of everything in the document but the edits. */
  function restOfDoc(add: readonly PlacedProp[] = [], remove: readonly PlacedProp[] = [], projects = state.projects): number {
    const gone = new Set(remove.map((prop) => prop.id));
    const props = [...state.props.values(), ...add].filter((prop) => !sceneryIds.has(prop.id) && !gone.has(prop.id));
    return JSON.stringify([props, [...state.cleared], projects]).length + designsLength + DOC_RESERVE;
  }

  function editsWith(changes: readonly CellChange[]): number {
    const held = changes.map((change) => grid.data[change.i]);
    for (const change of changes) grid.data[change.i] = change.to;
    const { length } = encodeDiff(base, grid.data);
    for (let n = changes.length - 1; n >= 0; n--) grid.data[changes[n].i] = held[n];
    return length;
  }

  const close = (edits: number, other: number): boolean => edits > DOC_LIMITS.edits * NEARLY || edits + other > DOC_LIMITS.doc * NEARLY;
  const over = (edits: number, other: number): boolean => edits > DOC_LIMITS.edits || edits + other > DOC_LIMITS.doc;

  /**
   * Whether the island could still be saved after a change. Something that makes it smaller is always allowed. Returns the
   * exact edits length when it had to be worked out.
   */
  function room(changes: readonly CellChange[], add: readonly PlacedProp[] = [], remove: readonly PlacedProp[] = [], projects = state.projects): { ok: boolean; exact: number | null } {
    // A draft is not saved, so it is judged when it is kept.
    if (ui.draft) return { ok: true, exact: null };
    const gain = add.filter((prop) => !sceneryIds.has(prop.id)).length - remove.filter((prop) => !sceneryIds.has(prop.id)).length;
    if (gain > 0 && owned() + gain > DOC_LIMITS.props) return { ok: false, exact: null };
    const other = restOfDoc(add, remove, projects);
    if (!close(editsKnown + editsGrowth + changes.length * CHARS_PER_CHANGE, other)) return { ok: true, exact: null };
    const exact = editsWith(changes);
    if (!over(exact, other)) return { ok: true, exact };
    const now = editsWith([]);
    return { ok: exact + other <= now + restOfDoc() && exact <= Math.max(now, DOC_LIMITS.edits), exact };
  }

  function settle(exact: number | null): void {
    if (exact === null) return;
    editsKnown = exact;
    editsGrowth = 0;
  }

  function warnIfNearlyFull(): void {
    if (warned || ui.draft) return;
    const other = restOfDoc();
    let edits = editsKnown + editsGrowth;
    if (close(edits, other)) {
      edits = editsWith([]);
      settle(edits);
    }
    if (!close(edits, other) && owned() < DOC_LIMITS.props * NEARLY) return;
    warned = true;
    (options.onWarn ?? options.onRefuse)?.("Your island is nearly full.");
  }

  const context = (): ToolContext => ({ grid, base, props: state.props, scenery: sceneryIds, ledger, allowance, draft: ui.draft });

  const journal = createJournal(state, (applied) => {
    ledger.apply(applied.cells, applied.added, applied.removed);
    editsGrowth += applied.cells.length * CHARS_PER_CHANGE;
    if (applied.cells.length) cellsRevision++;
    worldRevision++;
    if (applied.cells.length) options.onCells(applied.cells);
    if (applied.added.length || applied.removed.length) options.onProps();
  });

  function say(reason: string): false {
    options.onRefuse?.(reason);
    return false;
  }

  /* ── Derived state ───────────────────────────────────────────────────── */

  const currentProject = (): BlueprintProject | null => state.projects.find((entry) => entry.id === current) ?? state.projects[state.projects.length - 1] ?? null;

  function leftOf(project: BlueprintProject): Remaining | null {
    const design = placedDesign(project, blueprints);
    if (!design) return null;
    const key = `${project.id}:${worldRevision}`;
    if (leftCache?.key !== key) leftCache = { key, left: remaining(context(), project, design) };
    return leftCache.left;
  }

  function projectInfo(): BuildUi["project"] {
    const project = currentProject();
    const design = project && placedDesign(project, blueprints);
    const left = project && leftOf(project);
    if (!project || !design || !left) return null;
    const step = nextStep(project, left);
    const changes = step === null ? [] : left.changes[step];
    const add = step === design.steps.length - 1 ? left.props : [];
    const before = ledger.bill();
    const after = ledger.quote(changes, add);
    const needs = RESOURCES.filter((id) => after[id] > before[id]).map((id) => ({ resource: id, need: after[id] - before[id], have: Math.max(0, allowance[id] - before[id]) }));
    const canBuild = step !== null && (ui.draft || !Object.keys(overBudget(allowance, after, before)).length);
    return { id: project.id, blueprint: project.blueprint, name: design.name, step: step ?? design.steps.length, steps: design.steps, percent: percentBuilt(left), needs, canBuild };
  }

  function selectionInfo(): BuildUi["selection"] {
    if (!selection) return null;
    const props = selection.props.flatMap((id) => state.props.get(id) ?? []);
    const only = !selection.cells.length && props.length === 1 ? PROP_DEFS[props[0].kind].label : null;
    const blocks = Array.from(selection.cells, (i) => grid.data[i]);
    const price = costOfCells(blocks, props.filter((prop) => !sceneryIds.has(prop.id)).map((prop) => prop.kind));
    const cost: Partial<Bag> = {};
    for (const id of RESOURCES) if (price[id]) cost[id] = price[id];
    return { label: only ?? (props.length && !selection.cells.length ? "Objects" : "Structure"), cells: selection.cells.length, props: props.length, cost };
  }

  let selectionCache: { key: string; info: BuildUi["selection"]; box: Box | null } = { key: "", info: null, box: null };
  let selectionRevision = 0;
  function select(next: Selection | null): void {
    selection = next && (next.cells.length || next.props.length) ? next : null;
    if (!selection) moving = false;
    selectionRevision++;
  }

  function refreshGhosts(): void {
    const key = `${worldRevision}:${current}`;
    if (key === ghostKey) return;
    ghostKey = key;
    const rest: CellChange[] = [];
    let next: CellChange[] = [];
    const focus = currentProject();
    const focused = focus && placedDesign(focus, blueprints);
    view.projectBox = focus && focused ? projectBox(context(), focus, focused) : null;
    for (const project of state.projects) {
      const design = placedDesign(project, blueprints);
      if (!design) continue;
      const left = project === focus ? (leftOf(project) as Remaining) : remaining(context(), project, design);
      const step = project === focus ? nextStep(project, left) : null;
      left.changes.forEach((changes, n) => {
        if (n === step) next = changes;
        else for (const change of changes) rest.push(change);
      });
    }
    view.ghosts = { version: view.ghosts.version + 1, rest, next };
    view.version++;
  }

  /** The mirror has a say in building, not in shaping the ground or selecting. */
  const mirroring = (): BuildUi["mirror"] => (ui.mirror && (ui.category === "build" || ui.category === "objects") && ui.action !== "select" ? ui.mirror : null);
  const both = (plan: Plan): Plan => {
    const mirror = mirroring();
    return mirror && !moving ? mirrorPlan(context(), plan, mirror) : plan;
  };

  function refreshLine(): void {
    let mirror = mirroring();
    // While a new line is being placed, it follows the pointer.
    if (mirror && ui.placingMirror && view.cursor) mirror = { axis: mirror.axis, at: mirrorAt(grid, mirror.axis, view.cursor, ui.snap) };
    const key = mirror ? `${mirror.axis}:${mirror.at}:${worldRevision}` : "";
    if (key === lineKey) return;
    lineKey = key;
    view.mirror = mirror ? mirrorLine(grid, mirror) : [];
    view.version++;
  }

  function refresh(): void {
    refreshLine();
    const selectionKey = `${selectionRevision}:${worldRevision}`;
    if (selectionKey !== selectionCache.key) {
      selectionCache = { key: selectionKey, info: selectionInfo(), box: selection && selectionBox(context(), selection) };
      view.version++;
    }
    view.selection = selectionCache.box;
    refreshGhosts();
    // Moving the pointer already bumps the version, so this needs no bump of its own.
    view.planBox = view.plan ? (view.plan.box ?? pointBox(view.cursor)) : footprintBox(view.brush);
    const hover = view.plan && !resting && { ok: view.plan.ok, reason: view.plan.reason, cost: view.plan.cost };
    const pending = ui.draft && draftStart && journal.draftSize() ? { cells: journal.draftSize(), affordable: !Object.keys(overBudget(allowance, ledger.bill(), draftStart.bill)).length } : null;
    const derived = { canUndo: journal.canUndo(), canRedo: journal.canRedo(), hover: hover || null, selection: selectionCache.info, project: projectInfo(), pending };
    const key = `${toolRevision}:${JSON.stringify(derived)}`;
    if (key === uiKey) return;
    uiKey = key;
    ui = { ...ui, ...derived };
    options.onUi();
  }

  /* ── Pointing ────────────────────────────────────────────────────────── */

  function tool(): Tool {
    if (ui.placingMirror) return "line";
    if (moving) return "move";
    if (ui.action === "select") return "select";
    if (ui.category === "terrain") return "terrain";
    if (ui.action === "remove" || ui.action === "paint") return ui.action;
    if (ui.category === "objects") return "object";
    if (ui.category === "blueprints") return "blueprint";
    return ui.piece === "block" ? "block" : "piece";
  }

  /** The object under the pointer, if it is nearer than the ground or wall behind it. */
  function propUnder(): PlacedProp | null {
    const { hit, ray } = pointer;
    if (ray) {
      const far = hit ? Math.hypot(hit.point.x - ray.origin.x, hit.point.y - ray.origin.y, hit.point.z - ray.origin.z) + 0.05 : 500;
      return pickProp(state.props.values(), ray.origin, ray.dir, far)?.prop ?? null;
    }
    return hit ? (pickProp(state.props.values(), { x: hit.point.x, y: hit.point.y + 0.05, z: hit.point.z }, { x: 0, y: -1, z: 0 }, 0.1)?.prop ?? null) : null;
  }

  /** The aimed surface. A new islet may be aimed at open sky, at the height of the island's ground. */
  function aim(): Aim | null {
    const { hit, ray } = pointer;
    if (hit) return hit.grid.id === grid.id ? hit : null;
    if (!ray || ui.category !== "terrain" || ui.terrain !== "islet" || Math.abs(ray.dir.y) < 1e-4) return null;
    const t = -ray.origin.y / ray.dir.y;
    return t > 0 && t < 300 ? { point: { x: ray.origin.x + ray.dir.x * t, y: 0, z: ray.origin.z + ray.dir.z * t }, normal: { x: 0, y: 1, z: 0 } } : null;
  }

  /** Where a drag has got to on the plane it started on. */
  function dragPoint(from: Aim): Vec3 | undefined {
    const { hit, ray } = pointer;
    if (ray) {
      const axis = Math.abs(from.normal.y) > 0.5 ? "y" : Math.abs(from.normal.x) > 0.5 ? "x" : "z";
      const t = (from.point[axis] - ray.origin[axis]) / ray.dir[axis];
      if (t > 0 && t < 500) return { x: ray.origin.x + ray.dir.x * t, y: ray.origin.y + ray.dir.y * t, z: ray.origin.z + ray.dir.z * t };
    }
    return hit?.point;
  }

  function moveTarget(at: Aim): { plan: Plan; next: Selection } {
    const ctx = context();
    const foot = selectionFoot(ctx, selection as Selection);
    const step = Math.max(1, Math.round(ui.snap / grid.cell));
    const offset = (to: number, from: number): number => Math.round((to - from) / grid.cell / step) * step;
    return transformPlan(ctx, selection as Selection, { dx: offset(at.point.x, foot.x), dy: Math.round((at.point.y - foot.y) / grid.cell), dz: offset(at.point.z, foot.z), rot: 0 }, false);
  }

  function removal(at: Aim, dragTo?: Vec3): Plan {
    const prop = gesture ? null : propUnder();
    if (prop) return finish(context(), `Remove ${PROP_DEFS[prop.kind].label.toLowerCase()}`, { changes: [], remove: [prop] });
    return blockPlan(context(), at, ui, "remove", dragTo);
  }

  function draw(at: Aim): Plan | null {
    const plan = drawOne(at);
    const active = gesture?.tool ?? tool();
    return plan && (active === "block" || active === "paint" || active === "remove" || active === "piece" || active === "object") ? both(plan) : plan;
  }

  function drawOne(at: Aim): Plan | null {
    const active = gesture?.tool ?? tool();
    const from = gesture ? gesture.aim : at;
    const to = gesture ? dragPoint(from) : undefined;
    if (active === "move") return moveTarget(at).plan;
    if (active === "block") return blockPlan(context(), from, ui, "place", to);
    if (active === "paint") return ui.roller ? rollerPlan(context(), at, ui) : blockPlan(context(), from, ui, "paint", to);
    if (active === "remove") return removal(from, to);
    if (active === "piece") return piecePlan(context(), from, ui, to);
    if (active === "object") return objectPlan(context(), at, ui);
    if (active === "terrain") return terrainPlan(context(), at, ui);
    if (active === "blueprint" && ui.blueprint) return placeProject(context(), at, ui.blueprint, blueprints, ui.rot, ui.snap, state.projects).plan;
    return null;
  }

  /** Redraws the preview, but only when the pointer reaches somewhere that could change it. */
  function aimPreview(): void {
    const at = aim();
    if (at) lastAim = at.point;
    let key = "";
    let drag: Vec3 | undefined;
    if (at) {
      drag = gesture && gesture.tool !== "terrain" ? dragPoint(gesture.aim) : undefined;
      const q = (p: Vec3): string => `${Math.floor((p.x - grid.origin.x) / grid.cell)},${Math.floor((p.y - grid.origin.y) / grid.cell + 0.5)},${Math.floor((p.z - grid.origin.z) / grid.cell)}`;
      const under = tool() === "remove" ? (propUnder()?.id ?? "") : "";
      key = `${toolRevision}:${worldRevision}:${selectionRevision}:${q(at.point)}:${at.normal.x}${at.normal.y}${at.normal.z}:${drag ? q(drag) : ""}:${under}`;
    }
    if (key === planKey) return;
    planKey = key;
    clearTimeout(rest);
    resting = !!at && tool() === "terrain" && ui.terrain === "islet" && ui.brush > LARGE_ISLET;
    if (at && resting) {
      const outline = isletOutline(grid, at, ui);
      view.plan = outline.plan;
      view.brush = outline.squares;
      view.cursor = at.point;
      view.version++;
      rest = setTimeout(() => {
        resting = false;
        view.plan = draw(at);
        view.brush = [];
        view.version++;
        refresh();
      }, REST_MS);
      return;
    }
    // While a terrain stroke is running the ground itself is the feedback. A wide brush shows only where it would land: working
    // out its whole effect on every pointer move costs more than a hover may.
    const wide = tool() === "terrain" && ui.terrain !== "islet" && ui.brush > WIDE_BRUSH;
    view.plan = at && gesture?.tool !== "terrain" && !wide ? draw(at) : null;
    view.brush = at && ui.category === "terrain" && ui.action !== "select" && ui.terrain !== "islet" && !moving ? brushFootprint(grid, at, ui) : [];
    view.cursor = at ? at.point : null;
    view.version++;
  }

  /* ── Changing things ─────────────────────────────────────────────────── */

  function changed(): void {
    warnIfNearlyFull();
    if (!ui.draft) options.onDoc();
    planKey = "";
    aimPreview();
    refresh();
  }

  function apply(plan: Plan, projects?: BlueprintProject[]): boolean {
    if (!plan.ok) return say(plan.reason ?? REASONS.nothing);
    const space = room(plan.changes, plan.add, plan.remove, projects);
    if (!space.ok) return say(REASONS.full);
    journal.begin(plan.label);
    journal.record({ cells: plan.changes, add: plan.add, remove: plan.remove, clear: plan.clear, projects });
    journal.commit();
    settle(space.exact);
    changed();
    return true;
  }

  function strokeStep(): boolean {
    const at = aim();
    if (!at || !gesture) return false;
    const plan = terrainPlan(context(), at, ui, gesture.stroke);
    for (const column of plan.columns) gesture.stroke.visited.add(column);
    gesture.stroke.level = plan.level;
    const space = plan.ok ? room(plan.changes) : null;
    if (space && !space.ok) {
      if (gesture.told) return false;
      gesture.told = true;
      return say(REASONS.full);
    }
    if (!plan.ok) {
      // Once per stroke, and not for passing back over ground already worked.
      if (gesture.told || (plan.reason === REASONS.nothing && gesture.stroke.visited.size)) return false;
      gesture.told = true;
      return say(plan.reason ?? REASONS.nothing);
    }
    journal.record({ cells: plan.changes });
    settle(space?.exact ?? null);
    return true;
  }

  function endStroke(): void {
    if (gesture?.tool !== "terrain") return;
    gesture = null;
    if (journal.commit()) changed();
  }

  /* ── Draft ───────────────────────────────────────────────────────────── */

  function snapshot(): Omit<SavedIsland, "blueprints"> {
    if (encoded?.revision !== cellsRevision) encoded = { revision: cellsRevision, edits: encodeDiff(base, grid.data) };
    return {
      edits: encoded.edits,
      props: [...state.props.values()].filter((prop) => !sceneryIds.has(prop.id)),
      cleared: [...state.cleared],
      projects: state.projects,
    };
  }

  function startDraft(): void {
    if (ui.draft) return;
    journal.startDraft();
    draftStart = { saved: snapshot(), bill: ledger.bill() };
    ui = { ...ui, draft: true };
  }

  function settleDraft(how: "keep" | "discard"): boolean {
    if (!ui.draft || !draftStart) return true;
    if (how === "keep") {
      const short = overBudget(allowance, ledger.bill(), draftStart.bill);
      if (Object.keys(short).length) return say(shortOf(short));
      const edits = editsWith([]);
      if (owned() > DOC_LIMITS.props || over(edits, restOfDoc())) return say(REASONS.full);
      settle(edits);
      journal.keepDraft();
    } else journal.discardDraft();
    draftStart = null;
    ui = { ...ui, draft: false };
    select(null);
    toolRevision++;
    worldRevision++;
    changed();
    return true;
  }

  const savedShape = (island: Omit<SavedIsland, "blueprints">): SavedIsland => ({
    ...island,
    projects: island.projects.filter((project) => placedDesign({ ...project, rot: 0 }, blueprints)),
    blueprints,
  });

  /** The cells a saved island asks for that differ from the live ones, leaving out any that may not be written. */
  function cellsToward(edits: string, dropped: Set<string>): CellChange[] {
    const target = base.slice();
    const read = readRuns(edits, target.length, (start, length, block) => {
      if (block !== AIR && !BLOCKS[block]?.resource) {
        dropped.add("Some blocks are not known and were left out");
        // Keep what is there now rather than clearing it.
        target.set(grid.data.subarray(start, start + length), start);
      } else target.fill(block, start, start + length);
    });
    if (read.outside) dropped.add("Some changes were outside your island");
    // Past a damaged point nothing is known, so the island stays as it is from there on.
    if (read.damaged) {
      dropped.add("Some changes could not be read");
      target.set(grid.data.subarray(read.end), read.end);
    }
    const anchor = anchorCells(grid);
    const changes: CellChange[] = [];
    for (let i = 0; i < target.length; i++) {
      if (target[i] === grid.data[i]) continue;
      if (inCells(anchor, i % grid.nx, Math.floor(i / (grid.nx * grid.nz)), Math.floor(i / grid.nx) % grid.nz)) dropped.add("Changes to the arrival stone were left out");
      else changes.push({ i, from: grid.data[i], to: target[i] });
    }
    return changes;
  }

  /** The objects to add and remove so the island holds those of a saved one. */
  function propsToward(saved: SavedIsland, dropped: Set<string>): { add: PlacedProp[]; remove: PlacedProp[]; clear: string[] } {
    const wanted = new Map<string, PlacedProp>();
    for (const prop of Array.isArray(saved.props) ? saved.props : []) {
      const fits = !!prop && !!PROP_DEFS[prop.kind]?.cost && !sceneryIds.has(prop.id) && !wanted.has(prop.id) && [prop.x, prop.y, prop.z].every(Number.isFinite);
      const problem = fits ? propProblem({ ...context(), props: new Map() }, prop, new Set(), () => AIR) : REASONS.nothing;
      if (problem) dropped.add("Some objects could not be put back");
      else if (wanted.size >= DOC_LIMITS.props) dropped.add("Some objects were over the limit");
      else wanted.set(prop.id, prop);
    }
    const cleared = new Set(Array.isArray(saved.cleared) ? saved.cleared : []);
    const clear = [...cleared].filter((id) => sceneryIds.has(id) && !state.cleared.has(id));
    if ([...state.cleared].some((id) => sceneryIds.has(id) && !cleared.has(id))) dropped.add("An object you had cleared stays cleared");
    const same = (a: PlacedProp, b: PlacedProp): boolean => a.kind === b.kind && a.x === b.x && a.y === b.y && a.z === b.z && a.rot === b.rot;
    const remove: PlacedProp[] = [];
    for (const prop of state.props.values()) {
      const next = wanted.get(prop.id);
      if (sceneryIds.has(prop.id) ? clear.includes(prop.id) : !next || !same(prop, next)) remove.push(prop);
    }
    const add = [...wanted.values()].filter((prop) => {
      const now = state.props.get(prop.id);
      return !now || !same(now, prop);
    });
    return { add, remove, clear };
  }

  /** Puts an interrupted draft back as one step of a new one. Returns what had to be left out. */
  function resumeDraft(saved: SavedIsland): string[] {
    if (ui.draft) return ["A draft is already open"];
    endStroke();
    const dropped = new Set<string>();

    // Designs are not part of a draft, but one saved during it may not have reached the server.
    for (const design of Array.isArray(saved.blueprints) ? saved.blueprints : []) {
      if (blueprints.some((entry) => entry.id === design.id)) continue;
      if (blueprints.length >= DOC_LIMITS.blueprints || !readsBack(design)) dropped.add("Some saved designs could not be put back");
      else blueprints = [...blueprints, design];
    }
    designsLength = JSON.stringify(blueprints).length;

    startDraft();
    const projects: BlueprintProject[] = [];
    for (const project of Array.isArray(saved.projects) ? saved.projects : []) {
      const design = project && [0, 1, 2, 3].includes(project.rot) && Array.isArray(project.done) ? placedDesign(project, blueprints) : null;
      const { cx, cy, cz } = project ?? {};
      const inside = !!design && [cx, cy, cz].every((v) => Number.isInteger(v) && v >= 0) && cx + design.nx <= grid.nx && cy + design.ny <= grid.ny && cz + design.nz <= grid.nz;
      if (!inside || projects.length >= DOC_LIMITS.projects) dropped.add("Some building projects could not be put back");
      else projects.push(project);
    }
    const unchanged = JSON.stringify(projects) === JSON.stringify(state.projects);

    journal.begin("Resume draft");
    journal.record({ cells: cellsToward(typeof saved.edits === "string" ? saved.edits : "", dropped), ...propsToward(saved, dropped), projects: unchanged ? undefined : projects });
    journal.commit();
    current = state.projects[state.projects.length - 1]?.id ?? null;
    select(null);
    toolRevision++;
    changed();
    return [...dropped];
  }

  function history(direction: "undo" | "redo"): void {
    endStroke();
    gesture = null;
    if (!journal[direction]()) return;
    // Designs saved since then may have used the room this step needs.
    if (!ui.draft && close(editsKnown + editsGrowth, restOfDoc())) {
      const edits = editsWith([]);
      if (over(edits, restOfDoc())) {
        journal[direction === "undo" ? "redo" : "undo"]();
        say(REASONS.full);
      } else settle(edits);
    }
    select(null);
    changed();
  }

  /* ── The public surface ──────────────────────────────────────────────── */

  function setBuild(patch: BuildPatch): void {
    const { draft, ...rest } = patch;
    const next: BuildUi = { ...ui, ...rest };
    next.brush = Math.min(6, Math.max(0.5, next.brush));
    if (next.mirror && next.mirror.at < 0) {
      const { axis } = next.mirror;
      next.mirror = { axis, at: lastAim ? mirrorAt(grid, axis, lastAim, next.snap) : middleAt(grid, axis) };
    }
    if (!next.mirror) next.placingMirror = false;
    else if (rest.placingMirror === undefined && (rest.category !== undefined || rest.action !== undefined)) next.placingMirror = false;
    // A newly chosen piece arrives at its own size, in a material it can be made of.
    if (rest.piece !== undefined && rest.piece !== ui.piece) {
      const piece = PIECES[rest.piece];
      if (!rest.size) next.size = piece.size;
      if (rest.block === undefined && !piece.blocks.includes(next.block) && !SET_BLOCKS.has(next.block)) next.block = piece.defaultBlock;
    }
    next.size = { ...next.size };
    // Picking something to build with goes back to placing it.
    if (rest.action === undefined && (rest.category !== undefined || rest.piece !== undefined || rest.prop !== undefined || rest.blueprint !== undefined)) next.action = "place";
    ui = next;
    if (rest.category !== undefined || rest.action !== undefined) moving = false;
    if (rest.blueprint) current = state.projects.find((entry) => entry.blueprint === rest.blueprint)?.id ?? current;
    if (draft === true) startDraft();
    // Turning draft off keeps the work, which only happens when it can be paid for.
    else if (draft === false) settleDraft("keep");
    toolRevision++;
    aimPreview();
    refresh();
  }

  function op(name: BuildOp): boolean {
    endStroke();
    if (name === "keep-draft") return settleDraft("keep");
    if (name === "discard-draft") return settleDraft("discard");
    if (name === "next-step" || name === "build-all") {
      const project = currentProject();
      if (!project) return false;
      const built = buildPlan(context(), state.projects, project.id, blueprints, name === "build-all");
      const applied = apply(built.plan, built.projects);
      if (applied && !built.projects.some((entry) => entry.id === project.id)) options.onFinished?.(project.blueprint);
      return applied;
    }
    if (name === "cancel-project") {
      const project = currentProject();
      if (!project) return false;
      // Whatever has been built stays as ordinary cells.
      journal.begin("Cancel project");
      journal.record({ projects: state.projects.filter((entry) => entry.id !== project.id) });
      journal.commit();
      current = null;
      changed();
      return true;
    }
    if (name === "rotate" && !selection) {
      setBuild({ rot: ((ui.rot + 1) % 4) as BuildUi["rot"] });
      return true;
    }
    if (!selection) return false;
    if (name === "move") {
      moving = true;
      toolRevision++;
      aimPreview();
      refresh();
      return true;
    }
    if (name === "delete") {
      if (!apply(deletePlan(context(), selection))) return false;
      select(null);
      refresh();
      return true;
    }
    if (name === "rotate" || name === "duplicate") {
      const result = name === "rotate" ? transformPlan(context(), selection, { dx: 0, dy: 0, dz: 0, rot: 1 }, false) : duplicatePlan(context(), selection);
      if (!apply(result.plan)) return false;
      select(result.next);
      refresh();
      return true;
    }
    // Focus and reset view belong to the camera.
    return false;
  }

  function cancel(): void {
    if (gesture?.tool === "terrain") {
      journal.abort();
      gesture = null;
      changed();
      return;
    }
    if (gesture) gesture = null;
    else if (ui.placingMirror) ui = { ...ui, placingMirror: false };
    else if (moving) moving = false;
    else if (selection) select(null);
    else if (ui.action !== "place") ui = { ...ui, action: "place" };
    toolRevision++;
    aimPreview();
    refresh();
  }

  function pickBlock(): void {
    const block = pointer.hit?.block ?? AIR;
    if (!BLOCKS[block]?.resource) return;
    setBuild(ui.category === "terrain" && isTerrain(block) ? { terrainBlock: block } : { category: "build", piece: "block", block });
  }

  refreshGhosts();
  refresh();

  return {
    get ui(): BuildUi {
      return ui;
    },
    view: (): BuildView => view,
    /** Every object standing on the island, for the engine to draw. */
    props: (): PlacedProp[] => [...state.props.values()],
    bill: (): Bag => ledger.bill(),
    moving: (): boolean => moving,
    /** What the camera should frame. */
    focusBox: (): Box | null => view.selection ?? view.projectBox,
    setAllowance(next: Bag): void {
      allowance = next;
      toolRevision++;
      planKey = "";
      aimPreview();
      refresh();
    },

    hover(hit: RayHit | null, ray?: Ray): void {
      pointer = { hit, ray };
      aimPreview();
      refresh();
    },

    press(hit: RayHit | null = pointer.hit, ray: Ray | undefined = pointer.ray): void {
      endStroke();
      gesture = null;
      pointer = { hit, ray };
      const active = tool();
      if (active === "line") {
        const at = aim();
        if (!at || !ui.mirror) return;
        ui = { ...ui, mirror: { axis: ui.mirror.axis, at: mirrorAt(grid, ui.mirror.axis, at.point, ui.snap) }, placingMirror: false };
        toolRevision++;
        aimPreview();
        refresh();
        return;
      }
      if (active === "select") {
        const prop = propUnder();
        const cell = hit ? aimedCell(grid, hit) : null;
        select(prop ? { cells: new Int32Array(0), props: [prop.id] } : cell ? selectStructure(context(), cell.x, cell.y, cell.z) : null);
        if (hit && cell && !prop) gesture = { tool: active, aim: hit, cell, stroke: newStroke() };
        aimPreview();
        refresh();
        return;
      }
      const at = aim();
      // An object goes whole, at once, and needs no surface under it.
      const loose = active === "remove" ? propUnder() : null;
      if (loose) {
        apply(both(finish(context(), "Remove object", { changes: [], remove: [loose] })));
        return;
      }
      if (!at) {
        if (hit) say(REASONS.outside);
        return;
      }
      if (active === "move") {
        const result = moveTarget(at);
        if (!apply(result.plan)) return;
        moving = false;
        toolRevision++;
        select(result.next);
        aimPreview();
        refresh();
      } else if (active === "object") apply(both(objectPlan(context(), at, ui)));
      else if (active === "blueprint") {
        const inside = state.projects.find((project) => {
          const design = placedDesign(project, blueprints);
          if (!design) return false;
          const box = projectBox(context(), project, design);
          const { x, y, z } = at.point;
          return x >= box.x0 && x <= box.x1 && y >= box.y0 - 0.1 && y <= box.y1 && z >= box.z0 && z <= box.z1;
        });
        if (inside) {
          current = inside.id;
          refresh();
        } else if (ui.blueprint) {
          const placed = placeProject(context(), at, ui.blueprint, blueprints, ui.rot, ui.snap, state.projects);
          if (!placed.project) say(placed.plan.reason ?? REASONS.nothing);
          else {
            current = placed.project.id;
            apply(placed.plan, [...state.projects, placed.project]);
          }
        }
      } else if (active === "terrain") {
        if (ui.terrain === "islet") {
          apply(terrainPlan(context(), at, ui));
          return;
        }
        gesture = { tool: active, aim: at, cell: aimedCell(grid, at), stroke: newStroke() };
        journal.begin("Shape ground");
        strokeStep();
        planKey = "";
        aimPreview();
        refresh();
      } else {
        gesture = { tool: active, aim: at, cell: aimedCell(grid, at), stroke: newStroke() };
        planKey = "";
        aimPreview();
        refresh();
      }
    },

    drag(hit: RayHit | null, ray?: Ray): void {
      pointer = { hit, ray };
      if (gesture?.tool === "terrain") strokeStep();
      else if (gesture?.tool === "select" && hit) {
        const cell = aimedCell(grid, hit);
        if (within(grid, cell.x, cell.y, cell.z) && Math.abs(cell.x - gesture.cell.x) + Math.abs(cell.z - gesture.cell.z) > 1) {
          select(selectArea(context(), gesture.cell, cell));
        }
      }
      aimPreview();
      refresh();
    },

    release(): void {
      const held = gesture;
      if (!held) return;
      if (held.tool === "terrain") {
        endStroke();
        planKey = "";
      } else {
        const plan = held.tool === "select" ? null : draw(held.aim);
        gesture = null;
        planKey = "";
        if (plan) apply(plan);
      }
      aimPreview();
      refresh();
    },

    cancel,
    setBuild,
    op,
    undo: (): void => history("undo"),
    redo: (): void => history("redo"),

    run(command: Command): void {
      if (command.type === "category") setBuild({ category: command.category });
      else if (command.type === "action") setBuild({ action: command.action });
      else if (command.type === "brush") setBuild({ brush: ui.brush + command.by });
      else if (command.type === "snap") setBuild({ snap: ui.snap === 1 ? 0.5 : ui.snap === 0.5 ? 0.25 : 1 });
      else if (command.type === "undo" || command.type === "redo") history(command.type);
      else if (command.type === "rotate") op("rotate");
      else if (command.type === "delete") op("delete");
      else if (command.type === "pick") pickBlock();
      else cancel();
    },

    enter(): void {
      lineKey = "-";
      planKey = "";
      ghostKey = "";
      uiKey = "";
      aimPreview();
      refresh();
    },

    /** False when there is a draft nobody has decided on, or it cannot be kept. */
    exit(draft?: "keep" | "discard"): boolean {
      endStroke();
      gesture = null;
      clearTimeout(rest);
      if (ui.draft) {
        if (journal.draftSize() && !draft) return false;
        if (!settleDraft(draft ?? "discard")) return false;
      }
      select(null);
      moving = false;
      pointer = { hit: null };
      planKey = "";
      aimPreview();
      refresh();
      return true;
    },

    /** What to save. An undecided draft is not part of the island yet. */
    toDoc(): SavedIsland {
      return savedShape(draftStart?.saved ?? snapshot());
    },

    /** The island as it looks inside the open draft, to keep safe on this device. Null without a draft. */
    draftDoc(): SavedIsland | null {
      return ui.draft ? savedShape(snapshot()) : null;
    },

    resumeDraft,

    saveBlueprint(name: string): boolean {
      if (!selection) return say("Select something built first");
      if (blueprints.length >= DOC_LIMITS.blueprints) return say("Delete a saved design first");
      let n = 1;
      while (blueprints.some((entry) => entry.id === `my${n}`)) n++;
      const design = toBlueprint(context(), selection, `my${n}`, name.trim().slice(0, DOC_LIMITS.islandName) || "Design");
      if (typeof design === "string") return say(design);
      const added = [...blueprints, design];
      const length = JSON.stringify(added).length;
      // While drafting, the island that gets saved is still the one from before the draft.
      const island = draftStart ? JSON.stringify(draftStart.saved).length + designsLength + DOC_RESERVE : 0;
      const live = editsWith([]) + restOfDoc();
      if (design.cells.length > DOC_LIMITS.edits || design.props.length > DOC_LIMITS.props || Math.max(island, live) + length - designsLength > DOC_LIMITS.doc) return say(REASONS.full);
      blueprints = added;
      designsLength = length;
      warnIfNearlyFull();
      options.onDoc();
      toolRevision++;
      refresh();
      return true;
    },

    deleteBlueprint(id: string): void {
      if (!blueprints.some((entry) => entry.id === id)) return;
      blueprints = blueprints.filter((entry) => entry.id !== id);
      designsLength = JSON.stringify(blueprints).length;
      state.projects = state.projects.filter((project) => project.blueprint !== id);
      if (ui.blueprint === id) ui = { ...ui, blueprint: null };
      worldRevision++;
      toolRevision++;
      options.onDoc();
      aimPreview();
      refresh();
    },
  };
}

export type BuildSession = ReturnType<typeof createBuildSession>;
