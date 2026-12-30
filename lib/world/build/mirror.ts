/**
 * The mirror: whatever a plan does on one side of a line, it also does on the other. The line is held as `at`, where the cell
 * at v answers the cell at `at - v`, so a line between two cells and a line through one are both a whole number.
 */
import { AIR } from "../blocks";
import type { BuildUi, CellChange, PlacedProp, Vec3, VoxelGrid } from "../contracts";
import { DOC_LIMITS } from "../doc";
import { PROP_DEFS } from "../props";
import { anchorCells, boundsOf, boxesMeet, buries, finish, inCells, indexIn, isTerrain, nextPropId, propBox, propProblem, REASONS, refuse, within, type Plan, type ToolContext } from "./tools";

export type Mirror = NonNullable<BuildUi["mirror"]>;
export const OUTSIDE_MIRROR = "The other side is outside your island";

/** The line on the cell boundary nearest a point, on the snapping step. */
export function mirrorAt(grid: VoxelGrid, axis: Mirror["axis"], point: Vec3, snap: number): number {
  const step = Math.max(1, Math.round(snap / grid.cell));
  const boundary = Math.round((point[axis] - grid.origin[axis]) / grid.cell / step) * step;
  return 2 * boundary - 1;
}

/** Where a new line goes when nothing has been aimed at: the middle of the island. */
export const middleAt = (grid: VoxelGrid, axis: Mirror["axis"]): number => (axis === "x" ? grid.nx : grid.nz) - 1;

/**
 * The top of the first block under a point, and whether that block touches it. Null where there is only sky.
 * The small margin lets an object stand on a surface that is not on a whole cell.
 */
function footing(grid: VoxelGrid, prop: PlacedProp): { y: number; touching: boolean } | null {
  const x = Math.floor((prop.x - grid.origin.x) / grid.cell);
  const z = Math.floor((prop.z - grid.origin.z) / grid.cell);
  const start = Math.ceil((prop.y - grid.origin.y) / grid.cell - 1e-6) - 1;
  for (let y = Math.min(start, grid.ny - 1); y >= 0; y--) {
    if (within(grid, x, y, z) && grid.data[indexIn(grid, x, y, z)] !== AIR) return { y: grid.origin.y + (y + 1) * grid.cell, touching: y === start };
  }
  return null;
}

