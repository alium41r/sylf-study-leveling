/**
 * What each build tool would do, as a Plan that nothing has applied yet. The same plan drives the preview, the price and the
 * edit, so what a person sees is what they get.
 */
import { AIR, B, BLOCKS, type ResourceId } from "../blocks";
import { HOME, type Bag, type BuildUi, type CellChange, type PlacedProp, type PropKind, type Vec3, type VoxelGrid } from "../contracts";
import { DOC_LIMITS } from "../doc";
import { costOfCells, overBudget } from "../economy";
import { pieceCells } from "../gen/pieces";
import { PROP_DEFS } from "../props";
import { hash2 } from "../voxel/noise";

export const RESOURCES: readonly ResourceId[] = ["earth", "timber", "stone", "lumen"];
const CELLS_PER_UNIT = 8;
/** The longest side of a dragged line, wall or floor, in blocks. */
const MAX_RUN = 64;

export const isTerrain = (block: number): boolean => block >= B.grass && block <= B.sand;
const isStructure = (block: number): boolean => block !== AIR && !isTerrain(block);
const isGrassy = (block: number): boolean => block === B.grass || block === B.grassLight || block === B.moss;
const resourceOf = (block: number): ResourceId | null => BLOCKS[block]?.resource ?? null;

export const REASONS = {
  outside: "Outside your island",
  anchor: "The arrival stone needs this space",
  taken: "Something is already here",
  nothing: "Nothing to change here",
  flat: "Objects need flat ground",
  full: "Your island is full. Remove something first.",
} as const;

export const shortOf = (short: Partial<Bag>): string => `Not enough ${RESOURCES.filter((id) => short[id]).join(" or ")}`;

/* ── The running bill ───────────────────────────────────────────────────── */

/**
 * The same sum as economy.bill, kept up to date change by change. A cell counts while it differs from the generated island,
 * so putting natural ground back is free and pricing a change never needs more than the change itself.
 */
export function createLedger(base: Uint8Array, data: Uint8Array, scenery: ReadonlySet<string>, props: Iterable<PlacedProp>) {
  const cells: Bag = { earth: 0, timber: 0, stone: 0, lumen: 0 };
  const units: Bag = { earth: 0, timber: 0, stone: 0, lumen: 0 };

  function countCell(into: Bag, i: number, block: number, by: number): void {
    if (block === base[i]) return;
    const resource = resourceOf(block);
    if (resource) into[resource] += by;
  }
  function countProp(into: Bag, prop: PlacedProp, by: number): void {
    if (scenery.has(prop.id)) return;
    const cost = costOfCells([], [prop.kind]);
    for (const id of RESOURCES) into[id] += cost[id] * by;
  }
  const total = (c: Bag, u: Bag): Bag => ({
    earth: Math.ceil(c.earth / CELLS_PER_UNIT) + u.earth,
    timber: Math.ceil(c.timber / CELLS_PER_UNIT) + u.timber,
    stone: Math.ceil(c.stone / CELLS_PER_UNIT) + u.stone,
    lumen: Math.ceil(c.lumen / CELLS_PER_UNIT) + u.lumen,
  });
  function tally(c: Bag, u: Bag, changes: readonly CellChange[], add: readonly PlacedProp[], remove: readonly PlacedProp[]): void {
    for (const change of changes) {
      countCell(c, change.i, change.from, -1);
      countCell(c, change.i, change.to, 1);
    }
    for (const prop of remove) countProp(u, prop, -1);
    for (const prop of add) countProp(u, prop, 1);
  }

  for (let i = 0; i < data.length; i++) if (data[i] !== base[i]) countCell(cells, i, data[i], 1);
  for (const prop of props) countProp(units, prop, 1);

  return {
    bill: (): Bag => total(cells, units),
    apply(changes: readonly CellChange[], add: readonly PlacedProp[], remove: readonly PlacedProp[]): void {
      tally(cells, units, changes, add, remove);
    },
    /** The bill as it would be after a change. */
    quote(changes: readonly CellChange[], add: readonly PlacedProp[] = [], remove: readonly PlacedProp[] = []): Bag {
      const c = { ...cells };
      const u = { ...units };
      tally(c, u, changes, add, remove);
      return total(c, u);
    },
  };
}
export type Ledger = ReturnType<typeof createLedger>;

/* ── Plans ──────────────────────────────────────────────────────────────── */

export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
export interface Aim { point: Vec3; normal: Vec3 }

export interface Plan {
  label: string;
  changes: CellChange[];
  add: PlacedProp[];
  remove: PlacedProp[];
  clear: string[];
  /** World metres round everything the plan touches. */
  box: Box | null;
  ok: boolean;
  reason: string | null;
  /** What it would take. Negative amounts come back. */
  cost: Partial<Bag>;
}

export interface ToolContext {
  grid: VoxelGrid;
  base: Uint8Array;
  props: ReadonlyMap<string, PlacedProp>;
  /** Ids of the generated objects, which cost nothing. */
  scenery: ReadonlySet<string>;
  ledger: Ledger;
  allowance: Bag;
  /** While drafting nothing is refused for its price. */
  draft: boolean;
}

export interface Draw {
  changes: CellChange[];
  add?: PlacedProp[];
  remove?: PlacedProp[];
}

export function refuse(label: string, reason: string, box: Box | null = null): Plan {
  return { label, changes: [], add: [], remove: [], clear: [], box, ok: false, reason, cost: {} };
}

