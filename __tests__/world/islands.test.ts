import { describe, expect, it } from "vitest";
import { HOME, type IslandBuild } from "@/lib/world/contracts";
import { ECHOES } from "@/lib/world/gen/echoes";
import { buildDawnreach } from "@/lib/world/gen/dawnreach";
import { buildHome } from "@/lib/world/gen/home";
import { buildLibrary } from "@/lib/world/gen/library";
import { buildMarket } from "@/lib/world/gen/market";
import { surfaceAt } from "@/lib/world/gen/terrain";
import { PROP_DEFS } from "@/lib/world/props";
import { groundBelow, isClear, moveBody, type Solids } from "@/lib/world/voxel/physics";

const BUILDERS = { home: buildHome, library: buildLibrary, market: buildMarket };
const islands: Record<string, IslandBuild> = { home: buildHome(), library: buildLibrary(), market: buildMarket() };

/** Everything solid on an island: its grids and the boxes of its solid props. */
function solidsOf(island: IslandBuild): Solids {
  const boxes = island.props.flatMap((prop) => {
    const solid = PROP_DEFS[prop.kind].solid;
    if (!solid) return [];
    const [hx, hz] = prop.rot % 2 ? [solid.hz, solid.hx] : [solid.hx, solid.hz];
    return [{ x0: prop.x - hx, x1: prop.x + hx, y0: prop.y, y1: prop.y + solid.h, z0: prop.z - hz, z1: prop.z + hz }];
  });
  return { grids: island.grids, boxes };
}

