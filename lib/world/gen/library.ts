/** Library Isle: a long stair down to a great reading house, a garden to sit in and a rising wind to go home on. */
import { B } from "../blocks";
import type { IslandBuild, Interactable, Rot } from "../contracts";
import { createGrid } from "../voxel/grid";
import { anchorAt, gazebo, longStairs, placeModel } from "./buildings";
import { echoAt } from "./echoes";
import { libraryHall } from "./library-hall";
import { blob, dressing, paintPath, rectShape, scatter, sculptIsland, surfaceAt, terrace, union } from "./terrain";

const GROUND = -14;
const HALL = { x: -34, z: 87 };

export function buildLibrary(): IslandBuild {
  const grid = createGrid("library", 0.5, { x: -68, y: -36, z: 48 }, 128, 52, 136);
  const outline = union(blob(-36, 84, 28, 28, 1.8, 61), rectShape(-25.5, 53, -18.5, 62), blob(-34, 57, 4.5, 4.5, 0.4, 62));
  sculptIsland(grid, { inside: outline, height: () => GROUND, depth: 20, seed: 60, layers: { datum: GROUND, soil: 2.5 } });
  terrace(grid, blob(-10.5, 90, 3, 6, 0.6, 63), GROUND + 0.5, 64);
  paintPath(grid, [{ x: -22, z: 54 }, { x: -22, z: 60 }, { x: -28, z: 64 }, { x: -34, z: 66 }, { x: -34, z: 71 }], 3, B.path, 65);
  paintPath(grid, [{ x: -40, z: 67.5 }, { x: -28, z: 67.5 }], 5, B.path, 66);
  paintPath(grid, [{ x: -28, z: 61 }, { x: -36, z: 59 }], 2, B.path, 67);
  paintPath(grid, [{ x: -28, z: 66 }, { x: -15, z: 72 }, { x: -13.5, z: 84 }], 2, B.path, 69);
  paintPath(grid, [{ x: -40, z: 66 }, { x: -48, z: 66 }], 2, B.path, 70);

  const hall = libraryHall();
  const at = (name: string) => anchorAt(hall, name, HALL.x, GROUND, HALL.z, 2);
  const dress = dressing("library", grid);
  const interactables: Interactable[] = [];

  const desk = (name: string, x: number, y: number, z: number) => {
    dress.add("desk", x, z, 0, y);
    dress.add("chair", x, z + 0.75, 2, y);
    interactables.push({ id: name, kind: "study-desk", x, y, z, radius: 1.6, prompt: "Sit down and study", title: "Study desk", text: "Desks here open your Sylf timer. Time on the timer is what counts." });
  };
  for (const name of ["desk-a", "desk-b", "desk-c", "desk-d", "desk-loft"]) {
    const p = at(name);
    desk(`library-${name}`, p.x, p.y, p.z);
  }
  for (const dx of [-5.5, 5.5]) dress.add("pots", at("porch").x + dx, at("porch").z, 0, at("porch").y);

  // The reading garden east of the house.
  desk("library-desk-garden", -13, surfaceAt(grid, -13, 76) ?? GROUND, 76);
  for (const [n, [x, z, rot]] of ([[-19, 64, 0], [-10.5, 82, 3], [-58, 84, 1]] as const).entries()) {
    dress.add("bench", x, z, rot);
    interactables.push({ id: `library-bench-${n}`, kind: "bench", x, y: surfaceAt(grid, x, z) ?? GROUND, z, radius: 1.5, prompt: "Sit for a while" });
  }
  dress.add("cherry-large", -12, 70, 0);
  dress.add("cherry-small", -12, 96, 2);
  dress.add("cherry-small", -57, 76, 1);
  dress.add("tree-tall", -59, 92);
  dress.add("tree-round", -50, 106);
  dress.add("tree-tall", -22, 106);
  dress.add("cherry-large", -36, 108, 1);
  for (const [x, z] of [[-24.5, 58], [-24.5, 65], [-30.5, 69], [-37.5, 69], [-31, 62]] as const) dress.add("lantern-post", x, z, x < -30 ? 0 : 2);
  dress.add("signpost", -19.8, 57.5, 2);
  interactables.push({ id: "library-sign", kind: "sign", x: -19.8, y: GROUND, z: 57.5, radius: 1.8, prompt: "Read the sign", title: "Library Isle", text: "Quiet reading inside. Seats for one, for two and for a whole table. The wind by the western edge will carry you home." });
  const clear = (x: number, z: number) => outline(x, z) > 1.2 && (x < -53 || x > -15.5 || z > 103);
  scatter(68, { x0: -66, z0: 58, x1: -6, z1: 114 }, 80, 1.6, clear).forEach((p, n) =>
    dress.add((["grass-tuft", "grass-tuft", "flowers", "bush-flower", "bush"] as const)[n % 5], p.x, p.z, (n % 4) as Rot));

  const bower = gazebo();
  const echoes = [
    echoAt("echo-6", -36, (surfaceAt(grid, -36, 59) ?? GROUND), 59.5, 0),
    echoAt("echo-7", bower.anchors.inside.x - 50, GROUND + 0.25, 66, 2),
  ];
  const stairs = longStairs("library-stairs", -24, 29, 0, GROUND, 25);
  // On the lower landing, against the western parapet.
  const landing = surfaceAt(stairs, -23, 45);
  echoes.push(echoAt("echo-10", -23, landing ?? GROUND, 45, 1));

  return {
    id: "library",
    grids: [grid, placeModel("library-hall", hall, HALL.x, GROUND, HALL.z, 2), placeModel("library-gazebo", bower, -50, GROUND, 66, 1), stairs],
    props: [...dress.props, ...echoes.map((e) => e.prop)],
    water: [],
    columns: [{ id: "library-wind", x: -34, z: 56, radius: 2, bottom: GROUND, top: 10, to: "dawnreach" }],
    interactables: [...interactables, ...echoes.map((e) => e.interactable)],
    arrival: { x: -22, y: GROUND, z: 56.5, yaw: Math.PI },
  };
}