export function boundsOf(grid: VoxelGrid, changes: readonly CellChange[], props: readonly PlacedProp[] = []): Box | null {
  let box: Box | null = null;
  const grow = (b: Box): void => {
    if (!box) box = { ...b };
    else {
      box.x0 = Math.min(box.x0, b.x0); box.y0 = Math.min(box.y0, b.y0); box.z0 = Math.min(box.z0, b.z0);
      box.x1 = Math.max(box.x1, b.x1); box.y1 = Math.max(box.y1, b.y1); box.z1 = Math.max(box.z1, b.z1);
    }
  };
  if (changes.length) {
    const { nx, nz, cell, origin } = grid;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const { i } of changes) {
      const x = i % nx;
      const z = Math.floor(i / nx) % nz;
      const y = Math.floor(i / (nx * nz));
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    grow({ x0: origin.x + x0 * cell, y0: origin.y + y0 * cell, z0: origin.z + z0 * cell, x1: origin.x + (x1 + 1) * cell, y1: origin.y + (y1 + 1) * cell, z1: origin.z + (z1 + 1) * cell });
  }
  for (const prop of props) grow(propBox(prop));
  return box;
}

/** Prices a drawn change and says whether it may happen. */
export function finish(ctx: ToolContext, label: string, draw: Draw, empty: string = REASONS.nothing): Plan {
  const { changes, add = [], remove = [] } = draw;
  if (!changes.length && !add.length && !remove.length) return refuse(label, empty);
  const before = ctx.ledger.bill();
  const after = ctx.ledger.quote(changes, add, remove);
  const cost: Partial<Bag> = {};
  for (const id of RESOURCES) if (after[id] !== before[id]) cost[id] = after[id] - before[id];
  const short = ctx.draft ? {} : overBudget(ctx.allowance, after, before);
  const poor = Object.keys(short).length > 0;
  const clear = remove.filter((prop) => ctx.scenery.has(prop.id) && !add.some((next) => next.id === prop.id)).map((prop) => prop.id);
  return { label, changes, add, remove, clear, box: boundsOf(ctx.grid, changes, [...add, ...remove]), ok: !poor, reason: poor ? shortOf(short) : null, cost };
}

/* ── Space ──────────────────────────────────────────────────────────────── */

export const indexIn = (grid: VoxelGrid, x: number, y: number, z: number): number => x + grid.nx * (z + grid.nz * y);
export const within = (grid: VoxelGrid, x: number, y: number, z: number): boolean => x >= 0 && y >= 0 && z >= 0 && x < grid.nx && y < grid.ny && z < grid.nz;

export interface Cells { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
/** The arrival anchor's clearance in this grid's cells, the far edge excluded. */
export function anchorCells(grid: VoxelGrid): Cells {
  const { anchor } = HOME;
  const from = (v: number, origin: number): number => Math.floor((v - origin) / grid.cell);
  const to = (v: number, origin: number): number => Math.ceil((v - origin) / grid.cell);
  return {
    x0: from(anchor.x0, grid.origin.x), x1: to(anchor.x1, grid.origin.x),
    y0: from(anchor.y0, grid.origin.y), y1: to(anchor.y1, grid.origin.y),
    z0: from(anchor.z0, grid.origin.z), z1: to(anchor.z1, grid.origin.z),
  };
}
export const inCells = (c: Cells, x: number, y: number, z: number): boolean => x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1 && z >= c.z0 && z < c.z1;

/** The space an object takes. Ones you can walk through still take a little. */
export function propBox(prop: PlacedProp): Box {
  const solid = PROP_DEFS[prop.kind].solid;
  const turned = prop.rot % 2 === 1;
  const hx = solid ? (turned ? solid.hz : solid.hx) : 0.2;
  const hz = solid ? (turned ? solid.hx : solid.hz) : 0.2;
  return { x0: prop.x - hx, y0: prop.y, z0: prop.z - hz, x1: prop.x + hx, y1: prop.y + (solid ? solid.h : 0.4), z1: prop.z + hz };
}

export const boxesMeet = (a: Box, b: Box): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0;

/** Why an object cannot stand where it is, or null. `ignore` holds ids that are moving out of the way. */
export function propProblem(ctx: ToolContext, prop: PlacedProp, ignore: ReadonlySet<string> = new Set(), cellAt?: (i: number) => number): string | null {
  const { grid } = ctx;
  const box = propBox(prop);
  const { anchor } = HOME;
  if (box.x0 < grid.origin.x || box.z0 < grid.origin.z || box.y0 < grid.origin.y) return REASONS.outside;
  if (box.x1 > grid.origin.x + grid.nx * grid.cell || box.z1 > grid.origin.z + grid.nz * grid.cell || box.y1 > grid.origin.y + grid.ny * grid.cell) return REASONS.outside;
  if (boxesMeet(box, anchor) || (prop.x >= anchor.x0 && prop.x <= anchor.x1 && prop.y >= anchor.y0 && prop.y <= anchor.y1 && prop.z >= anchor.z0 && prop.z <= anchor.z1)) return REASONS.anchor;
  for (const other of ctx.props.values()) if (!ignore.has(other.id) && boxesMeet(box, propBox(other))) return REASONS.taken;
  if (!PROP_DEFS[prop.kind].solid) return null;
  const x0 = Math.floor((box.x0 - grid.origin.x) / grid.cell + 1e-6);
  const x1 = Math.ceil((box.x1 - grid.origin.x) / grid.cell - 1e-6);
  const z0 = Math.floor((box.z0 - grid.origin.z) / grid.cell + 1e-6);
  const z1 = Math.ceil((box.z1 - grid.origin.z) / grid.cell - 1e-6);
  const y0 = Math.floor((box.y0 - grid.origin.y) / grid.cell + 1e-6);
  const y1 = Math.ceil((box.y1 - grid.origin.y) / grid.cell - 1e-6);
  // The lowest layer may be sunk a little into uneven ground.
  for (let y = y0; y < y1; y++)
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        const i = indexIn(grid, x, y, z);
        const block = cellAt ? cellAt(i) : grid.data[i];
        if (block !== AIR && !(y === y0 && isTerrain(block))) return REASONS.taken;
      }
  return null;
}

