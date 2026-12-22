/**
 * The seven starter designs, split into the steps guided assembly walks through.
 * A blueprint's box is trimmed to what it contains, and its props are placed in metres from the box's minimum corner.
 */
import { B } from "../blocks";
import { HOME, type Blueprint, type PropKind, type Rot } from "../contracts";
import { cottage, footbridge, gazebo, lookoutTower, shrine, Site, type Model } from "./buildings";

const ORDER = ["Footing", "Floor", "Frame", "Walls", "Windows", "Roof", "Finishing"];

/** A prop in a design, given in the model's own cells: where its foot stands. */
type Furnishing = readonly [kind: PropKind, x: number, y: number, z: number, rot?: Rot];

/** A round court with a well, a low wall and flower beds in the corners. */
function wellGarden(): Model {
  const s = new Site(28, 8, 28);
  const from = (x: number, z: number) => Math.hypot(x + 0.5 - 14, z + 0.5 - 14);
  const cross = (x: number, z: number) => Math.abs(x + 0.5 - 14) < 3 || Math.abs(z + 0.5 - 14) < 3;
  for (let z = 1; z < 27; z++)
    for (let x = 1; x < 27; x++) {
      const d = from(x, z);
      if (d < 8) {
        s.phase("Footing");
        s.set(x, 0, z, d > 6.5 ? B.cobble : B.sandstone);
      } else if (cross(x, z)) {
        s.phase("Floor");
        s.set(x, 0, z, (x + z) % 7 < 2 ? B.cobble : B.stone);
      } else if (x < 3 || x > 24 || z < 3 || z > 24) {
        s.phase("Walls");
        s.box(x, 0, z, x, 1, z, B.cobble);
        s.set(x, 2, z, B.stone);
      } else if (d > 9.5) {
        s.phase("Finishing");
        s.set(x, 0, z, B.soilDark);
        const roll = (x * 7 + z * 13) % 11;
        if (roll < 5) s.set(x, 1, z, roll % 2 ? B.leaf : B.leafDark);
        if (roll === 0) s.set(x, 2, z, B.flowerWhite);
        if (roll === 2) s.set(x, 2, z, B.sakura);
      }
    }
  return s.model();
}

/** A small deck with its own striped stall, a counter of wares and somewhere to stack crates. */
function stallCorner(): Model {
  const s = new Site(28, 18, 22);
  s.phase("Footing");
  s.box(1, 0, 1, 26, 0, 20, B.cobble);
  s.phase("Floor");
  s.box(2, 0, 2, 25, 0, 19, B.plank);
  s.phase("Frame");
  for (const x of [4, 18]) {
    s.box(x, 1, 6, x, 12, 6, B.timber);
    s.box(x, 1, 13, x, 10, 13, B.timber);
  }
  s.phase("Walls");
  s.box(5, 1, 12, 17, 3, 12, B.timber);
  s.box(4, 4, 11, 18, 4, 13, B.plank);
  s.phase("Roof");
  for (let n = 0; n <= 10; n++) {
    const y = 13 - Math.floor(n / 4);
    for (let x = 3; x <= 19; x++) {
      const cloth = Math.floor((x - 3) / 3) % 2 ? B.clothLilac : B.clothMint;
      s.set(x, y, 5 + n, cloth);
      // Doubled where the next row steps down, so the cloth hangs together.
      if (n % 4 === 3) s.set(x, y - 1, 5 + n, cloth);
      if (n === 10 && x % 3 !== 0) s.set(x, y - 1, 5 + n, cloth);
    }
  }
  s.phase("Finishing");
  s.box(6, 5, 12, 8, 5, 12, B.flowerRed);
  s.box(10, 5, 12, 11, 6, 12, B.sandstone);
  s.box(14, 5, 12, 16, 5, 12, B.flowerYellow);
  return s.model();
}

interface Design {
  id: string;
  name: string;
  summary: string;
  model: () => Model;
  props?: readonly Furnishing[];
}

