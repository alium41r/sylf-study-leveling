/** Which cell a ray meets first (Amanatides and Woo). Used for picking and building. */
import type { RayHit, Vec3, VoxelGrid } from "../contracts";

/**
 * The first solid cell within `max` metres. `normal` points out of the face that was entered. A ray starting inside a
 * solid cell hits it at distance 0, with the normal facing back along the ray's main axis.
 */
export function raycastGrid(grid: VoxelGrid, origin: Vec3, dir: Vec3, max: number): RayHit | null {
  const length = Math.hypot(dir.x, dir.y, dir.z);
  if (!(length > 0)) return null;
  const d = [dir.x / length, dir.y / length, dir.z / length];
  const o = [origin.x - grid.origin.x, origin.y - grid.origin.y, origin.z - grid.origin.z];
  const n = [grid.nx, grid.ny, grid.nz];
  const { cell } = grid;

  // Clip the ray to the grid's box.
  let enter = 0;
  let exit = max;
  let face = -1;
  for (let a = 0; a < 3; a++) {
    if (d[a] === 0) {
      if (o[a] < 0 || o[a] >= n[a] * cell) return null;
      continue;
    }
    const low = -o[a] / d[a];
    const high = (n[a] * cell - o[a]) / d[a];
    const near = Math.min(low, high);
    if (near > enter) {
      enter = near;
      face = a;
    }
    exit = Math.min(exit, Math.max(low, high));
  }
  if (enter > exit) return null;

  const at = [0, 0, 0];
  const step = [0, 0, 0];
  const next = [Infinity, Infinity, Infinity];
  const delta = [Infinity, Infinity, Infinity];
  for (let a = 0; a < 3; a++) {
    at[a] = Math.min(n[a] - 1, Math.max(0, Math.floor((o[a] + d[a] * enter) / cell)));
    if (d[a] === 0) continue;
    step[a] = d[a] > 0 ? 1 : -1;
    next[a] = ((at[a] + (d[a] > 0 ? 1 : 0)) * cell - o[a]) / d[a];
    delta[a] = cell / Math.abs(d[a]);
  }

  let distance = enter;
  for (;;) {
    const block = grid.data[at[0] + grid.nx * (at[2] + grid.nz * at[1])];
    if (block !== 0) {
      const normal = [0, 0, 0];
      let axis = face;
      if (axis < 0) {
        axis = Math.abs(d[0]) >= Math.abs(d[1]) ? 0 : 1;
        if (Math.abs(d[2]) > Math.abs(d[axis])) axis = 2;
      }
      normal[axis] = d[axis] > 0 ? -1 : 1;
      return {
        grid,
        x: at[0],
        y: at[1],
        z: at[2],
        block,
        normal: { x: normal[0], y: normal[1], z: normal[2] },
        distance,
        point: { x: origin.x + d[0] * distance, y: origin.y + d[1] * distance, z: origin.z + d[2] * distance },
      };
    }
    face = next[0] <= next[1] ? (next[0] <= next[2] ? 0 : 2) : next[1] <= next[2] ? 1 : 2;
    distance = next[face];
    at[face] += step[face];
    next[face] += delta[face];
    if (distance > max || at[face] < 0 || at[face] >= n[face]) return null;
  }
}

/** The nearest hit across several grids. */
export function raycastGrids(grids: readonly VoxelGrid[], origin: Vec3, dir: Vec3, max: number): RayHit | null {
  let best: RayHit | null = null;
  for (const grid of grids) {
    const hit = raycastGrid(grid, origin, dir, best ? best.distance : max);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  }
  return best;
}