/** Solid objects whose space the cells newly filled by `changes` would take. */
export function buries(ctx: ToolContext, changes: readonly CellChange[], ignore: ReadonlySet<string> = new Set()): boolean {
  const { grid } = ctx;
  const bounds = boundsOf(grid, changes);
  if (!bounds) return false;
  const near: Box[] = [];
  for (const prop of ctx.props.values()) {
    if (ignore.has(prop.id) || !PROP_DEFS[prop.kind].solid) continue;
    const box = propBox(prop);
    if (boxesMeet(box, bounds)) near.push(box);
  }
  if (!near.length) return false;
  const { nx, nz, cell, origin } = grid;
  for (const change of changes) {
    if (change.to === AIR || change.from !== AIR) continue;
    const x = origin.x + ((change.i % nx) + 0.5) * cell;
    const z = origin.z + ((Math.floor(change.i / nx) % nz) + 0.5) * cell;
    const y = origin.y + (Math.floor(change.i / (nx * nz)) + 0.5) * cell;
    for (const box of near) if (x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1 && z > box.z0 && z < box.z1) return true;
  }
  return false;
}

export function nextPropId(props: ReadonlyMap<string, PlacedProp>, taken: ReadonlySet<string> = new Set()): () => string {
  let n = 0;
  return () => {
    let id: string;
    do id = `p${++n}`;
    while (props.has(id) || taken.has(id));
    return id;
  };
}

const axisOf = (normal: Vec3): 0 | 1 | 2 => (Math.abs(normal.y) >= Math.abs(normal.x) && Math.abs(normal.y) >= Math.abs(normal.z) ? 1 : Math.abs(normal.x) >= Math.abs(normal.z) ? 0 : 2);
const along = (v: Vec3, axis: number): number => (axis === 0 ? v.x : axis === 1 ? v.y : v.z);

/** The cell just inside the face that was aimed at. */
export function aimedCell(grid: VoxelGrid, aim: Aim): Vec3 {
  return {
    x: Math.floor((aim.point.x - aim.normal.x * grid.cell * 0.5 - grid.origin.x) / grid.cell),
    y: Math.floor((aim.point.y - aim.normal.y * grid.cell * 0.5 - grid.origin.y) / grid.cell),
    z: Math.floor((aim.point.z - aim.normal.z * grid.cell * 0.5 - grid.origin.z) / grid.cell),
  };
}

/* ── Blocks ─────────────────────────────────────────────────────────────── */

/**
 * Places, removes or recolours blocks of the snapping size against the aimed face. `dragTo` is a second point on the same
 * plane, which turns the one block into a line, a wall or a floor.
 */
export function blockPlan(ctx: ToolContext, aim: Aim, ui: BuildUi, action: "place" | "remove" | "paint", dragTo?: Vec3): Plan {
  const { grid } = ctx;
  const label = action === "place" ? "Place blocks" : action === "remove" ? "Remove blocks" : "Paint blocks";
  if (action !== "remove" && !resourceOf(ui.block)) return refuse(label, REASONS.nothing);
  const n = Math.max(1, Math.round(ui.snap / grid.cell));
  const axis = axisOf(aim.normal);
  const sign = along(aim.normal, axis) > 0 ? 1 : -1;
  const origin = [grid.origin.x, grid.origin.y, grid.origin.z];
  const lo = [0, 0, 0];
  const hi = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    if (a === axis) {
      const face = Math.round((along(aim.point, a) - origin[a]) / grid.cell);
      lo[a] = (action === "place") === sign > 0 ? face : face - n;
      hi[a] = lo[a] + n;
      continue;
    }
    const at = (p: Vec3): number => Math.floor(Math.floor((along(p, a) - origin[a]) / grid.cell + 1e-6) / n) * n;
    const first = at(aim.point);
    const last = dragTo ? Math.min(first + (MAX_RUN - 1) * n, Math.max(first - (MAX_RUN - 1) * n, at(dragTo))) : first;
    lo[a] = Math.min(first, last);
    hi[a] = Math.max(first, last) + n;
  }
  if (lo[0] < 0 || lo[1] < 0 || lo[2] < 0 || hi[0] > grid.nx || hi[1] > grid.ny || hi[2] > grid.nz) return refuse(label, REASONS.outside);

  const anchor = anchorCells(grid);
  const family = isTerrain(ui.block);
  const changes: CellChange[] = [];
  let blocked = false;
  for (let y = lo[1]; y < hi[1]; y++)
    for (let z = lo[2]; z < hi[2]; z++)
      for (let x = lo[0]; x < hi[0]; x++) {
        const i = indexIn(grid, x, y, z);
        const from = grid.data[i];
        let to = from;
        if (action === "place") to = from === AIR ? ui.block : from;
        else if (action === "remove") to = AIR;
        else if (from !== AIR && isTerrain(from) === family) to = ui.block;
        if (to === from) continue;
        if (inCells(anchor, x, y, z)) blocked = true;
        changes.push({ i, from, to });
      }
  if (blocked) return refuse(label, REASONS.anchor, boundsOf(grid, changes));
  if (action === "place" && buries(ctx, changes)) return refuse(label, REASONS.taken, boundsOf(grid, changes));
  return finish(ctx, label, { changes }, action === "place" ? REASONS.taken : REASONS.nothing);
}

/* ── Pieces ─────────────────────────────────────────────────────────────── */

/**
 * A wall, door, roof and the rest, sitting on the aimed surface and snapped to the grid. Ends meet walls already standing,
 * and a window or door aimed at the face of a wall is cut into it.
 */
