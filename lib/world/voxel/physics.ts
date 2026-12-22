/**
 * Moving a box-shaped body through voxel grids and plain boxes, one axis at a time.
 * Movement is swept against the faces ahead, so nothing is skipped over at any speed. Nothing here allocates.
 */
import type { VoxelGrid } from "../contracts";

export interface SolidBox { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
export interface Solids { grids: VoxelGrid[]; boxes: SolidBox[] }
/** x, y, z is the centre of the feet. */
export interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; half: number; height: number; grounded: boolean }
export interface MoveResult {
  hitWall: boolean;
  /** Height gained (or lost) by stepping, for the camera to smooth over. */
  stepped: number;
  /** Fall speed at the moment of landing, 0 otherwise. */
  landed: number;
}

/** Surfaces closer than this count as touching, not overlapping. */
const EPS = 1e-4;
/** The longest a single move may be: under the smallest cell. */
const SUB_STEP = 0.2;
const MAX_SNAP = 0.55;
/** How fast a body caught inside something is lifted out. */
const LIFT_SPEED = 4;
const X = 0;
const Y = 1;
const Z = 2;
type Axis = typeof X | typeof Y | typeof Z;

/** How far the body can travel along one axis, up to `delta`. Solids it already overlaps are ignored. */
function sweep(solids: Solids, x: number, y: number, z: number, half: number, height: number, axis: Axis, delta: number): number {
  if (delta === 0) return 0;
  const minX = x - half;
  const maxX = x + half;
  const minY = y;
  const maxY = y + height;
  const minZ = z - half;
  const maxZ = z + half;
  const lead = delta > 0 ? (axis === X ? maxX : axis === Y ? maxY : maxZ) : axis === X ? minX : axis === Y ? minY : minZ;
  let allowed = delta;

  for (let g = 0; g < solids.grids.length; g++) {
    const grid = solids.grids[g];
    const { cell, nx, ny, nz, data, origin } = grid;
    let x0 = Math.floor((minX + EPS - origin.x) / cell);
    let x1 = Math.floor((maxX - EPS - origin.x) / cell);
    let y0 = Math.floor((minY + EPS - origin.y) / cell);
    let y1 = Math.floor((maxY - EPS - origin.y) / cell);
    let z0 = Math.floor((minZ + EPS - origin.z) / cell);
    let z1 = Math.floor((maxZ - EPS - origin.z) / cell);
    const base = axis === X ? origin.x : axis === Y ? origin.y : origin.z;
    const count = axis === X ? nx : axis === Y ? ny : nz;
    // The cells ahead of the leading face, nearest first.
    let first: number;
    let last: number;
    if (delta > 0) {
      first = Math.max(0, Math.ceil((lead - EPS - base) / cell));
      last = Math.min(count - 1, Math.floor((lead + allowed - base) / cell));
    } else {
      first = Math.min(count - 1, Math.floor((lead + EPS - base) / cell) - 1);
      last = Math.max(0, Math.floor((lead + allowed - base) / cell));
    }
    const way = delta > 0 ? 1 : -1;
    if ((last - first) * way < 0) continue;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    z0 = Math.max(0, z0);
    x1 = Math.min(nx - 1, x1);
    y1 = Math.min(ny - 1, y1);
    z1 = Math.min(nz - 1, z1);
    search: for (let a = first; (last - a) * way >= 0; a += way) {
      const ax0 = axis === X ? a : x0;
      const ax1 = axis === X ? a : x1;
      const ay0 = axis === Y ? a : y0;
      const ay1 = axis === Y ? a : y1;
      const az0 = axis === Z ? a : z0;
      const az1 = axis === Z ? a : z1;
      for (let cy = ay0; cy <= ay1; cy++) {
        for (let cz = az0; cz <= az1; cz++) {
          for (let cx = ax0; cx <= ax1; cx++) {
            if (data[cx + nx * (cz + nz * cy)] === 0) continue;
            const gap = base + (delta > 0 ? a : a + 1) * cell - lead;
            allowed = delta > 0 ? Math.min(allowed, Math.max(0, gap)) : Math.max(allowed, Math.min(0, gap));
            break search;
          }
        }
      }
    }
  }

  for (let i = 0; i < solids.boxes.length; i++) {
    const box = solids.boxes[i];
    if (axis !== X && (box.x1 <= minX + EPS || box.x0 >= maxX - EPS)) continue;
    if (axis !== Y && (box.y1 <= minY + EPS || box.y0 >= maxY - EPS)) continue;
    if (axis !== Z && (box.z1 <= minZ + EPS || box.z0 >= maxZ - EPS)) continue;
    if (delta > 0) {
      const gap = (axis === X ? box.x0 : axis === Y ? box.y0 : box.z0) - lead;
      if (gap >= -EPS && gap < allowed) allowed = Math.max(0, gap);
    } else {
      const gap = (axis === X ? box.x1 : axis === Y ? box.y1 : box.z1) - lead;
      if (gap <= EPS && gap > allowed) allowed = Math.min(0, gap);
    }
  }
  return allowed;
}

