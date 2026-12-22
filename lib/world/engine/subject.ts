/** What the construction camera should open on: the thing being looked at if the person built it, else the whole island. */
import { Vector3, type PerspectiveCamera } from "three";
import { AIR } from "../blocks";
import { getBlueprint } from "../gen/blueprints";
import type { Vec3, VoxelGrid } from "../contracts";
import type { Subject } from "../play/buildCamera";
import { raycastGrids } from "../voxel/raycast";

/** Fewer connected cells than this is a stray block, not something to frame. */
const SMALL = 40;
const LARGE = 60_000;
/** Room in metres left round a built thing. */
const MARGIN = 1.5;
const SIGHT = 60;

/** Columns this far apart, in cells, are enough to trace an island's outline. */
const STRIDE = 4;

/** The corners of a box round a set of cells, in world metres. */
function around(grid: VoxelGrid, cells: Iterable<number>, margin: number): Subject {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const i of cells) {
    const x = i % grid.nx;
    const z = Math.floor(i / grid.nx) % grid.nz;
    const y = Math.floor(i / (grid.nx * grid.nz));
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1);
  }
  const { origin, cell } = grid;
  return Array.from({ length: 8 }, (_, n) => ({
    x: origin.x + (n & 1 ? x1 : x0) * cell + (n & 1 ? margin : -margin),
    y: origin.y + (n & 2 ? y1 : y0) * cell,
    z: origin.z + (n & 4 ? z1 : z0) * cell + (n & 4 ? margin : -margin),
  }));
}

/** The top of the ground and of whatever stands on it, sampled across the island. The deep underside does not count. */
export function wholeIsland(grid: VoxelGrid): Subject {
  const { nx, ny, nz, origin, cell, data } = grid;
  const floor = Math.max(0, Math.floor(-origin.y / cell) - 4);
  const points: Vec3[] = [];
  for (let z = 0; z < nz; z += STRIDE)
    for (let x = 0; x < nx; x += STRIDE)
      for (let y = ny - 1; y >= floor; y--) {
        if (data[x + nx * (z + nz * y)] === AIR) continue;
        points.push({ x: origin.x + x * cell, y: origin.y + (y + 1) * cell, z: origin.z + z * cell });
        break;
      }
  return points;
}

/** The built thing at the middle of the view, or null. */
export function lookedAt(grid: VoxelGrid, base: Uint8Array, camera: PerspectiveCamera): Subject | null {
  const hit = raycastGrids([grid], camera.position, camera.getWorldDirection(new Vector3()), SIGHT);
  if (!hit) return null;
  const built = (i: number): boolean => grid.data[i] !== AIR && grid.data[i] !== base[i];
  const start = hit.x + grid.nx * (hit.z + grid.nz * hit.y);
  if (!built(start)) return null;
  const layer = grid.nx * grid.nz;
  const found = new Set([start]);
  const queue = [start];
  while (queue.length && found.size < LARGE) {
    const i = queue.pop()!;
    const x = i % grid.nx;
    const z = Math.floor(i / grid.nx) % grid.nz;
    for (const next of [x > 0 ? i - 1 : -1, x < grid.nx - 1 ? i + 1 : -1, z > 0 ? i - grid.nx : -1, z < grid.nz - 1 ? i + grid.nx : -1, i - layer, i + layer]) {
      if (next < 0 || next >= grid.data.length || found.has(next) || !built(next)) continue;
      found.add(next);
      queue.push(next);
    }
  }
  if (found.size < SMALL) return null;
  // Smaller than a cottage, it is not worth closing in on: the whole island says more, and leaves room to build.
  const [low, , , , , , , high] = around(grid, found, 0);
  const cottage = getBlueprint("cozy-cottage")!;
  if ((high.x - low.x) * (high.z - low.z) < cottage.nx * cottage.nz * grid.cell * grid.cell) return null;
  return around(grid, found, MARGIN);
}