export function piecePlan(ctx: ToolContext, aim: Aim, ui: BuildUi, dragTo?: Vec3): Plan {
  const { grid } = ctx;
  const label = `Place ${ui.piece}`;
  const piece = pieceCells(ui.piece, ui.block, ui.size, ui.rot);
  const step = Math.max(1, Math.round(ui.snap / grid.cell));
  const axis = axisOf(aim.normal);
  const sign = along(aim.normal, axis) > 0 ? 1 : -1;
  const size = [piece.nx, piece.ny, piece.nz];
  const origin = [grid.origin.x, grid.origin.y, grid.origin.z];
  const long = piece.nx >= piece.nz ? 0 : 2;
  const thin = 2 - long;
  const snapped = (p: Vec3, a: number): number => Math.round(((along(p, a) - origin[a]) / grid.cell - size[a] / 2) / step) * step;
  const at = [snapped(aim.point, 0), snapped(aim.point, 1), snapped(aim.point, 2)];
  const face = Math.round((along(aim.point, axis) - origin[axis]) / grid.cell);
  at[axis] = sign > 0 ? face : face - size[axis];

  const inside = aimedCell(grid, aim);
  const onWall = axis !== 1 && within(grid, inside.x, inside.y, inside.z) && isStructure(grid.data[indexIn(grid, inside.x, inside.y, inside.z)]);
  const opening = (ui.piece === "window" || ui.piece === "door") && onWall && axis === thin;
  if (opening) at[axis] = sign > 0 ? face - size[axis] : face;
  // Aimed at the side of something, a piece stands on the same floor as that thing does.
  if (onWall && ui.piece !== "roof" && ui.piece !== "floor") {
    let y = inside.y;
    while (y > 0 && isStructure(grid.data[indexIn(grid, inside.x, y - 1, inside.z)])) y--;
    at[1] = y;
  } else if (axis !== 1) at[1] = Math.floor((aim.point.y - origin[1]) / grid.cell / step) * step;
  if (!opening && (ui.piece === "wall" || ui.piece === "window" || ui.piece === "door" || ui.piece === "fence")) joinEnds(grid, at, size, long, thin, step);

  // Dragging repeats the piece: along a wall's length, or across the ground for floors and foundations.
  const counts = [1, 1, 1];
  const toward = [1, 1, 1];
  if (dragTo) {
    const tiles = ui.piece === "floor" || ui.piece === "foundation" || ui.piece === "roof";
    for (const a of tiles ? [0, 2] : [long]) {
      const moved = Math.round((along(dragTo, a) - along(aim.point, a)) / grid.cell / size[a]);
      counts[a] = Math.min(12, Math.abs(moved) + 1);
      toward[a] = moved < 0 ? -1 : 1;
    }
  }

  const anchor = anchorCells(grid);
  const changes: CellChange[] = [];
  let taken = 0;
  let wanted = 0;
  for (let cz = 0; cz < counts[2]; cz++)
    for (let cx = 0; cx < counts[0]; cx++) {
      const ox = at[0] + cx * toward[0] * size[0];
      const oy = at[1];
      const oz = at[2] + cz * toward[2] * size[2];
      if (ox < 0 || oy < 0 || oz < 0 || ox + size[0] > grid.nx || oy + size[1] > grid.ny || oz + size[2] > grid.nz) return refuse(label, REASONS.outside);
      for (let y = 0; y < size[1]; y++)
        for (let z = 0; z < size[2]; z++)
          for (let x = 0; x < size[0]; x++) {
            const to = piece.data[x + size[0] * (z + size[2] * y)];
            if (to === AIR && !opening) continue;
            const i = indexIn(grid, ox + x, oy + y, oz + z);
            const from = grid.data[i];
            if (to !== AIR) {
              wanted++;
              if (from !== AIR && from !== to) taken++;
            }
            if (from === to || (!opening && from !== AIR) || (opening && to === AIR && !isStructure(from))) continue;
            if (inCells(anchor, ox + x, oy + y, oz + z)) return refuse(label, REASONS.anchor);
            changes.push({ i, from, to });
          }
    }
  if (!opening && taken * 2 > wanted) return refuse(label, REASONS.taken, boundsOf(grid, changes));
  if (buries(ctx, changes)) return refuse(label, REASONS.taken, boundsOf(grid, changes));
  return finish(ctx, label, { changes }, REASONS.taken);
}

/** Nudges a wall by less than a snapping step so that one of its ends touches a wall already there, in line with it. */
function joinEnds(grid: VoxelGrid, at: number[], size: readonly number[], long: number, thin: number, step: number): void {
  const built = (a: number, t: number): boolean => {
    const x = long === 0 ? a : t;
    const z = long === 0 ? t : a;
    return within(grid, x, at[1], z) && isStructure(grid.data[indexIn(grid, x, at[1], z)]);
  };
  const reach = Math.max(2, step);
  let best: [number, number] | null = null;
  let score = Infinity;
  for (let dt = -reach; dt <= reach; dt++)
    for (let da = -reach; da <= reach; da++) {
      const cost = Math.abs(da) + Math.abs(dt);
      if (cost >= score) continue;
      const start = at[long] + da;
      const side = at[thin] + dt;
      const far = side + size[thin] - 1;
      // Both faces of the neighbour's end have to line up, and the wall itself must not already be there.
      const meets = (end: number): boolean => built(end, side) && built(end, far);
      if ((meets(start - 1) || meets(start + size[long])) && !built(start, side) && !built(start + size[long] - 1, side)) {
        best = [da, dt];
        score = cost;
      }
    }
  if (!best) return;
  at[long] += best[0];
  at[thin] += best[1];
}

/* ── Objects ────────────────────────────────────────────────────────────── */

