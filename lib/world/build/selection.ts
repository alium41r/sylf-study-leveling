/** Picking things up: one object, one connected structure or a dragged box, and what can be done with it. */
import { AIR } from "../blocks";
import type { CellChange, PlacedProp, Rot, SavedBlueprint, Vec3 } from "../contracts";
import { DOC_LIMITS } from "../doc";
import { PROP_DEFS } from "../props";
import { encodeCells } from "../voxel/codec";
import { anchorCells, buries, finish, inCells, indexIn, isTerrain, nextPropId, propBox, propProblem, REASONS, refuse, within, type Box, type Plan, type ToolContext } from "./tools";

const MAX_SELECTION = 60_000;

export interface Selection {
  /** Grid indexes of built cells. Ground is never part of a selection. */
  cells: Int32Array;
  props: string[];
}

export interface Transform { dx: number; dy: number; dz: number; rot: Rot }

const isBuilt = (block: number): boolean => block !== AIR && !isTerrain(block);
// The arrival stone and the echo stones are part of the world.
const pickable = (prop: PlacedProp): boolean => prop.kind !== "arrival-anchor" && prop.kind !== "echo-stone";

/** A point of a box `width` by `depth`, after the box is turned: the same sense as rotateCells. */
export function turnPoint(x: number, z: number, width: number, depth: number, rot: Rot): { x: number; z: number } {
  if (rot === 1) return { x: z, z: width - x };
  if (rot === 2) return { x: width - x, z: depth - z };
  if (rot === 3) return { x: depth - z, z: x };
  return { x, z };
}

/** The nearest object a ray passes through, within `max` metres. */
export function pickProp(props: Iterable<PlacedProp>, origin: Vec3, dir: Vec3, max: number): { prop: PlacedProp; distance: number } | null {
  const length = Math.hypot(dir.x, dir.y, dir.z) || 1;
  let best: { prop: PlacedProp; distance: number } | null = null;
  for (const prop of props) {
    if (!pickable(prop)) continue;
    const box = propBox(prop);
    let near = 0;
    let far = best ? best.distance : max;
    const slab = (o: number, d: number, low: number, high: number): void => {
      if (d === 0) {
        if (o < low || o > high) near = Infinity;
        return;
      }
      const a = (low - o) / d;
      const b = (high - o) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    };
    slab(origin.x, dir.x / length, box.x0, box.x1);
    slab(origin.y, dir.y / length, box.y0, box.y1);
    slab(origin.z, dir.z / length, box.z0, box.z1);
    if (near <= far) best = { prop, distance: near };
  }
  return best;
}

/** The built cells connected to this one. Null on ground or air. */
export function selectStructure(ctx: ToolContext, x: number, y: number, z: number): Selection | null {
  const { grid } = ctx;
  if (!within(grid, x, y, z)) return null;
  const start = indexIn(grid, x, y, z);
  if (!isBuilt(grid.data[start])) return null;
  const { nx, nz } = grid;
  const layer = nx * nz;
  const found = new Set<number>([start]);
  const queue = [start];
  const visit = (i: number): void => {
    if (found.size < MAX_SELECTION && !found.has(i) && isBuilt(grid.data[i])) {
      found.add(i);
      queue.push(i);
    }
  };
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const cx = i % nx;
    const cz = Math.floor(i / nx) % nz;
    const cy = Math.floor(i / layer);
    if (cx > 0) visit(i - 1);
    if (cx < nx - 1) visit(i + 1);
    if (cz > 0) visit(i - nx);
    if (cz < nz - 1) visit(i + nx);
    if (cy > 0) visit(i - layer);
    if (cy < grid.ny - 1) visit(i + layer);
  }
  return { cells: Int32Array.from(queue), props: [] };
}

/** Everything built over the dragged rectangle, from its lowest corner up. Null when there is nothing. */
export function selectArea(ctx: ToolContext, a: Vec3, b: Vec3): Selection | null {
  const { grid } = ctx;
  const x0 = Math.max(0, Math.min(a.x, b.x));
  const x1 = Math.min(grid.nx - 1, Math.max(a.x, b.x));
  const z0 = Math.max(0, Math.min(a.z, b.z));
  const z1 = Math.min(grid.nz - 1, Math.max(a.z, b.z));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const cells: number[] = [];
  for (let y = y0; y < grid.ny && cells.length < MAX_SELECTION; y++)
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1 && cells.length < MAX_SELECTION; x++) {
        const i = indexIn(grid, x, y, z);
        if (isBuilt(grid.data[i])) cells.push(i);
      }
  const props: string[] = [];
  for (const prop of ctx.props.values()) {
    const cx = (prop.x - grid.origin.x) / grid.cell;
    const cz = (prop.z - grid.origin.z) / grid.cell;
    if (pickable(prop) && cx >= x0 && cx <= x1 + 1 && cz >= z0 && cz <= z1 + 1 && (prop.y - grid.origin.y) / grid.cell >= y0 - 1) props.push(prop.id);
  }
  return cells.length || props.length ? { cells: Int32Array.from(cells), props } : null;
}

