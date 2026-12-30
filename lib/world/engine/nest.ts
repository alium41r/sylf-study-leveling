/** Where the pet lies at home until told otherwise: open flat grass near the middle of the island, clear of everything standing. */
import type { PropPlacement, Vec3 } from "../contracts";
import { groundBelow, type SolidBox, type Solids } from "../voxel/physics";
import { solidBoxes } from "./props";

/** A little east of the middle, in plain sight of anyone stepping off the bridge. */
const MIDDLE = { x: -79, z: 3 };
const REACH = 12;
/** How far its body and a little room round it reach. */
const BODY = 0.9;

/** The ground height there if the pet can lie on it, and null if something is in the way. */
export function openGround(solids: Solids, props: readonly PropPlacement[], x: number, z: number): number | null {
  const ground: Solids = { grids: solids.grids, boxes: [] };
  const height = groundBelow(ground, x, 30, z, 40);
  if (height === null || Math.abs(height) > 1.05) return null;
  for (const dx of [-BODY, 0, BODY])
    for (const dz of [-BODY, 0, BODY]) if (groundBelow(ground, x + dx, 30, z + dz, 40) !== height) return null;
  const boxes: SolidBox[] = [];
  for (const prop of props) {
    // Soft things have no solid part, so their middles are kept clear of as well.
    if (Math.abs(prop.x - x) < BODY + 0.4 && Math.abs(prop.z - z) < BODY + 0.4) return null;
    if (Math.abs(prop.x - x) < 8 && Math.abs(prop.z - z) < 8) solidBoxes(prop, boxes);
  }
  return boxes.some((box) => x + BODY > box.x0 && x - BODY < box.x1 && z + BODY > box.z0 && z - BODY < box.z1) ? null : height;
}

/** The open spot nearest the middle, or null when the island has been built over. */
export function nestSpot(solids: Solids, props: readonly PropPlacement[]): Vec3 | null {
  for (let ring = 0; ring <= REACH; ring++)
    for (let i = -ring; i <= ring; i++)
      for (const [x, z] of [[MIDDLE.x + ring, MIDDLE.z + i], [MIDDLE.x - ring, MIDDLE.z + i], [MIDDLE.x + i, MIDDLE.z + ring], [MIDDLE.x + i, MIDDLE.z - ring]]) {
        const y = openGround(solids, props, x, z);
        if (y !== null) return { x, y, z };
      }
  return null;
}
