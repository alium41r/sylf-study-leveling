/** The far islet and its one lamp. */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { cellOf, createGrid, fillBox } from "../voxel/grid";
import { FAR_ISLET, FAR_LAMP } from "./story-spots";
import { blob, sculptIsland } from "./terrain";

/** A grid of its own: it floats clear of the hub on purpose. */
export function farIslet(): VoxelGrid {
  const { x, y, z, radius } = FAR_ISLET;
  const grid = createGrid("dawnreach-far-islet", 0.5, { x: x - 6, y: y - 12, z: z - 6 }, 24, 34, 24);
  sculptIsland(grid, { inside: blob(x, z, radius, radius, 0.4, 91), height: () => y, depth: 8, seed: 92, layers: { datum: y, soil: 1.5 } });
  // A stone foot, a great pane of lantern glass a metre across, and a slate cap: bright enough to be seen from the plaza.
  const foot = cellOf(grid, { x: FAR_LAMP.x, y, z: FAR_LAMP.z });
  const box = (dx: number, dy: number, dz: number, w: number, h: number, block: number) =>
    fillBox(grid, foot.x + dx, foot.y + dy, foot.z + dz, foot.x + dx + w - 1, foot.y + dy + h - 1, foot.z + dz + w - 1, block);
  box(-1, 0, -1, 2, 3, B.stone);
  box(-2, 3, -2, 4, 1, B.slate);
  box(-1, 4, -1, 2, 3, B.lantern);
  box(-2, 7, -2, 4, 1, B.slate);
  return grid;
}
