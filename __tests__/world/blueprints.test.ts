import { describe, expect, it } from "vitest";
import { B } from "@/lib/world/blocks";
import { HOME } from "@/lib/world/contracts";
import { costOfCells, STARTER } from "@/lib/world/economy";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { libraryHall } from "@/lib/world/gen/library-hall";
import * as Buildings from "@/lib/world/gen/buildings";
import { pieceCells, PIECES } from "@/lib/world/gen/pieces";
import { PROP_DEFS } from "@/lib/world/props";
import { createGrid } from "@/lib/world/voxel/grid";
import { rotateCells } from "@/lib/world/voxel/stamp";
import { isClear, moveBody } from "@/lib/world/voxel/physics";

const PIECE_IDS = Object.keys(PIECES) as (keyof typeof PIECES)[];

describe("blueprints", () => {
  it("lists seven starters", () => {
    expect(BLUEPRINTS).toHaveLength(7);
    expect(getBlueprint("nothing")).toBeNull();
  });

  it.each(BLUEPRINTS.map((b) => b.id))("%s has complete, contiguous assembly steps", (id) => {
    const print = getBlueprint(id)!;
    expect(print.steps.length).toBeGreaterThanOrEqual(4);
    expect(print.steps.length).toBeLessThanOrEqual(8);
    const counts = print.steps.map(() => 0);
    for (let i = 0; i < print.data.length; i++) {
      if (!print.data[i]) continue;
      expect(print.step[i]).toBeLessThan(print.steps.length);
      counts[print.step[i]]++;
    }
    for (const count of counts) expect(count).toBeGreaterThan(0);
    for (const prop of print.props) {
      expect(prop.x).toBeGreaterThanOrEqual(0);
      expect(prop.x).toBeLessThanOrEqual(print.nx * HOME.cell);
      expect(prop.z).toBeLessThanOrEqual(print.nz * HOME.cell);
    }
  });

  it("fits the starter cottage in about sixty percent of the starter allowance", () => {
    const cottage = getBlueprint("cozy-cottage")!;
    const cost = costOfCells(cottage.data, cottage.props.map((p) => p.kind));
    for (const id of ["earth", "timber", "stone", "lumen"] as const) expect(cost[id]).toBeLessThanOrEqual(STARTER[id] * 0.62);
  });

  it("lets a person walk in at the cottage door", () => {
    const c = getBlueprint("cozy-cottage")!;
    const grid = createGrid("c", HOME.cell, { x: 0, y: 0, z: 0 }, c.nx, c.ny, c.nz, c.data);
    const solids = { grids: [grid], boxes: [] };
    // The door sits in the middle of the front wall; the floor is half a metre up.
    const x = (c.nx * HOME.cell) / 2;
    let open = 0;
    for (let z = c.nz * HOME.cell - 3.5; z > 3; z -= 0.25) if (isClear(solids, x, 0.5, z, 0.3, 1.9)) open++;
    expect(isClear(solids, x, 0.5, c.nz * HOME.cell - 5, 0.3, 1.9)).toBe(true);
    expect(open).toBeGreaterThan(10);
  });
});

const BUILDINGS = {
  cottage: Buildings.cottage,
  shrine: Buildings.shrine,
  libraryHall,
  merchantHouse: Buildings.merchantHouse,
  lookoutTower: Buildings.lookoutTower,
  gazebo: Buildings.gazebo,
  footbridge: Buildings.footbridge,
  gardenShed: Buildings.gardenShed,
  noticeBoard: Buildings.noticeBoard,
};

/** How many face-connected clumps a box of cells falls into, counting everything on the ground as one. */
function clumps(nx: number, ny: number, nz: number, data: Uint8Array): number {
  const seen = new Uint8Array(data.length);
  const queue: number[] = [];
  const reach = (x: number, y: number, z: number) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return;
    const i = x + nx * (z + nz * y);
    if (data[i] && !seen[i]) {
      seen[i] = 1;
      queue.push(i);
    }
  };
  const flood = () => {
    while (queue.length) {
      const i = queue.pop()!;
      const x = i % nx;
      const z = Math.floor(i / nx) % nz;
      const y = Math.floor(i / (nx * nz));
      reach(x - 1, y, z);
      reach(x + 1, y, z);
      reach(x, y - 1, z);
      reach(x, y + 1, z);
      reach(x, y, z - 1);
      reach(x, y, z + 1);
    }
  };
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) reach(x, 0, z);
  flood();
  let found = 1;
  for (let i = 0; i < data.length; i++) {
    if (!data[i] || seen[i]) continue;
    found++;
    seen[i] = 1;
    queue.push(i);
    flood();
  }
  return found;
}