export function objectPlan(ctx: ToolContext, aim: Aim, ui: BuildUi): Plan {
  const { grid } = ctx;
  const def = PROP_DEFS[ui.prop];
  const label = `Place ${def.label.toLowerCase()}`;
  if (!def.cost) return refuse(label, REASONS.nothing);
  if (aim.normal.y < 0.5) return refuse(label, REASONS.flat);
  let owned = 0;
  for (const id of ctx.props.keys()) if (!ctx.scenery.has(id)) owned++;
  if (!ctx.draft && owned >= DOC_LIMITS.props) return refuse(label, REASONS.full);
  const snap = (v: number): number => Math.round(v / ui.snap) * ui.snap;
  const prop: PlacedProp = { id: nextPropId(ctx.props, ctx.scenery)(), kind: ui.prop as PropKind, x: snap(aim.point.x), y: Math.round(aim.point.y / grid.cell) * grid.cell, z: snap(aim.point.z), rot: ui.rot };
  const problem = propProblem(ctx, prop);
  if (problem) return refuse(label, problem, propBox(prop));
  return finish(ctx, label, { changes: [], add: [prop] });
}

/* ── Terrain ────────────────────────────────────────────────────────────── */

/** What a terrain stroke remembers: columns already worked, so holding still does not dig forever, and the level it began at. */
export interface TerrainStroke {
  visited: Set<number>;
  level: number | null;
}
export const newStroke = (): TerrainStroke => ({ visited: new Set(), level: null });
export interface TerrainPlan extends Plan { columns: number[]; level: number | null }

/** Sculpting works in squares half a metre wide, so shaped land matches the generated island. */
const chunkOf = (grid: VoxelGrid): number => Math.max(1, Math.round(0.5 / grid.cell));

/** The top (first open cell) of the ground at a column, nearest the height `ref`. Null where there is no ground. */
function surfaceTop(data: Uint8Array, grid: VoxelGrid, x: number, z: number, ref: number): number | null {
  const layer = grid.nx * grid.nz;
  const column = x + grid.nx * z;
  let y = Math.min(grid.ny - 1, Math.max(0, ref - 1));
  if (isTerrain(data[column + layer * y])) {
    while (y + 1 < grid.ny && isTerrain(data[column + layer * (y + 1)])) y++;
    return y + 1;
  }
  const floor = Math.max(0, y - 20 * chunkOf(grid));
  while (y >= floor) {
    if (isTerrain(data[column + layer * y])) return y + 1;
    y--;
  }
  return null;
}

/** The highest of a square's cells, which all match on untouched ground. */
function squareTop(data: Uint8Array, grid: VoxelGrid, cx: number, cz: number, ref: number): number | null {
  const k = chunkOf(grid);
  let best: number | null = null;
  for (let z = cz * k; z < Math.min(grid.nz, cz * k + k); z++)
    for (let x = cx * k; x < Math.min(grid.nx, cx * k + k); x++) {
      const top = surfaceTop(data, grid, x, z, ref);
      if (top !== null && (best === null || top > best)) best = top;
    }
  return best;
}

interface Disc { cx: number; cz: number }
/** The squares under a brush centred on a world point. */
function discSquares(grid: VoxelGrid, x: number, z: number, radius: number, shape: BuildUi["brushShape"]): Disc[] {
  const size = chunkOf(grid) * grid.cell;
  const found: Disc[] = [];
  const u = (x - grid.origin.x) / size;
  const v = (z - grid.origin.z) / size;
  const r = radius / size;
  for (let cz = Math.floor(v - r); cz <= Math.floor(v + r); cz++)
    for (let cx = Math.floor(u - r); cx <= Math.floor(u + r); cx++) {
      const dx = cx + 0.5 - u;
      const dz = cz + 0.5 - v;
      if (shape === "round" ? dx * dx + dz * dz <= r * r : Math.abs(dx) <= r && Math.abs(dz) <= r) found.push({ cx, cz });
    }
  return found;
}
const insideGrid = (grid: VoxelGrid, cx: number, cz: number): boolean => {
  const k = chunkOf(grid);
  return cx >= 0 && cz >= 0 && cx * k + k <= grid.nx && cz * k + k <= grid.nz;
};

export interface Footprint { x: number; y: number; z: number; size: number }
/** Where the brush would touch, square by square, lying on the ground. */
export function brushFootprint(grid: VoxelGrid, aim: Aim, ui: BuildUi): Footprint[] {
  const k = chunkOf(grid);
  const inside = aimedCell(grid, aim);
  const centreX = aim.point.x - aim.normal.x * grid.cell * 0.5;
  const centreZ = aim.point.z - aim.normal.z * grid.cell * 0.5;
  const out: Footprint[] = [];
  for (const { cx, cz } of discSquares(grid, centreX, centreZ, ui.brush, ui.brushShape)) {
    if (!insideGrid(grid, cx, cz)) continue;
    const top = squareTop(grid.data, grid, cx, cz, inside.y + 1);
    if (top !== null) out.push({ x: grid.origin.x + cx * k * grid.cell, y: grid.origin.y + top * grid.cell, z: grid.origin.z + cz * k * grid.cell, size: k * grid.cell });
  }
  return out;
}

/** Cells written so far by the plan being drawn, read back before the grid's own. */
function overlay(grid: VoxelGrid) {
  const written = new Map<number, number>();
  return {
    get: (i: number): number => written.get(i) ?? grid.data[i],
    set(i: number, block: number): void {
      written.set(i, block);
    },
    changes(): CellChange[] {
      const out: CellChange[] = [];
      for (const [i, to] of written) if (grid.data[i] !== to) out.push({ i, from: grid.data[i], to });
      return out;
    },
  };
}

type Writes = ReturnType<typeof overlay>;

interface Land {
  ctx: ToolContext;
  writes: Writes;
  anchor: Cells;
  /** New surface heights, by square. */
  tops: Map<number, { cx: number; cz: number; top: number; was: number; cap: number }>;
  wide: number;
  ref: number;
  /** Heights already looked up, on the island now and as generated. Each square is asked about many times. */
  now: Map<number, number | null>;
  made: Map<number, number | null>;
}