/** True when a body standing here overlaps nothing. */
export function isClear(solids: Solids, x: number, y: number, z: number, half: number, height: number): boolean {
  for (let g = 0; g < solids.grids.length; g++) {
    const { cell, nx, ny, nz, data, origin } = solids.grids[g];
    const x0 = Math.max(0, Math.floor((x - half + EPS - origin.x) / cell));
    const x1 = Math.min(nx - 1, Math.floor((x + half - EPS - origin.x) / cell));
    const y0 = Math.max(0, Math.floor((y + EPS - origin.y) / cell));
    const y1 = Math.min(ny - 1, Math.floor((y + height - EPS - origin.y) / cell));
    const z0 = Math.max(0, Math.floor((z - half + EPS - origin.z) / cell));
    const z1 = Math.min(nz - 1, Math.floor((z + half - EPS - origin.z) / cell));
    for (let cy = y0; cy <= y1; cy++)
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) if (data[cx + nx * (cz + nz * cy)] !== 0) return false;
  }
  for (let i = 0; i < solids.boxes.length; i++) {
    const box = solids.boxes[i];
    if (box.x1 > x - half + EPS && box.x0 < x + half - EPS && box.y1 > y + EPS && box.y0 < y + height - EPS && box.z1 > z - half + EPS && box.z0 < z + half - EPS) return false;
  }
  return true;
}

/** The height of the first surface at or below (x, y, z), no further than `maxDrop`. */
export function groundBelow(solids: Solids, x: number, y: number, z: number, maxDrop: number): number | null {
  const drop = sweep(solids, x, y, z, 0.001, 0, Y, -maxDrop);
  return drop > -maxDrop ? y + drop : null;
}

const result: MoveResult = { hitWall: false, stepped: 0, landed: 0 };

/** Moves along x or z, stepping up onto a low ledge when `stepUp` allows. */
function walk(solids: Solids, body: Body, axis: typeof X | typeof Z, delta: number, stepUp: number): void {
  const { half, height } = body;
  const direct = sweep(solids, body.x, body.y, body.z, half, height, axis, delta);
  if (direct !== delta && stepUp > 0) {
    const rise = sweep(solids, body.x, body.y, body.z, half, height, Y, stepUp);
    const over = sweep(solids, body.x, body.y + rise, body.z, half, height, axis, delta);
    if (Math.abs(over) > Math.abs(direct) + EPS) {
      const x = axis === X ? body.x + over : body.x;
      const z = axis === Z ? body.z + over : body.z;
      const fall = sweep(solids, x, body.y + rise, z, half, height, Y, -rise);
      if (rise + fall > EPS) {
        body.x = x;
        body.z = z;
        body.y += rise + fall;
        result.stepped += rise + fall;
        if (over !== delta) blocked(body, axis);
        return;
      }
    }
  }
  if (axis === X) body.x += direct;
  else body.z += direct;
  if (direct !== delta) blocked(body, axis);
}

function blocked(body: Body, axis: typeof X | typeof Z): void {
  result.hitWall = true;
  if (axis === X) body.vx = 0;
  else body.vz = 0;
}

/**
 * Advances a body by its velocity. Gravity is the caller's to add to `vy`. The returned object is reused by the next call.
 */
export function moveBody(solids: Solids, body: Body, dt: number, stepUp = 0.55): MoveResult {
  result.hitWall = false;
  result.stepped = 0;
  result.landed = 0;
  const { half, height } = body;

  // Caught inside something (a block placed on top of you): rise out gently instead of falling through.
  const stuck = !isClear(solids, body.x, body.y, body.z, half, height);
  if (stuck) {
    body.y += LIFT_SPEED * dt;
    body.vy = Math.max(0, body.vy);
    body.grounded = false;
  }

  const travel = Math.max(Math.abs(body.vx), Math.abs(body.vy), Math.abs(body.vz)) * dt;
  const steps = Math.max(1, Math.ceil(travel / SUB_STEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const walking = body.grounded && body.vy <= 0;
    const step = walking ? stepUp : 0;
    if (body.vx !== 0) walk(solids, body, X, body.vx * h, step);
    if (body.vz !== 0) walk(solids, body, Z, body.vz * h, step);

    const fall = body.vy * h;
    let onGround = false;
    let moved = 0;
    if (fall !== 0) {
      moved = sweep(solids, body.x, body.y, body.z, half, height, Y, fall);
      body.y += moved;
      if (moved !== fall) {
        if (fall < 0) {
          onGround = true;
          if (!body.grounded) result.landed = Math.max(result.landed, -body.vy);
        }
        body.vy = 0;
      }
    }
    if (!onGround && body.vy <= 0 && !stuck) {
      // Still supported, or just walked off a small step: stay on the ground.
      const reach = walking ? Math.max(EPS * 2, Math.min(stepUp, MAX_SNAP)) : EPS * 2;
      const drop = sweep(solids, body.x, body.y, body.z, half, height, Y, -reach);
      if (drop > -reach) {
        body.y += drop;
        // The whole way down counts as a step, gravity's share included.
        if (walking) result.stepped += moved + drop;
        else if (!body.grounded) result.landed = Math.max(result.landed, -body.vy);
        body.vy = 0;
        onGround = true;
      }
    }
    body.grounded = onGround;
  }
  return result;
}
