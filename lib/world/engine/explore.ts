/** What the ground is underfoot, where a person is, and where they sit: the small facts exploring needs. */
import type { WorldSound } from "../audio";
import { BLOCKS } from "../blocks";
import type { Interactable, IslandId, PropPlacement, Vec3, VoxelGrid } from "../contracts";

export function islandAt({ x, y, z }: Vec3): IslandId {
  if (x < -60) return "home";
  if (y < -5 && z > 42) return x < 0 ? "library" : "market";
  return "dawnreach";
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

interface Seat { x: number; y: number; z: number; yaw: number }

/** The seat for a bench or a desk: the nearest bench or chair, facing its front or the desk. */
export function seatFor(item: Interactable, props: Iterable<PropPlacement>): Seat {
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