const DESIGNS: readonly Design[] = [
  {
    id: "cozy-cottage",
    name: "Cozy cottage",
    summary: "A one room home with a porch, a dormer and a stone chimney.",
    model: cottage,
    props: [["bed", 11, 2, 11], ["rug", 20, 2, 19], ["desk", 28, 2, 10], ["chair", 28, 2, 13, 2], ["bookshelf", 19, 2, 7], ["bench", 11, 2, 36], ["pots", 30, 2, 37]],
  },
  {
    id: "forest-shrine",
    name: "Forest shrine",
    summary: "Vermilion posts, a raised veranda and wide curled eaves.",
    model: shrine,
    props: [["pots", 11, 5, 10], ["pots", 32, 5, 10, 2]],
  },
  {
    id: "stone-well-garden",
    name: "Stone well garden",
    summary: "A paved court round a well, with flower beds and a place to sit.",
    model: wellGarden,
    props: [["well", 14, 1, 14], ["bench", 14, 1, 7], ["planter", 6, 1, 14, 1], ["planter", 22, 1, 14, 3]],
  },
  { id: "arched-bridge", name: "Arched bridge", summary: "Ten metres of timber arch with vermilion rails.", model: footbridge },
  { id: "lookout-tower", name: "Lookout tower", summary: "Climb the stair round the stone base to a roofed platform.", model: lookoutTower, props: [["bench", 13, 17, 6]] },
  {
    id: "market-stall-corner",
    name: "Market stall corner",
    summary: "A striped stall on a little deck, with crates and barrels.",
    model: stallCorner,
    props: [["crate", 23, 1, 6], ["crate", 23, 1, 10, 1], ["barrel", 23, 1, 15], ["lantern-post", 2, 1, 18]],
  },
  { id: "garden-gazebo", name: "Garden gazebo", summary: "An open seat under a small tiled roof.", model: gazebo, props: [["bench", 14, 1, 11]] },
];

export const BLUEPRINTS: readonly { id: string; name: string; summary: string }[] = DESIGNS.map(({ id, name, summary }) => ({ id, name, summary }));

function build(design: Design): Blueprint {
  const model = design.model();
  const { nx, ny, nz, data, step } = model;
  let x0 = nx, y0 = ny, z0 = nz, x1 = 0, y1 = 0, z1 = 0;
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        if (!data[x + nx * (z + nz * y)]) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
  const size = { x: x1 - x0 + 1, y: y1 - y0 + 1, z: z1 - z0 + 1 };
  // Only the steps this design really has, in the order a builder would take them.
  const used = new Set<string>();
  for (let i = 0; i < data.length; i++) if (data[i]) used.add(model.steps[step[i]]);
  const steps = ORDER.filter((name) => used.has(name));
  const cells = new Uint8Array(size.x * size.y * size.z);
  const stages = new Uint8Array(cells.length);
  for (let y = 0; y < size.y; y++)
    for (let z = 0; z < size.z; z++)
      for (let x = 0; x < size.x; x++) {
        const from = x + x0 + nx * (z + z0 + nz * (y + y0));
        if (!data[from]) continue;
        const to = x + size.x * (z + size.z * y);
        cells[to] = data[from];
        stages[to] = steps.indexOf(model.steps[step[from]]);
      }
  const props = (design.props ?? []).map(([kind, x, y, z, rot = 0], n) => ({
    id: `${design.id}-${n}`,
    kind,
    x: (x - x0) * HOME.cell,
    y: (y - y0) * HOME.cell,
    z: (z - z0) * HOME.cell,
    rot,
  }));
  return { id: design.id, name: design.name, summary: design.summary, nx: size.x, ny: size.y, nz: size.z, data: cells, step: stages, steps, props };
}

const cache = new Map<string, Blueprint>();

export function getBlueprint(id: string): Blueprint | null {
  const design = DESIGNS.find((entry) => entry.id === id);
  if (!design) return null;
  let made = cache.get(id);
  if (!made) cache.set(id, (made = build(design)));
  return made;
}
