/** Library Isle: a long stair down to a two storey reading hall, a garden to sit in and a rising wind to go home on. */
import { B } from "../blocks";
import type { IslandBuild, Interactable, Rot } from "../contracts";
import { createGrid } from "../voxel/grid";
import { anchorAt, gazebo, libraryHall, longStairs, placeModel } from "./buildings";
import { echoAt } from "./echoes";
import { blob, dressing, paintPath, rectShape, scatter, sculptIsland, surfaceAt, terrace, union } from "./terrain";

const GROUND = -14;
const HALL = { x: -28, z: 75 };

export function buildLibrary(): IslandBuild {
  const grid = createGrid("library", 0.5, { x: -46, y: -36, z: 48 }, 80, 52, 84);
  const outline = union(blob(-26, 70, 16.5, 16.5, 1.6, 61), rectShape(-25.5, 53, -18.5, 62), blob(-34, 57, 4.5, 4.5, 0.4, 62));
  sculptIsland(grid, { inside: outline, height: () => GROUND, depth: 16, seed: 60, layers: { datum: GROUND, soil: 2.5 } });
  terrace(grid, blob(-14, 77, 5, 6, 1, 63), GROUND + 0.5, 64);
  paintPath(grid, [{ x: -22, z: 54 }, { x: -22, z: 60 }, { x: -26, z: 65 }, { x: -28, z: 68 }], 3, B.path, 65);
  paintPath(grid, [{ x: -23, z: 59 }, { x: -29, z: 57 }, { x: -33.5, z: 56 }], 2, B.path, 66);
  paintPath(grid, [{ x: -28, z: 67 }, { x: -33, z: 65 }, { x: -36, z: 65 }], 1.8, B.path, 67);

  const hall = libraryHall();
  const at = (name: string) => anchorAt(hall, name, HALL.x, GROUND, HALL.z, 2);
  const dress = dressing("library", grid);
  const interactables: Interactable[] = [];

  const desk = (name: string, x: number, y: number, z: number) => {
    dress.add("desk", x, z, 0, y);
    dress.add("chair", x, z - 0.75, 0, y);
    interactables.push({ id: name, kind: "study-desk", x, y, z, radius: 1.6, prompt: "Sit down and study", title: "Study desk", text: "Desks here open your Sylf timer. Time on the timer is what counts." });
  };
  for (const name of ["desk-a", "desk-b", "desk-c", "desk-d", "desk-loft"]) {
    const p = at(name);
    desk(`library-${name}`, p.x, p.y, p.z);
  }
  // Shelves stand with their backs to the walls. The hall is turned about, so west and east swap.
  const shelves: [string, Rot][] = [["shelf-w1", 3], ["shelf-w2", 3], ["shelf-e1", 1], ["shelf-e2", 1], ["shelf-n1", 2], ["shelf-n2", 2], ["loft-shelf-a", 2], ["loft-shelf-b", 1]];
  for (const [name, rot] of shelves) {
    const p = at(name);
    dress.add("bookshelf", p.x, p.z, rot, p.y);
  }
  const centre = at("centre");
  dress.add("rug", centre.x, centre.z, 0, centre.y);
  for (const dx of [-2.75, 2.75]) dress.add("pots", at("porch").x + (dx < 0 ? 0.5 : 6.5), at("porch").z, 0, at("porch").y);

  // The reading garden east of the path.
  desk("library-desk-garden", -15.5, surfaceAt(grid, -15.5, 66) ?? GROUND, 66);
  for (const [n, [x, z, rot]] of ([[-16, 61, 0], [-13.5, 70, 3], [-37.5, 71, 1]] as const).entries()) {
    dress.add("bench", x, z, rot);
    interactables.push({ id: `library-bench-${n}`, kind: "bench", x, y: surfaceAt(grid, x, z) ?? GROUND, z, radius: 1.5, prompt: "Sit for a while" });
  }
  dress.add("cherry-large", -13, 74.5, 0);
  dress.add("cherry-small", -14, 63, 2);
  dress.add("cherry-small", -38, 76, 1);
  dress.add("tree-tall", -40, 70);
  dress.add("tree-round", -15, 82);
  dress.add("tree-tall", -37, 80);
  for (const [x, z] of [[-24.5, 58], [-25, 66], [-31, 67], [-19.5, 63.5]] as const) dress.add("lantern-post", x, z, x < -24 ? 0 : 2);
  dress.add("signpost", -19.8, 57.5, 2);
  interactables.push({ id: "library-sign", kind: "sign", x: -19.8, y: GROUND, z: 57.5, radius: 1.8, prompt: "Read the sign", title: "Library Isle", text: "Quiet reading inside. Desks by the windows and one under the sky. The wind by the western edge will carry you home." });
  const clear = (x: number, z: number) => outline(x, z) > 1.2 && (x < -37 || x > -18.5 || z > 82.5);
  scatter(68, { x0: -43, z0: 56, x1: -9, z1: 86 }, 34, 1.6, clear).forEach((p, n) =>
    dress.add((["grass-tuft", "grass-tuft", "flowers", "bush-flower", "bush"] as const)[n % 5], p.x, p.z, (n % 4) as Rot));

  const bower = gazebo();
  const echoes = [
    echoAt("echo-6", -36, (surfaceAt(grid, -36, 59) ?? GROUND), 59.5, 0),
    echoAt("echo-7", bower.anchors.inside.x - 36, GROUND + 0.25, 65, 2),
  ];
  const stairs = longStairs("library-stairs", -24, 29, 0, GROUND, 25);
  // On the lower landing, against the western parapet.
  const landing = surfaceAt(stairs, -23, 45);
  echoes.push(echoAt("echo-10", -23, landing ?? GROUND, 45, 1));

  return {
    id: "library",
    grids: [grid, placeModel("library-hall", hall, HALL.x, GROUND, HALL.z, 2), placeModel("library-gazebo", bower, -36, GROUND, 65, 1), stairs],
    props: [...dress.props, ...echoes.map((e) => e.prop)],
    water: [],
    columns: [{ id: "library-wind", x: -34, z: 56, radius: 2, bottom: GROUND, top: 10, to: "dawnreach" }],
    interactables: [...interactables, ...echoes.map((e) => e.interactable)],
    arrival: { x: -22, y: GROUND, z: 56.5, yaw: Math.PI },
  };
}
