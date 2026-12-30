/** Market Isle: the merchant's house, three striped stalls, a notice board and a rising wind home. */
import { B } from "../blocks";
import type { IslandBuild, Interactable, Rot } from "../contracts";
import { createGrid } from "../voxel/grid";
import { anchorAt, gardenShed, longStairs, merchantHouse, noticeBoard, placeModel } from "./buildings";
import { echoAt } from "./echoes";
import { blob, dressing, paintDisc, paintPath, rectShape, scatter, sculptIsland, surfaceAt, union } from "./terrain";

const GROUND = -12;
const HOUSE = { x: 31, z: 73 };

export function buildMarket(): IslandBuild {
  const grid = createGrid("market", 0.5, { x: 10, y: -34, z: 46 }, 72, 52, 74);
  const outline = union(blob(28, 66, 15.5, 15.5, 1.5, 71), rectShape(18.5, 49, 25.5, 58), blob(36, 52, 4.5, 4.5, 0.4, 72));
  sculptIsland(grid, { inside: outline, height: () => GROUND, depth: 15, seed: 70, layers: { datum: GROUND, soil: 2.5 } });
  paintPath(grid, [{ x: 22, z: 50 }, { x: 22, z: 56 }, { x: 27, z: 62 }, { x: 30, z: 67 }], 3, B.path, 73);
  paintPath(grid, [{ x: 25, z: 58 }, { x: 31, z: 55 }, { x: 35.5, z: 52 }], 2, B.path, 74);
  paintDisc(grid, 27, 64, 6.5, B.path, 75);
  paintDisc(grid, 27, 64, 3, B.sandstone, 76);

  const house = merchantHouse();
  const at = (name: string) => anchorAt(house, name, HOUSE.x, GROUND, HOUSE.z, 2);
  const dress = dressing("market", grid);
  const inside = (kind: "bookshelf" | "barrel" | "crate" | "rug" | "pots", name: string, rot: Rot, dx = 0, dz = 0) => {
    const p = at(name);
    dress.add(kind, p.x + dx, p.z + dz, rot, p.y);
  };
  inside("bookshelf", "shelf", 2);
  inside("crate", "stores", 0);
  inside("crate", "stores", 1, 0, -1.1);
  inside("barrel", "sacks", 0);
  inside("barrel", "sacks", 0, 0, -1);
  inside("rug", "inside", 0);
  inside("pots", "counter", 0, -0.5, 0.25);

  dress.add("stall", 18, 61.5, 1);
  dress.add("stall", 18.5, 69.5, 1);
  dress.add("stall", 37, 62, 3);
  for (const [x, z, kind] of [[18, 65, "crate"], [18.8, 65.8, "barrel"], [18, 74.5, "crate"], [37.5, 66, "barrel"], [37, 58.5, "crate"], [36.2, 59, "crate"], [24, 71, "barrel"], [24.8, 72, "crate"]] as const) dress.add(kind, x, z);
  dress.add("well", 33, 58);
  dress.add("cherry-large", 15.5, 72.5, 1);
  dress.add("cherry-small", 40, 71, 0);
  dress.add("tree-round", 15.5, 55.5);
  dress.add("tree-tall", 40.5, 66);
  for (const [x, z] of [[19.5, 56], [24.5, 60], [33, 66], [26, 69]] as const) dress.add("lantern-post", x, z, x < 27 ? 0 : 2);

  const interactables: Interactable[] = [];
  for (const [n, [x, z, rot]] of ([[31, 61, 3], [34.5, 54.5, 0]] as const).entries()) {
    dress.add("bench", x, z, rot);
    interactables.push({ id: `market-bench-${n}`, kind: "bench", x, y: GROUND, z, radius: 1.5, prompt: "Sit for a while" });
  }
  // At the counter under the shop window.
  interactables.push({ id: "merchant", kind: "merchant", ...at("counter"), radius: 1.8, prompt: "Talk to the merchant" });
  interactables.push({ id: "market-board", kind: "market-board", x: 27.5, y: GROUND, z: 55.6, radius: 2, prompt: "Read the notices", title: "Notice board", text: "A lost mitten. A call for apple crates. A drawing of a very round cat. In one corner someone has written: leave things a little better than you found them." });
  dress.add("signpost", 19.8, 53, 2);
  interactables.push({ id: "market-sign", kind: "sign", x: 19.8, y: GROUND, z: 53, radius: 1.8, prompt: "Read the sign", title: "Market Isle", text: "Come in, look around, take your time. The wind past the well will lift you back to Dawnreach." });
  const rim = (x: number, z: number) => outline(x, z) > 0.8 && outline(x, z) < 3.5 && Math.abs(x - 22) > 3.5;
  scatter(77, { x0: 12, z0: 50, x1: 44, z1: 82 }, 30, 1.8, rim).forEach((p, n) =>
    dress.add((["grass-tuft", "grass-tuft", "flowers", "bush"] as const)[n % 4], p.x, p.z, (n % 4) as Rot));

  const echoes = [
    echoAt("echo-8", 16, surfaceAt(grid, 16, 67) ?? GROUND, 67, 1),
    echoAt("echo-9", 40, surfaceAt(grid, 40, 61) ?? GROUND, 61, 3),
  ];
  return {
    id: "market",
    grids: [
      grid,
      placeModel("market-house", house, HOUSE.x, GROUND, HOUSE.z, 2),
      placeModel("market-board", noticeBoard(), 27.5, GROUND, 55, 2),
      // The stores shed behind the stalls, its door to the square.
      placeModel("market-shed", gardenShed(), 22.25, GROUND, 74.5, 1),
      longStairs("market-stairs", 20, 28, 0, GROUND, 22),
    ],
    props: [...dress.props, ...echoes.map((e) => e.prop)],
    water: [],
    columns: [{ id: "market-wind", x: 36, z: 52, radius: 2, bottom: GROUND, top: 10, to: "dawnreach" }],
    interactables: [...interactables, ...echoes.map((e) => e.interactable)],
    arrival: { x: 22, y: GROUND, z: 52.5, yaw: Math.PI },
  };
}