export function mirrorPlan(ctx: ToolContext, plan: Plan, mirror: Mirror): Plan {
  // A refusal has nothing to copy. One refused only for its price still does, and both sides are priced together.
  if (!plan.changes.length && !plan.add.length && !plan.remove.length) return plan;
  const { grid } = ctx;
  const { axis, at } = mirror;
  const changes: CellChange[] = [...plan.changes];
  const done = new Set(plan.changes.map((change) => change.i));
  const anchor = anchorCells(grid);
  for (const change of plan.changes) {
    let x = change.i % grid.nx;
    let z = Math.floor(change.i / grid.nx) % grid.nz;
    const y = Math.floor(change.i / (grid.nx * grid.nz));
    if (axis === "x") x = at - x;
    else z = at - z;
    if (!within(grid, x, y, z)) return refuse(plan.label, OUTSIDE_MIRROR, plan.box);
    const i = indexIn(grid, x, y, z);
    // A cell on the line, or one both sides reach, is done once.
    if (done.has(i)) continue;
    const from = grid.data[i];
    if (from === change.to) continue;
    // Building fills empty space; removing and recolouring only touch something of the same family.
    if (change.from === AIR ? from !== AIR : from === AIR || isTerrain(from) !== isTerrain(change.from)) continue;
    if (inCells(anchor, x, y, z)) return refuse(plan.label, REASONS.anchor, plan.box);
    done.add(i);
    changes.push({ i, from, to: change.to });
  }

  const line = grid.origin[axis] + ((at + 1) / 2) * grid.cell;
  const across = (prop: PlacedProp): PlacedProp => ({
    ...prop,
    x: axis === "x" ? 2 * line - prop.x : prop.x,
    z: axis === "z" ? 2 * line - prop.z : prop.z,
    rot: (((axis === "x" ? 4 : 6) - prop.rot) % 4) as PlacedProp["rot"],
  });

  const remove = [...plan.remove];
  for (const prop of plan.remove) {
    const twin = across(prop);
    for (const other of ctx.props.values()) {
      if (other.kind === twin.kind && !remove.some((entry) => entry.id === other.id) && Math.hypot(other.x - twin.x, other.y - twin.y, other.z - twin.z) < 0.3) {
        remove.push(other);
        break;
      }
    }
  }

  const add = [...plan.add];
  const taken = new Set([...ctx.scenery, ...plan.add.map((prop) => prop.id)]);
  for (const prop of plan.add) {
    const twin = across(prop);
    // Standing on the line, it is its own reflection.
    if (PROP_DEFS[prop.kind].solid ? boxesMeet(propBox(prop), propBox(twin)) : Math.hypot(prop.x - twin.x, prop.z - twin.z) < 0.4) continue;
    const next = { ...twin, id: nextPropId(ctx.props, taken)() };
    // What stands on something also stands on something over there, where the ground may lie lower or not at all.
    if (footing(grid, prop)?.touching) {
      const under = footing(grid, twin);
      if (!under) return refuse(plan.label, OUTSIDE_MIRROR, propBox(next));
      if (!under.touching) next.y = under.y;
    }
    const problem = propProblem(ctx, next);
    if (problem) return refuse(plan.label, problem === REASONS.outside ? OUTSIDE_MIRROR : problem, propBox(next));
    taken.add(next.id);
    add.push(next);
  }

  if (!ctx.draft && add.length > plan.add.length) {
    let owned = 0;
    for (const id of ctx.props.keys()) if (!ctx.scenery.has(id)) owned++;
    if (owned + add.length - remove.length > DOC_LIMITS.props) return refuse(plan.label, REASONS.full);
  }
  if (buries(ctx, changes, new Set(remove.map((prop) => prop.id)))) return refuse(plan.label, REASONS.taken, boundsOf(grid, changes));
  return finish(ctx, plan.label, { changes, add, remove });
}

/** One stretch of the line, lying on the ground of the column it crosses. */
export interface LinePiece { x0: number; z0: number; x1: number; z1: number; y: number }

export function mirrorLine(grid: VoxelGrid, { axis, at }: Mirror): LinePiece[] {
  const { cell, origin, nx, ny, nz } = grid;
  const boundary = (at + 1) / 2;
  const line = origin[axis] + boundary * cell;
  const length = axis === "x" ? nz : nx;
  const wide = axis === "x" ? nx : nz;
  const beside = [...new Set([Math.floor(boundary - 0.5), Math.ceil(boundary - 0.5)])].filter((v) => v >= 0 && v < wide);
  const top = (v: number, run: number): number => {
    for (let y = ny - 1; y >= 0; y--) if (isTerrain(grid.data[axis === "x" ? indexIn(grid, v, y, run) : indexIn(grid, run, y, v)])) return y + 1;
    return 0;
  };
  const pieces: LinePiece[] = [];
  let open: { from: number; height: number } | null = null;
  for (let run = 0; run <= length; run++) {
    const height = run < length ? Math.max(0, ...beside.map((v) => top(v, run))) : 0;
    if (open && height === open.height) continue;
    if (open) {
      const a = (axis === "x" ? origin.z : origin.x) + open.from * cell;
      const b = (axis === "x" ? origin.z : origin.x) + run * cell;
      const y = origin.y + open.height * cell;
      pieces.push(axis === "x" ? { x0: line, x1: line, z0: a, z1: b, y } : { x0: a, x1: b, z0: line, z1: line, y });
    }
    open = height ? { from: run, height } : null;
  }
  return pieces;
}
