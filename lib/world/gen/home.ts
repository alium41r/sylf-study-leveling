/** The player's own island as it is first found: open grass, one low terrace, a cherry tree and the arrival stone. */
import { B } from "../blocks";
import { HOME, type IslandBuild } from "../contracts";
import { createGrid, fillBox, cellOf } from "../voxel/grid";
import { echoAt } from "./echoes";
import { LOCKER } from "./story-spots";
import { blob, dressing, paintPath, rectShape, scatter, sculptIsland, surfaceAt, terrace, union } from "./terrain";

export function buildHome(): IslandBuild {
  const grid = createGrid("home", HOME.cell, HOME.origin, HOME.nx, HOME.ny, HOME.nz);
  // The eastern neck runs straight to x = -60, where the stone bridge to Dawnreach lands.
  const outline = union(blob(-84, 0, 17.5, 15.5, 1.7, 41), blob(-73, 2, 8, 8, 1, 42), rectShape(-72, -3.5, -60, 3.5));
  sculptIsland(grid, { inside: outline, height: () => 0, depth: 16, seed: 40, layers: { datum: 0, soil: 2.5 } });
  terrace(grid, blob(-93, -8, 8, 6.5, 1.4, 43), 0.5, 44);
  terrace(grid, blob(-95, -10, 4.5, 3.5, 1, 45), 1, 46);
  paintPath(grid, [{ x: -60, z: 0 }, { x: -65, z: 0 }, { x: -68, z: 1 }], 2.4, B.path, 47);

  // Little outcrops of flat stone, a quarter metre proud of the grass.
  for (const [x, z] of [[-91, 8], [-72, -10], [-84, -13]] as const) {
    for (const [dx, dz, w, d] of [[0, 0, 1.25, 0.75], [1, 0.75, 0.75, 0.75], [-0.75, 1, 0.75, 0.5]] as const) {
      const ground = surfaceAt(grid, x + dx, z + dz);
      if (ground === null) continue;
      const from = cellOf(grid, { x: x + dx, y: ground, z: z + dz });
      fillBox(grid, from.x, from.y, from.z, from.x + w / HOME.cell - 1, from.y, from.z + d / HOME.cell - 1, B.rock);
    }
  }

  const dress = dressing("home", grid);
  dress.add("cherry-large", -92, 6, 0);
  dress.add("cherry-small", -96, -5, 1);
  dress.add("mossy-rock", -94, 9, 1);
  dress.add("bush", -97, 3);
  dress.add("bush-flower", -89, 9);
  dress.add("flowers", -89, 6);
  dress.add("flowers", -94, 3);
  dress.add("arrival-anchor", -62, 0, 1);
  dress.add("locker-chest", LOCKER.x, LOCKER.z, 0, LOCKER.y);
  // Tufts gather near the rim and leave the middle free to build on.
  const rim = (x: number, z: number) => outline(x, z) > 0.8 && outline(x, z) < 4 && x < -68;
  scatter(48, { x0: -101, z0: -16, x1: -68, z1: 16 }, 26, 2.2, rim).forEach((p, n) => dress.add("grass-tuft", p.x, p.z, (n % 4) as 0 | 1 | 2 | 3));

  const echo = echoAt("echo-5", -94.5, surfaceAt(grid, -94.5, -10.5) ?? 0, -10.5, 1);
  return {
    id: "home",
    grids: [grid],
    props: [...dress.props, echo.prop],
    water: [],
    columns: [],
    interactables: [{ id: "home-anchor", kind: "anchor", x: -62, y: 0, z: 0, radius: 2, prompt: "Arrival stone", title: "Your island", text: "This stone is where you arrive. The ground around it stays as it is, so there is always a safe place to land." }, echo.interactable, { id: "locker", kind: "locker", ...LOCKER, radius: 1.4, prompt: "Open your locker" }],
    arrival: { x: -62, y: 0, z: 0, yaw: Math.PI / 2 },
  };
}