const standing = (ctx: ToolContext, selection: Selection): PlacedProp[] => selection.props.flatMap((id) => ctx.props.get(id) ?? []);

interface Extent { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
/** The cells a selection spans, far edge excluded. */
function extent(ctx: ToolContext, selection: Selection): Extent {
  const { grid } = ctx;
  const out = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  const grow = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void => {
    out.x0 = Math.min(out.x0, x0); out.y0 = Math.min(out.y0, y0); out.z0 = Math.min(out.z0, z0);
    out.x1 = Math.max(out.x1, x1); out.y1 = Math.max(out.y1, y1); out.z1 = Math.max(out.z1, z1);
  };
  for (const i of selection.cells) {
    const x = i % grid.nx;
    const z = Math.floor(i / grid.nx) % grid.nz;
    const y = Math.floor(i / (grid.nx * grid.nz));
    grow(x, y, z, x + 1, y + 1, z + 1);
  }
  for (const prop of standing(ctx, selection)) {
    const box = propBox(prop);
    const low = (v: number, o: number): number => Math.floor((v - o) / grid.cell + 1e-6);
    const high = (v: number, o: number): number => Math.ceil((v - o) / grid.cell - 1e-6);
    grow(low(box.x0, grid.origin.x), low(box.y0, grid.origin.y), low(box.z0, grid.origin.z), high(box.x1, grid.origin.x), high(box.y1, grid.origin.y), high(box.z1, grid.origin.z));
  }
  return out;
}

export function selectionBox(ctx: ToolContext, selection: Selection): Box {
  const e = extent(ctx, selection);
  const { origin, cell } = ctx.grid;
  return { x0: origin.x + e.x0 * cell, y0: origin.y + e.y0 * cell, z0: origin.z + e.z0 * cell, x1: origin.x + e.x1 * cell, y1: origin.y + e.y1 * cell, z1: origin.z + e.z1 * cell };
}

/** Where the selection's footprint is centred, at its foot, in metres. Moving carries this point to the pointer. */
export function selectionFoot(ctx: ToolContext, selection: Selection): Vec3 {
  const box = selectionBox(ctx, selection);
  return { x: (box.x0 + box.x1) / 2, y: box.y0, z: (box.z0 + box.z1) / 2 };
}

/** Ground that was built over comes back when the building leaves. */
const vacated = (ctx: ToolContext, i: number): number => (isTerrain(ctx.base[i]) ? ctx.base[i] : AIR);

export function deletePlan(ctx: ToolContext, selection: Selection): Plan {
  const { grid } = ctx;
  const anchor = anchorCells(grid);
  const changes: CellChange[] = [];
  for (const i of selection.cells) {
    if (inCells(anchor, i % grid.nx, Math.floor(i / (grid.nx * grid.nz)), Math.floor(i / grid.nx) % grid.nz)) continue;
    changes.push({ i, from: grid.data[i], to: vacated(ctx, i) });
  }
  return finish(ctx, "Delete", { changes, remove: standing(ctx, selection) });
}

/** Moves, turns or (with `copy`) repeats a selection, all at once or not at all. */
export function transformPlan(ctx: ToolContext, selection: Selection, to: Transform, copy: boolean): { plan: Plan; next: Selection } {
  const { grid } = ctx;
  const label = copy ? "Duplicate" : to.rot ? "Rotate" : "Move";
  const stay = (reason: string): { plan: Plan; next: Selection } => ({ plan: refuse(label, reason), next: selection });
  const e = extent(ctx, selection);
  const width = e.x1 - e.x0;
  const depth = e.z1 - e.z0;
  const newWidth = to.rot % 2 ? depth : width;
  const newDepth = to.rot % 2 ? width : depth;
  // A turn keeps the middle where it was.
  const left = e.x0 + Math.trunc((width - newWidth) / 2) + to.dx;
  const back = e.z0 + Math.trunc((depth - newDepth) / 2) + to.dz;
  const anchor = anchorCells(grid);
  const writes = new Map<number, number>();
  const cellAt = (i: number): number => writes.get(i) ?? grid.data[i];
  if (!copy)
    for (const i of selection.cells) {
      if (inCells(anchor, i % grid.nx, Math.floor(i / (grid.nx * grid.nz)), Math.floor(i / grid.nx) % grid.nz)) return stay(REASONS.anchor);
      writes.set(i, vacated(ctx, i));
    }

  const cells = new Int32Array(selection.cells.length);
  for (let n = 0; n < selection.cells.length; n++) {
    const i = selection.cells[n];
    const rx = (i % grid.nx) - e.x0;
    const rz = (Math.floor(i / grid.nx) % grid.nz) - e.z0;
    const y = Math.floor(i / (grid.nx * grid.nz)) + to.dy;
    // Cell centres turn about the box, so take the half cell off again afterwards.
    const turned = turnPoint(rx + 0.5, rz + 0.5, width, depth, to.rot);
    const x = left + Math.floor(turned.x);
    const z = back + Math.floor(turned.z);
    if (!within(grid, x, y, z)) return stay(REASONS.outside);
    if (inCells(anchor, x, y, z)) return stay(REASONS.anchor);
    const at = indexIn(grid, x, y, z);
    const there = cellAt(at);
    // Ground put back by this same move can be built over again.
    if (there !== AIR && !(writes.has(at) && isTerrain(there))) return stay(REASONS.taken);
    writes.set(at, grid.data[i]);
    cells[n] = at;
  }

  const moving = new Set(copy ? [] : selection.props);
  const nextId = nextPropId(ctx.props, ctx.scenery);
  const used = new Set<string>();
  const freshId = (): string => {
    let id = nextId();
    while (used.has(id)) id = `p${Number(id.slice(1)) + 1}`;
    used.add(id);
    return id;
  };
  const add: PlacedProp[] = [];
  const remove: PlacedProp[] = [];
  for (const prop of standing(ctx, selection)) {
    if (!PROP_DEFS[prop.kind].cost) return stay("This one cannot be moved");
    const turned = turnPoint(prop.x - grid.origin.x - e.x0 * grid.cell, prop.z - grid.origin.z - e.z0 * grid.cell, width * grid.cell, depth * grid.cell, to.rot);
    // A generated object becomes the player's own once it leaves its place.
    const id = copy || ctx.scenery.has(prop.id) ? freshId() : prop.id;
    const next: PlacedProp = { id, kind: prop.kind, x: grid.origin.x + left * grid.cell + turned.x, y: prop.y + to.dy * grid.cell, z: grid.origin.z + back * grid.cell + turned.z, rot: ((prop.rot + to.rot) % 4) as Rot };
    add.push(next);
    if (!copy) remove.push(prop);
  }
  for (const prop of add) {
    const problem = propProblem(ctx, prop, moving, cellAt);
    if (problem) return stay(problem);
  }
  const changes: CellChange[] = [];
  for (const [i, block] of writes) if (grid.data[i] !== block) changes.push({ i, from: grid.data[i], to: block });
  const plan = buries(ctx, changes, moving) ? refuse(label, REASONS.taken) : finish(ctx, label, { changes, add, remove });
  return { plan, next: { cells, props: add.map((prop) => prop.id) } };
}

/** A copy set down beside the original, in the first direction with room. */
export function duplicatePlan(ctx: ToolContext, selection: Selection): { plan: Plan; next: Selection } {
  const e = extent(ctx, selection);
  const gap = Math.max(1, Math.round(0.5 / ctx.grid.cell));
  const width = e.x1 - e.x0 + gap;
  const depth = e.z1 - e.z0 + gap;
  let first: { plan: Plan; next: Selection } | null = null;
  for (const [dx, dz] of [[width, 0], [-width, 0], [0, depth], [0, -depth]]) {
    const attempt = transformPlan(ctx, selection, { dx, dy: 0, dz, rot: 0 }, true);
    if (attempt.plan.ok) return attempt;
    // A price is the clearer thing to report than a lack of room.
    if (!first || attempt.plan.changes.length || attempt.plan.add.length) first = attempt;
  }
  return first as { plan: Plan; next: Selection };
}

/** The selection as a design of the player's own, or why it cannot be one. */
export function toBlueprint(ctx: ToolContext, selection: Selection, id: string, name: string): SavedBlueprint | string {
  const { grid } = ctx;
  const e = extent(ctx, selection);
  const nx = e.x1 - e.x0;
  const ny = e.y1 - e.y0;
  const nz = e.z1 - e.z0;
  if (!selection.cells.length) return "Select something built first";
  if (Math.max(nx, ny, nz) > DOC_LIMITS.blueprintSide) return "That is too large to save as one design";
  const data = new Uint8Array(nx * ny * nz);
  for (const i of selection.cells) {
    const x = (i % grid.nx) - e.x0;
    const z = (Math.floor(i / grid.nx) % grid.nz) - e.z0;
    const y = Math.floor(i / (grid.nx * grid.nz)) - e.y0;
    data[x + nx * (z + nz * y)] = grid.data[i];
  }
  const props = standing(ctx, selection)
    .filter((prop) => PROP_DEFS[prop.kind].cost)
    .map((prop, n) => ({ ...prop, id: `d${n + 1}`, x: prop.x - grid.origin.x - e.x0 * grid.cell, y: prop.y - grid.origin.y - e.y0 * grid.cell, z: prop.z - grid.origin.z - e.z0 * grid.cell }));
  return { id, name, nx, ny, nz, cells: encodeCells(data), props };
}
