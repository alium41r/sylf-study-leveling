/** What the ground is underfoot, where a person is, and where they sit: the small facts exploring needs. */
import type { WorldSound } from "../audio";
import { BLOCKS } from "../blocks";
import type { Interactable, IslandId, PropPlacement, SeatSpot, Vec3, VoxelGrid } from "../contracts";
import { groundBelow, isClear, type Solids } from "../voxel/physics";

export function islandAt({ x, y, z }: Vec3): IslandId {
  if (y < -5 && z > 42) return x < 0 ? "library" : "market";
  return x < -60 ? "home" : "dawnreach";
}

/** The block just under the feet, or 0 when there is none. */
export function blockUnder(grids: readonly VoxelGrid[], at: Vec3): number {
  for (let g = 0; g < grids.length; g++) {
    const { cell, origin, nx, ny, nz, data } = grids[g];
    const x = Math.floor((at.x - origin.x) / cell);
    const y = Math.floor((at.y - 0.06 - origin.y) / cell);
    const z = Math.floor((at.z - origin.z) / cell);
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
    const block = data[x + nx * (z + nz * y)];
    if (block) return block;
  }
  return 0;
}

export function stepSound(block: number): WorldSound {
  const resource = BLOCKS[block]?.resource;
  if (resource === "timber") return "step-wood";
  return resource === "stone" ? "step-stone" : "step-grass";
}

/** Metres covered by one footfall, matching the avatar's stride. */
export function footfall(speed: number): number {
  return (speed <= 3.2 ? 0.45 + 0.2 * speed : 1.09 + (speed - 3.2) * (1.26 / 3.3)) / 2;
}

/** The seat for a bench or a desk: the nearest bench or chair, facing its front or the desk. */
export function seatFor(item: Interactable, props: Iterable<PropPlacement>): SeatSpot {
  if (item.seat) return item.seat;
  const kind = item.kind === "study-desk" ? "chair" : "bench";
  let best: PropPlacement | null = null;
  let nearest = 2.5;
  for (const prop of props) {
    const d = Math.hypot(prop.x - item.x, prop.z - item.z);
    if (prop.kind === kind && d < nearest && Math.abs(prop.y - item.y) < 1.5) {
      best = prop;
      nearest = d;
    }
  }
  if (!best) return { x: item.x, y: item.y, z: item.z, yaw: 0 };
  // A front is +z when unturned, and an avatar's yaw of 0 faces -z.
  const yaw = kind === "chair" ? Math.atan2(best.x - item.x, best.z - item.z) : (best.rot * Math.PI) / 2 + Math.PI;
  return { x: best.x, y: best.y, z: best.z, yaw };
}

/** How far from a seat someone stands up, nearest first. */
const STEPS = [0.75, 1.1, 1.5];

/**
 * Free floor to stand on after sitting: in front, then either side, then behind. Failing all of those, where they sat down
 * from, which they certainly fitted.
 */
export function standSpot(solids: Solids, seat: SeatSpot, from: Vec3): Vec3 {
  const fx = -Math.sin(seat.yaw);
  const fz = -Math.cos(seat.yaw);
  for (const step of STEPS) {
    for (const [dx, dz] of [[fx, fz], [fz, -fx], [-fz, fx], [-fx, -fz]]) {
      const x = seat.x + dx * step;
      const z = seat.z + dz * step;
      const ground = groundBelow(solids, x, seat.y + 0.6, z, 1.1);
      // Level with the seat's own floor, so nobody stands up on to a table or off a gallery.
      if (ground === null || Math.abs(ground - seat.y) > 0.3) continue;
      // Nothing between the seat and there, such as the back of a booth.
      const open = isClear(solids, x, ground + 0.02, z, 0.3, 1.9) && isClear(solids, seat.x + dx * step * 0.5, ground + 1.1, seat.z + dz * step * 0.5, 0.1, 0.4);
      if (open) return { x, y: ground, z };
    }
  }
  return from;
}