describe("connected construction", () => {
  const all = [
    ...Object.entries(BUILDINGS).map(([name, make]) => [name, make()] as const),
    ...BLUEPRINTS.map((b) => [b.id, getBlueprint(b.id)!] as const),
  ];

  it.each(all)("%s is one piece however it is turned", (_name, made) => {
    for (const rot of [0, 1, 2, 3] as const) {
      const turned = rotateCells(made.nx, made.ny, made.nz, made.data, rot);
      expect(clumps(turned.nx, made.ny, turned.nz, turned.data)).toBe(1);
    }
  });

  it.each(BLUEPRINTS.map((b) => b.id))("%s stands each of its props on something it built", (id) => {
    const print = getBlueprint(id)!;
    for (const prop of print.props) {
      const x = Math.floor(prop.x / HOME.cell);
      const y = Math.round(prop.y / HOME.cell);
      const z = Math.floor(prop.z / HOME.cell);
      expect(print.data[x + print.nx * (z + print.nz * (y - 1))], `${prop.kind} at ${x},${y},${z}`).toBeTruthy();
    }
  });
});

describe("interiors", () => {
  const rooms = [
    ["cottage", "cozy-cottage"],
    ["shrine", "forest-shrine"],
    ["libraryHall", null],
    ["merchantHouse", null],
    ["gardenShed", null],
  ] as const;

  it.each(rooms)("%s can be walked into through a wide, tall door", (name, design) => {
    const model = BUILDINGS[name]();
    const grid = Buildings.placeModel(name, model, 0, 0, 0, 0);
    const door = model.anchors.door;
    // At least 1.25 m across and 2.25 m high where the wall stands.
    expect(isClear({ grids: [grid], boxes: [] }, door.x, door.y, door.z + 0.125, 0.625, 2.25)).toBe(true);

    const print = design ? getBlueprint(design)! : null;
    const boxes = (print?.props ?? []).flatMap((prop) => {
      const solid = PROP_DEFS[prop.kind].solid;
      if (!solid) return [];
      // A blueprint's props are measured from its trimmed corner, which is where its first filled cell is.
      const lows = [model.nx, model.nz];
      for (let y = 0; y < model.ny; y++)
        for (let z = 0; z < model.nz; z++)
          for (let x = 0; x < model.nx; x++)
            if (model.data[x + model.nx * (z + model.nz * y)]) {
              lows[0] = Math.min(lows[0], x);
              lows[1] = Math.min(lows[1], z);
            }
      const px = grid.origin.x + lows[0] * HOME.cell + prop.x;
      const pz = grid.origin.z + lows[1] * HOME.cell + prop.z;
      const [hx, hz] = prop.rot % 2 ? [solid.hz, solid.hx] : [solid.hx, solid.hz];
      return [{ x0: px - hx, x1: px + hx, y0: prop.y, y1: prop.y + solid.h, z0: pz - hz, z1: pz + hz }];
    });
    boxes.push({ x0: -30, x1: 30, y0: -1, y1: 0, z0: -30, z1: 30 });
    // Start on the open ground beyond the front steps and walk north through the door, never stepping more than half a metre.
    const body = { x: door.x, y: 0, z: (model.nz * HOME.cell) / 2 + 0.5, vx: 0, vy: 0, vz: 0, half: 0.3, height: 2.25, grounded: true };
    const target = door.z - 1.25;
    for (let frame = 0; frame < 600 && body.z > target; frame++) {
      body.vz = -3;
      body.vy -= 20 / 60;
      moveBody({ grids: [grid], boxes }, body, 1 / 60, 0.5);
    }
    expect(body.z).toBeLessThanOrEqual(target);
    expect(body.y).toBeCloseTo(door.y, 2);
  });
});

describe("pieces", () => {
  it.each(PIECE_IDS)("%s builds at every size limit and turn", (piece) => {
    const def = PIECES[piece];
    expect(def.blocks).toContain(def.defaultBlock);
    for (const size of [def.min, def.size, def.max])
      for (const rot of [0, 1, 2, 3] as const) {
        const made = pieceCells(piece, def.defaultBlock, size, rot);
        expect(made.data).toHaveLength(made.nx * made.ny * made.nz);
        expect(made.data.some((cell) => cell !== 0)).toBe(true);
      }
  });

  it("leaves a doorway wide and tall enough", () => {
    const made = pieceCells("door", B.plaster, PIECES.door.min, 0);
    const solids = { grids: [createGrid("d", 0.25, { x: 0, y: 0, z: 0 }, made.nx, made.ny, made.nz, made.data)], boxes: [] };
    const x = (made.nx * 0.25) / 2;
    expect(isClear(solids, x, 0, 0.25, 0.625, 2.5)).toBe(true);
  });

  it("climbs stairs a quarter metre at a time", () => {
    const made = pieceCells("stairs", B.stone, PIECES.stairs.size, 0);
    const heights = Array.from({ length: made.nz }, (_, z) => {
      let y = made.ny;
      while (y > 0 && !made.data[made.nx * (z + made.nz * (y - 1))]) y--;
      return y;
    });
    for (let z = 1; z < heights.length; z++) expect(Math.abs(heights[z] - heights[z - 1])).toBeLessThanOrEqual(1);
  });
});