describe.each(Object.keys(islands))("%s", (name) => {
  const island = islands[name];

  it("is generated the same way every time", () => {
    const again = BUILDERS[name as keyof typeof BUILDERS]();
    expect(again.props).toEqual(island.props);
    again.grids.forEach((grid, i) => expect(Buffer.from(grid.data).equals(Buffer.from(island.grids[i].data))).toBe(true));
  });

  it("has a clear place to arrive", () => {
    const { x, y, z } = island.arrival;
    const solids = solidsOf(island);
    expect(isClear(solids, x, y, z, 0.3, 1.9)).toBe(true);
    expect(groundBelow(solids, x, y + 0.1, z, 1)).toBeCloseTo(y, 1);
  });

  it("keeps every interactable on the ground", () => {
    const solids = solidsOf(island);
    for (const spot of island.interactables) {
      // Probe around the spot too: a desk or a stone occupies the spot itself.
      const near = [0, 0.8, -0.8].some((dx) => [0, 0.8, -0.8].some((dz) => {
        const ground = groundBelow({ grids: solids.grids, boxes: [] }, spot.x + dx, spot.y + 0.6, spot.z + dz, 1.2);
        return ground !== null && Math.abs(ground - spot.y) <= 0.6 && isClear(solids, spot.x + dx, ground, spot.z + dz, 0.3, 1.9);
      }));
      expect(near, spot.id).toBe(true);
    }
  });

  it("gives every prop and interactable its own id", () => {
    const ids = [...island.props.map((p) => p.id), ...island.interactables.map((i) => i.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("layout", () => {
  it("fills exactly the editable volume with the home island", () => {
    const [grid] = islands.home.grids;
    expect(grid).toMatchObject({ id: "home", cell: HOME.cell, nx: HOME.nx, ny: HOME.ny, nz: HOME.nz, origin: HOME.origin });
  });

  it("puts each surface at its height", () => {
    expect(surfaceAt(islands.home.grids[0], -84, 0)).toBe(0);
    for (let z = -1.75; z <= 1.75; z += 0.5) expect(surfaceAt(islands.home.grids[0], -60.25, z)).toBe(0);
    expect(surfaceAt(islands.library.grids[0], -26, 60)).toBe(-14);
    expect(surfaceAt(islands.market.grids[0], 28, 60)).toBe(-12);
  });

  it.each([["library", "library-stairs", -22, 29, 54, -14], ["market", "market-stairs", 22, 28, 50, -12]] as const)("%s stairs climb in quarter metres", (name, id, x, z0, z1, bottom) => {
    const grid = islands[name].grids.find((g) => g.id === id)!;
    let last = 0;
    for (let z = z0 + 0.125; z < z1; z += 0.25) {
      const height = surfaceAt(grid, x, z)!;
      expect(last - height).toBeGreaterThanOrEqual(0);
      expect(last - height).toBeLessThanOrEqual(0.25);
      // Head room, measured from the highest tread a body this wide can rest on.
      expect(isClear(solidsOf(islands[name]), x, height + 0.5, z, 0.3, 1.9), `${id} at z ${z}`).toBe(true);
      last = height;
    }
    expect(last).toBe(bottom);
  });

  it.each([["library", -22, 54, -14, 29], ["market", 22, 50, -12, 28]] as const)("walks a person all the way up the %s stairs", (name, x, foot, bottom, head) => {
    const solids = solidsOf(islands[name]);
    const body = { x, y: bottom, z: foot + 0.6, vx: 0, vy: 0, vz: 0, half: 0.3, height: 1.9, grounded: true };
    for (let frame = 0; frame < 900 && body.z > head + 0.5; frame++) {
      body.vz = -4;
      body.vy -= 20 / 60;
      moveBody(solids, body, 1 / 60, 0.3);
    }
    expect(body.z).toBeLessThanOrEqual(head + 0.5);
    expect(body.y).toBeGreaterThan(-0.6);
  });

  it.each([["library", -22, 29], ["market", 22, 28]] as const)("joins the %s stairs to Dawnreach, walking both ways", (name, x, join) => {
    const hub = solidsOf(buildDawnreach());
    const far = solidsOf(islands[name]);
    const solids = { grids: [...hub.grids, ...far.grids], boxes: [...hub.boxes, ...far.boxes] };
    // No gap: across the whole walkway there is ground every few centimetres, never dropping more than a step.
    for (let dx = -1.4; dx <= 1.4; dx += 0.35) {
      let last = 0;
      for (let z = join - 1; z <= join + 1.5; z += 0.125) {
        const ground = groundBelow({ grids: solids.grids, boxes: [] }, x + dx, last + 0.5, z, 1.5);
        expect(ground, `gap at ${x + dx}, ${z}`).not.toBeNull();
        expect(Math.abs(ground! - last)).toBeLessThanOrEqual(0.5);
        last = ground!;
      }
    }
    const body = { x, y: 0, z: join - 2, vx: 0, vy: 0, vz: 0, half: 0.3, height: 1.9, grounded: true };
    const walk = (speed: number, until: number) => {
      for (let frame = 0; frame < 600 && (speed > 0 ? body.z < until : body.z > until); frame++) {
        body.vz = speed;
        body.vy -= 20 / 60;
        moveBody(solids, body, 1 / 60, 0.55);
      }
    };
    walk(3, join + 4);
    expect(body.z).toBeGreaterThanOrEqual(join + 4);
    expect(body.y).toBeLessThan(-0.5);
    expect(body.y).toBeGreaterThan(-4);
    walk(-3, join - 2);
    expect(body.z).toBeLessThanOrEqual(join - 2);
    expect(body.y).toBeCloseTo(0, 1);
  });

  it("leaves the library and merchant doors open", () => {
    // Both houses face north.
    const library = solidsOf(islands.library);
    for (let z = 72.5; z <= 78; z += 0.25) expect(isClear(library, -34, -13.25, z, 1.25, 1.9), `library z ${z}`).toBe(true);
    const house = islands.market.grids.find((g) => g.id === "market-house")!;
    const x = house.origin.x + (44 - 13) * 0.25;
    for (let z = 68.5; z <= 72; z += 0.25) expect(isClear(solidsOf(islands.market), x, -11.5, z, 0.3, 1.9), `market z ${z}`).toBe(true);
  });

  it.each([["west", -1], ["east", 1]] as const)("walks a tall person up the library's %s stair onto the gallery", (_, side) => {
    const hall = islands.library.grids.find((g) => g.id === "library-hall")!;
    // The hall is turned to face north, so its cells count westwards and southwards.
    const at = (x: number, z: number) => ({ x: hall.origin.x + (hall.nx - x) * 0.25, z: hall.origin.z + (hall.nz - z) * 0.25 });
    const foot = at(76 + side * 3, 105);
    const body = { x: foot.x, y: -13.25, z: foot.z, vx: 0, vy: 0, vz: 0, half: 0.3, height: 2.25, grounded: true };
    const top = at(76 + side * 48, 105).x;
    for (let frame = 0; frame < 900 && (body.x - top) * side > 0; frame++) {
      body.vx = -side * 3;
      body.vy -= 20 / 60;
      moveBody(solidsOf(islands.library), body, 1 / 60, 0.3);
    }
    expect((body.x - top) * side).toBeLessThanOrEqual(0);
    expect(body.y).toBeCloseTo(-8.75, 2);
  });

  it("places the echoes each island owns", () => {
    for (const [name, island] of Object.entries(islands)) {
      const found = island.interactables.filter((i) => i.kind === "echo").map((i) => i.id).sort();
      expect(found).toEqual(ECHOES.filter((e) => e.island === name).map((e) => e.id).sort());
    }
  });

  it("tells each echo in forty to seventy words", () => {
    expect(ECHOES).toHaveLength(10);
    for (const echo of ECHOES) {
      const words = echo.text.split(/\s+/).length;
      expect(words, echo.id).toBeGreaterThanOrEqual(40);
      expect(words, echo.id).toBeLessThanOrEqual(70);
    }
  });
});