const keyOf = (land: Land, cx: number, cz: number): number => cx + land.wide * cz;

function cachedTop(land: Land, cache: Land["now"], data: Uint8Array, cx: number, cz: number): number | null {
  if (!insideGrid(land.ctx.grid, cx, cz)) return null;
  const key = keyOf(land, cx, cz);
  let top = cache.get(key);
  if (top === undefined) {
    top = squareTop(data, land.ctx.grid, cx, cz, land.ref);
    cache.set(key, top);
  }
  return top;
}
const groundOf = (land: Land, cx: number, cz: number): number | null => cachedTop(land, land.now, land.ctx.grid.data, cx, cz);
const originalOf = (land: Land, cx: number, cz: number): number | null => cachedTop(land, land.made, land.ctx.base, cx, cz);
const heightOf = (land: Land, cx: number, cz: number): number | null => (insideGrid(land.ctx.grid, cx, cz) ? (land.tops.get(keyOf(land, cx, cz))?.top ?? groundOf(land, cx, cz)) : null);

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * Lays the grass cap, fringe, soil and rock under a square's new surface. Where the surface and everything round it match the
 * generated island again, the original cells go back, which costs nothing.
 */
function dress(land: Land, cx: number, cz: number, top: number, was: number, cap: number, moved: boolean): void {
  const { grid, base } = land.ctx;
  const k = chunkOf(grid);
  const layer = grid.nx * grid.nz;
  let restore = true;
  let exposed = false;
  for (const [dx, dz] of NEIGHBOURS) {
    const next = heightOf(land, cx + dx, cz + dz);
    if (next !== originalOf(land, cx + dx, cz + dz)) restore = false;
    if (next === null || next <= top - k) exposed = true;
  }
  // Broad teeth of grass hanging over an open face.
  const teeth = hash2(cx, cz, 91);
  const hang = !exposed || !isGrassy(cap) || teeth < 0.34 ? 0 : teeth < 0.74 ? 1 : 2;

  const matches = restore && originalOf(land, cx, cz) === top;
  for (let z = cz * k; z < cz * k + k; z++)
    for (let x = cx * k; x < cx * k + k; x++) {
      const column = x + grid.nx * z;
      const original = matches && (!moved || base[column + layer * (top - 1)] === cap);
      for (let y = top - 1; y >= 0; y--) {
        const i = column + layer * y;
        const now = land.writes.get(i);
        if (now !== AIR && !isTerrain(now)) continue;
        const depth = top - 1 - y;
        let want = now;
        if (original) {
          if (depth >= 5 * k && now === base[i]) break;
          // A square that did not move keeps its surface, which may have been painted.
          if (isTerrain(base[i]) && (moved || depth >= k)) want = base[i];
        } else if (now === AIR && y < was) {
          // Open air under the old surface is the island's underside, not a hole to fill.
          if (depth >= 5 * k) break;
          continue;
        } else if (depth < k + hang) {
          // A square that did not move only gains fringe.
          if (moved || (depth >= k && (now === B.soil || now === B.soilDark))) want = cap;
        } else if (!moved) break;
        else if (depth < 5 * k) {
          if (now === AIR || isGrassy(now) || now === cap) want = B.soil;
        } else if (now === AIR || isGrassy(now)) want = B.rock;
        else break;
        if (want !== now && !inCells(land.anchor, x, y, z)) land.writes.set(i, want);
      }
    }
}

/** Squares with an object standing on them, which the brush leaves alone. */
function occupied(ctx: ToolContext): Set<number> {
  const { grid } = ctx;
  const size = chunkOf(grid) * grid.cell;
  const wide = Math.ceil(grid.nx / chunkOf(grid));
  const out = new Set<number>();
  for (const prop of ctx.props.values()) {
    const box = propBox(prop);
    for (let cz = Math.floor((box.z0 - grid.origin.z) / size); cz < Math.ceil((box.z1 - grid.origin.z) / size); cz++)
      for (let cx = Math.floor((box.x0 - grid.origin.x) / size); cx < Math.ceil((box.x1 - grid.origin.x) / size); cx++) out.add(cx + wide * cz);
  }
  return out;
}

const terrainBlockOf = (ui: BuildUi): number => (isTerrain(ui.terrainBlock) ? ui.terrainBlock : B.grass);

/** One application of the chosen terrain tool at the aimed point. Only terrain is ever changed. */
export function terrainPlan(ctx: ToolContext, aim: Aim, ui: BuildUi, stroke: TerrainStroke = newStroke()): TerrainPlan {
  const tool = ui.terrain;
  if (tool === "islet") return { ...isletPlan(ctx, aim, ui), columns: [], level: null };
  const { grid } = ctx;
  const label = tool === "paint" ? "Paint ground" : `${tool[0].toUpperCase()}${tool.slice(1)} ground`;
  const k = chunkOf(grid);
  const hit = aimedCell(grid, aim);
  const land: Land = { ctx, writes: overlay(grid), anchor: anchorCells(grid), tops: new Map(), wide: Math.ceil(grid.nx / k), ref: hit.y + 1, now: new Map(), made: new Map() };
  const axis = axisOf(aim.normal);
  const facing = tool === "add" || tool === "remove";
  const columns: number[] = [];
  let level = stroke.level;
  if (level === null && (tool === "flatten" || tool === "terrace")) {
    const start = within(grid, hit.x, hit.y, hit.z) ? surfaceTop(grid.data, grid, hit.x, hit.z, land.ref) : null;
    if (start !== null) level = tool === "flatten" ? start : (Math.floor(start / (2 * k)) + 1) * 2 * k;
  }

  let outside = 0;
  let anchored = 0;
  let held = 0;

  if (facing && axis !== 1) {
    brushFace(land, aim, ui, axis, tool === "add", stroke, columns);
  } else {
    const busy = tool === "paint" ? new Set<number>() : occupied(ctx);
    const centreX = aim.point.x - aim.normal.x * grid.cell * 0.5;
    const centreZ = aim.point.z - aim.normal.z * grid.cell * 0.5;
    for (const { cx, cz } of discSquares(grid, centreX, centreZ, ui.brush, ui.brushShape)) {
      if (!insideGrid(grid, cx, cz)) {
        outside++;
        continue;
      }
      const key = keyOf(land, cx, cz);
      if (stroke.visited.has(key)) continue;
      let top = groundOf(land, cx, cz);
      // Adding over open air reaches out from the island at the aimed height.
      const reaching = top === null && tool === "add";
      if (reaching) top = aim.normal.y < 0 ? hit.y : hit.y + 1;
      if (top === null) continue;
      if (busy.has(key)) {
        held++;
        continue;
      }
      if (cx * k < land.anchor.x1 && cx * k + k > land.anchor.x0 && cz * k < land.anchor.z1 && cz * k + k > land.anchor.z0 && top > land.anchor.y0 && top - 5 * k < land.anchor.y1) {
        anchored++;
        continue;
      }
      let next = top;
      if (tool === "raise" || tool === "add") next = reaching ? top : top + k;
      else if (tool === "lower" || tool === "remove") next = top - k;
      else if (tool === "flatten") next = level ?? top;
      else if (tool === "terrace") next = level === null ? top : top < level ? level : Math.round(top / (2 * k)) * 2 * k;
      next = Math.max(k, Math.min(grid.ny, next));

      // Buildings are never cut into, lifted or left hanging.
      const reachTop = Math.max(next, top + 1);
      let blocked = false;
      for (let z = cz * k; z < cz * k + k; z++)
        for (let x = cx * k; x < cx * k + k; x++)
          for (let y = Math.min(top, next); y < Math.min(grid.ny, reachTop); y++) if (next !== top && isStructure(grid.data[indexIn(grid, x, y, z)])) blocked = true;
      if (blocked) {
        held++;
        continue;
      }

      const surface = grid.data[indexIn(grid, cx * k, Math.max(0, top - 1), cz * k)];
      let cap = isTerrain(surface) ? surface : terrainBlockOf(ui);
      if (tool === "add" || tool === "paint") cap = terrainBlockOf(ui);

      if (tool === "paint") {
        for (let z = cz * k; z < cz * k + k; z++)
          for (let x = cx * k; x < cx * k + k; x++)
            for (let y = top - 1; y >= Math.max(0, top - k); y--) {
              const i = indexIn(grid, x, y, z);
              if (isTerrain(grid.data[i]) && !inCells(land.anchor, x, y, z)) land.writes.set(i, cap);
            }
        columns.push(key);
        continue;
      }
      if (next === top && !reaching) continue;
      for (let z = cz * k; z < cz * k + k; z++)
        for (let x = cx * k; x < cx * k + k; x++) {
          for (let y = next; y < top; y++) {
            const i = indexIn(grid, x, y, z);
            if (isTerrain(land.writes.get(i)) && !inCells(land.anchor, x, y, z)) land.writes.set(i, AIR);
          }
          // Reaching out over air makes a shelf, not a column to the bottom of the world.
          if (reaching)
            for (let y = Math.max(0, next - 3 * k); y < next; y++) {
              const i = indexIn(grid, x, y, z);
              if (land.writes.get(i) === AIR && !inCells(land.anchor, x, y, z)) land.writes.set(i, y >= next - k ? cap : B.soil);
            }
        }
      land.tops.set(key, { cx, cz, top: next, was: top, cap });
      columns.push(key);
    }

    for (const square of land.tops.values()) dress(land, square.cx, square.cz, square.top, square.was, square.cap, true);
    const rim = new Set<number>();
    for (const square of land.tops.values())
      for (const [dx, dz] of NEIGHBOURS) {
        const cx = square.cx + dx;
        const cz = square.cz + dz;
        const key = keyOf(land, cx, cz);
        if (land.tops.has(key) || rim.has(key) || !insideGrid(grid, cx, cz) || busy.has(key)) continue;
        rim.add(key);
        const top = groundOf(land, cx, cz);
        const cap = top === null ? AIR : grid.data[indexIn(grid, cx * k, Math.max(0, top - 1), cz * k)];
        if (top !== null && isTerrain(cap)) dress(land, cx, cz, top, top, cap, false);
      }
  }

  const empty = anchored ? REASONS.anchor : held ? REASONS.taken : outside ? REASONS.outside : REASONS.nothing;
  const changes = land.writes.changes();
  const plan = buries(ctx, changes) ? refuse(label, REASONS.taken) : finish(ctx, label, { changes }, empty);
  return { ...plan, columns, level };
}

/** Add or remove against a cliff face or an overhang: a disc half a metre thick, flat against the face. */
function brushFace(land: Land, aim: Aim, ui: BuildUi, axis: number, adding: boolean, stroke: TerrainStroke, columns: number[]): void {
  const { grid } = land.ctx;
  const k = chunkOf(grid);
  const size = k * grid.cell;
  const sign = along(aim.normal, axis) > 0 ? 1 : -1;
  const face = Math.round((along(aim.point, axis) - (axis === 0 ? grid.origin.x : grid.origin.z)) / grid.cell);
  const from = adding === sign > 0 ? face : face - k;
  const across = axis === 0 ? aim.point.z - grid.origin.z : aim.point.x - grid.origin.x;
  const up = aim.point.y - grid.origin.y;
  const block = terrainBlockOf(ui);
  const r = ui.brush / size;
  for (let cy = Math.floor(up / size - r); cy <= Math.floor(up / size + r); cy++)
    for (let ca = Math.floor(across / size - r); ca <= Math.floor(across / size + r); ca++) {
      const da = ca + 0.5 - across / size;
      const dy = cy + 0.5 - up / size;
      if (ui.brushShape === "round" ? da * da + dy * dy > r * r : Math.abs(da) > r || Math.abs(dy) > r) continue;
      // Negative keys keep face squares apart from ground squares.
      const key = -1 - (ca + 1024 * cy);
      if (stroke.visited.has(key)) continue;
      columns.push(key);
      for (let a = from; a < from + k; a++)
        for (let b = ca * k; b < ca * k + k; b++)
          for (let y = cy * k; y < cy * k + k; y++) {
            const x = axis === 0 ? a : b;
            const z = axis === 0 ? b : a;
            if (!within(grid, x, y, z) || inCells(land.anchor, x, y, z)) continue;
            const i = indexIn(grid, x, y, z);
            const now = grid.data[i];
            if (!adding) {
              if (isTerrain(now)) land.writes.set(i, AIR);
              continue;
            }
            if (now !== AIR) continue;
            const above = y + 1 < grid.ny ? grid.data[i + grid.nx * grid.nz] : AIR;
            const covered = isTerrain(above) || y + 1 < (cy + 1) * k;
            const want = isGrassy(block) && covered ? B.soil : block;
            const original = land.ctx.base[i];
            land.writes.set(i, isTerrain(original) && isGrassy(original) === isGrassy(want) ? original : want);
          }
    }
}

/* ── Islets ─────────────────────────────────────────────────────────────── */

const isletSize = (brush: number): { radius: number; depth: number } => (brush <= 2 ? { radius: 2.5, depth: 3 } : brush <= 4 ? { radius: 4, depth: 4.5 } : { radius: 6, depth: 6 });

/** Where an islet aimed here would form. Aimed at a cliff it stands beside it, clear of the face. */
function isletSpot(grid: VoxelGrid, aim: Aim, brush: number) {
  const k = chunkOf(grid);
  const { radius, depth } = isletSize(brush);
  const reach = Math.abs(aim.normal.y) < 0.5 ? radius + 1 : 0;
  const x = aim.point.x + aim.normal.x * reach;
  const z = aim.point.z + aim.normal.z * reach;
  const top = Math.round((aim.point.y - grid.origin.y) / (k * grid.cell)) * k;
  const surface = grid.origin.y + top * grid.cell;
  const box: Box = { x0: x - radius, y0: surface - depth, z0: z - radius, x1: x + radius, y1: surface, z1: z + radius };
  return { radius, depth, x, z, top, box };
}

/** Just the box and footprint of an islet: enough to aim by while the pointer is still moving. */
export function isletOutline(grid: VoxelGrid, aim: Aim, ui: BuildUi): { plan: Plan; squares: Footprint[] } {
  const { radius, x, z, box } = isletSpot(grid, aim, ui.brush);
  const size = chunkOf(grid) * grid.cell;
  const squares = discSquares(grid, x, z, radius, "round")
    .filter(({ cx, cz }) => insideGrid(grid, cx, cz))
    .map(({ cx, cz }) => ({ x: grid.origin.x + cx * size, y: box.y1, z: grid.origin.z + cz * size, size }));
  return { plan: { label: "New islet", changes: [], add: [], remove: [], clear: [], box, ok: true, reason: null, cost: {} }, squares };
}

/** A new floating island in free air. The aimed height becomes its surface. */
function isletPlan(ctx: ToolContext, aim: Aim, ui: BuildUi): Plan {
  const { grid, base } = ctx;
  const label = "New islet";
  const k = chunkOf(grid);
  const size = k * grid.cell;
  const { radius, depth, x, z, top, box } = isletSpot(grid, aim, ui.brush);
  const anchor = anchorCells(grid);
  const cap = terrainBlockOf(ui);
  const changes: CellChange[] = [];
  const no = (reason: string): Plan => refuse(label, reason, box);
  for (const { cx, cz } of discSquares(grid, x, z, radius + 0.5, "round")) {
    const dx = grid.origin.x + (cx + 0.5) * size - x;
    const dz = grid.origin.z + (cz + 0.5) * size - z;
    const inward = 1 - (Math.hypot(dx, dz) + (hash2(cx, cz, 5) - 0.5) * 0.9) / radius;
    if (inward <= 0) continue;
    const hanging = hash2(cx >> 1, cz >> 1, 6);
    const deep = Math.max(2, Math.round((1 + (depth - 1) * Math.sqrt(inward) * (0.55 + 0.75 * hanging * hanging)) / size)) * k;
    const teeth = hash2(cx, cz, 7);
    const hang = !isGrassy(cap) || inward * radius > 0.75 || teeth < 0.34 ? 0 : teeth < 0.74 ? 1 : 2;
    const bottom = top - deep;
    if (!insideGrid(grid, cx, cz) || bottom < 0 || top > grid.ny) return no(REASONS.outside);
    for (let iz = cz * k; iz < cz * k + k; iz++)
      for (let ix = cx * k; ix < cx * k + k; ix++)
        for (let y = bottom; y < top; y++) {
          if (inCells(anchor, ix, y, iz)) return no(REASONS.anchor);
          const i = indexIn(grid, ix, y, iz);
          if (grid.data[i] !== AIR) return no(REASONS.taken);
          const d = top - 1 - y;
          let block: number = d < k + hang ? cap : d < 4 * k ? B.soil : d < 4 * k + 2 ? B.soilDark : d > deep * 0.72 ? B.rockDark : hash2(cx >> 2, cz >> 2, 8) > 0.55 ? B.rockCool : B.rock;
          if (isTerrain(base[i])) block = base[i];
          changes.push({ i, from: AIR, to: block });
        }
  }
  if (buries(ctx, changes)) return no(REASONS.taken);
  return finish(ctx, label, { changes });
}
