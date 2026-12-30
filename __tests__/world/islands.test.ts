import { standSpot } from "@/lib/world/engine/explore";
import { describe, expect, it } from "vitest";
import { HOME, type IslandBuild } from "@/lib/world/contracts";
import { ECHOES } from "@/lib/world/gen/echoes";
import { buildDawnreach } from "@/lib/world/gen/dawnreach";
import { buildHome } from "@/lib/world/gen/home";
import { buildLibrary } from "@/lib/world/gen/library";
import { buildMarket } from "@/lib/world/gen/market";
import { FAR_ISLET, FAR_LAMP, FAR_WIND, LOCKER, STORY_BOOK, STORY_LAMP, STORY_SYLVIE } from "@/lib/world/gen/story-spots";
import { createController } from "@/lib/world/play/controller";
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

  describe("the library's seats", () => {
    const solids = solidsOf(islands.library);
    const seats = islands.library.interactables.flatMap((item) => (item.seat ? [{ id: item.id, item, seat: item.seat }] : []));
    const door = { x: -34, y: -13.25, z: 74 };
    const STEP = 0.25;

    /** Every spot a body of this half width can walk to from the door, quarter metre by quarter metre. */
    function walk(half: number): Map<string, { x: number; y: number; z: number }> {
      const spots = new Map<string, { x: number; y: number; z: number }>();
      const key = (x: number, y: number, z: number) => `${Math.round(x / STEP)},${Math.round(y / STEP)},${Math.round(z / STEP)}`;
      spots.set(key(door.x, door.y, door.z), door);
      const queue = [door];
      while (queue.length) {
        const from = queue.pop()!;
        for (const [dx, dz] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
          const x = from.x + dx, z = from.z + dz;
          if (Math.abs(x + 34) > 24 || Math.abs(z - 85) > 28) continue;
          // A body rests on the highest thing under any part of it, which is how it climbs a step.
          const under = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]
            .map(([cx, cz]) => groundBelow(solids, x + cx * (half - 0.01), from.y + 0.35, z + cz * (half - 0.01), 0.7))
            .filter((y) => y !== null);
          const ground = under.length ? Math.max(...under) : null;
          if (ground === null || Math.abs(ground - from.y) > 0.3 || spots.has(key(x, ground, z))) continue;
          if (!isClear(solids, x, ground + 0.01, z, half, 1.9)) continue;
          spots.set(key(x, ground, z), { x, y: ground, z });
          queue.push({ x, y: ground, z });
        }
      }
      return spots;
    }
    const reached = [...walk(0.3).values()];
    const beside = (seat: { x: number; y: number; z: number }, within: number) =>
      reached
        .filter((p) => Math.abs(p.y - seat.y) < 0.3 && Math.hypot(p.x - seat.x, p.z - seat.z) <= within)
        .sort((a, b) => Math.hypot(a.x - seat.x, a.z - seat.z) - Math.hypot(b.x - seat.x, b.z - seat.z));

    it("has between ninety and a hundred and forty of them, each with its own name and kind", () => {
      expect(seats.length).toBeGreaterThanOrEqual(90);
      expect(seats.length).toBeLessThanOrEqual(140);
      expect(new Set(seats.map((s) => s.id)).size).toBe(seats.length);
      for (const s of seats) expect(s.item.title, s.id).toBeTruthy();
      expect(seats.some((s) => s.id.includes("garden"))).toBe(true);
    });

    it("can each be reached on foot from the door", () => {
      expect(seats.filter((s) => beside(s.seat, s.item.radius).length === 0).map((s) => s.id)).toEqual([]);
    });

    it("sit no closer than 0.7 metres to one another", () => {
      const close = seats.flatMap((a, i) => seats.slice(i + 1).filter((b) => Math.abs(a.seat.y - b.seat.y) < 1 && Math.hypot(a.seat.x - b.seat.x, a.seat.z - b.seat.z) < 0.7).map((b) => `${a.id} ${b.id}`));
      expect(close).toEqual([]);
    });

    it("leave the sitter's body out of every solid", () => {
      const stuck = seats.filter((s) => !isClear(solids, s.seat.x, s.seat.y + 0.56, s.seat.z, 0.14, 0.8));
      expect(stuck.map((s) => s.id)).toEqual([]);
    });

    it("stand everyone up on free floor", () => {
      const bad = seats.filter((s) => {
        const from = beside(s.seat, s.item.radius)[0] ?? s.seat;
        const spot = standSpot(solids, s.seat, from);
        return !isClear(solids, spot.x, spot.y + 0.02, spot.z, 0.3, 1.9) || Math.abs(spot.y - s.seat.y) > 0.3 || Math.hypot(spot.x - s.seat.x, spot.z - s.seat.z) > 1.6;
      });
      expect(bad.map((s) => s.id)).toEqual([]);
    });

    it("keeps wide walks to the hearth, both stairs and every part of the house", () => {
      const wide = [...walk(0.74).values()];
      // Two metres to the hearth and to the foot of each stair, and a metre and a half on to the gallery.
      const grand = [...walk(0.99).values()];
      const near = (list: typeof wide, x: number, y: number, z: number) => list.some((p) => Math.hypot(p.x - x, p.z - z) < 1 && Math.abs(p.y - y) < 0.3);
      expect(near(grand, -34, -13.25, 98), "hearth").toBe(true);
      for (const side of [-1, 1]) expect(near(grand, -34 - side * 1.75, -13.25, 77.25), `stair ${side}`).toBe(true);
      for (const x of [-48.25, -21.5]) expect(near(wide, x, -13.25 + 4.5, 86), `gallery ${x}`).toBe(true);
    });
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

describe("the places the story needs", () => {
  const hub = buildDawnreach();
  const solids = solidsOf(hub);
  const spot = (id: string) => [hub, islands.home, islands.market].flatMap((i) => i.interactables).find((item) => item.id === id);

  /** Holds a heading from a standing start, jumping and then opening the glider, and says where the traveller ends up. */
  function fly(from: { x: number; y: number; z: number }, to: { x: number; z: number }) {
    const cameraYaw = Math.atan2(from.x - to.x, from.z - to.z);
    const controller = createController(solids, { ...from, yaw: cameraYaw });
    const env = { water: [], columns: hub.columns, arrival: hub.arrival, reducedMotion: false };
    const idle = { moveX: 0, moveY: 0, run: false, jumpPressed: false, jumpHeld: false, cameraYaw };
    for (let frame = 0; frame < 30; frame++) controller.update(1 / 60, idle, env);
    for (let frame = 0; frame < 1200; frame++) {
      // Run off, jump, and open the glider at the top of the jump. Steering stops over the target.
      const over = Math.hypot(controller.position.x - to.x, controller.position.z - to.z) < 2;
      controller.update(1 / 60, { ...idle, moveY: over ? 0 : 1, run: true, jumpPressed: frame === 0 || frame === 30, jumpHeld: frame < 45 }, env);
      if (controller.fell || (frame > 60 && controller.grounded)) break;
    }
    return { ...controller.position, grounded: controller.grounded, fell: controller.fell };
  }
  const onIslet = (p: { x: number; y: number; z: number; grounded: boolean }) =>
    p.grounded && Math.hypot(p.x - FAR_ISLET.x, p.z - FAR_ISLET.z) < FAR_ISLET.radius + 1 && Math.abs(p.y - FAR_ISLET.y) < 0.6;

  it("leaves the story's spots under the golden tree open, with room for Sylvie", () => {
    for (const [kind, p] of [["story-lamp", STORY_LAMP], ["story-book", STORY_BOOK]] as const) {
      expect(surfaceAt(hub.grids[0], p.x, p.z), kind).toBe(p.y);
      expect(hub.props.find((prop) => prop.kind === kind), kind).toMatchObject(p);
      // Nothing else crowds it.
      for (const prop of hub.props) if (!["golden-tree", "story-lamp", "story-book"].includes(prop.kind)) expect(Math.hypot(prop.x - p.x, prop.z - p.z), `${kind} ${prop.id}`).toBeGreaterThan(1);
    }
    expect(surfaceAt(hub.grids[0], STORY_SYLVIE.x, STORY_SYLVIE.z)).toBe(STORY_SYLVIE.y);
    expect(isClear(solids, STORY_SYLVIE.x, STORY_SYLVIE.y + 0.01, STORY_SYLVIE.z, 0.5, 1.9)).toBe(true);
    expect(Math.hypot(STORY_SYLVIE.x - STORY_BOOK.x, STORY_SYLVIE.z - STORY_BOOK.z)).toBeLessThan(2);
    expect(spot("story-book")).toMatchObject({ kind: "book", y: STORY_BOOK.y });
  });

  it("puts the locker by the arrival stone, on ground nobody may build over", () => {
    const { anchor } = HOME;
    expect(LOCKER.x >= anchor.x0 && LOCKER.x <= anchor.x1 && LOCKER.z >= anchor.z0 && LOCKER.z <= anchor.z1).toBe(true);
    expect(islands.home.props.find((prop) => prop.kind === "locker-chest")).toMatchObject(LOCKER);
    // Room to stand in front of the chest.
    expect(isClear(solidsOf(islands.home), LOCKER.x, LOCKER.y + 0.01, LOCKER.z + 0.75, 0.3, 1.9)).toBe(true);
    expect(spot("locker")?.kind).toBe("locker");
    expect(spot("merchant")?.kind).toBe("merchant");
    expect(spot("far-lamp")).toMatchObject({ kind: "lamp", x: FAR_LAMP.x, y: FAR_LAMP.y, z: FAR_LAMP.z });
  });

  it.each([["the sanctuary's south east corner", { x: 8, y: 6, z: -19 }], ["the sanctuary by the torii", { x: 4, y: 6, z: -18 }]] as const)("can be glided to from %s", (_, from) => {
    expect(surfaceAt(hub.grids[0], from.x, from.z)).toBe(from.y);
    const landed = fly(from, FAR_ISLET);
    expect(onIslet(landed), JSON.stringify(landed)).toBe(true);
  });

  it("cannot be reached from anywhere at ground level", () => {
    for (const [x, z] of [[41.5, -1], [36.5, -3], [36.5, 2], [30, -6], [30, -18], [26, -5], [0, 0]] as const) {
      const y = surfaceAt(hub.grids[0], x, z);
      if (y === null || y > 1) continue;
      const end = fly({ x, y, z }, FAR_ISLET);
      expect(onIslet(end), `${x}, ${z}: ${JSON.stringify(end)}`).toBe(false);
    }
  });

  it("carries a traveller home again on rising air", () => {
    const cameraYaw = -Math.PI / 2;
    const controller = createController(solids, { x: FAR_WIND.x - 2.5, y: FAR_ISLET.y, z: FAR_WIND.z, yaw: cameraYaw });
    const env = { water: [], columns: hub.columns, arrival: hub.arrival, reducedMotion: false };
    const idle = { moveX: 0, moveY: 0, run: false, jumpPressed: false, jumpHeld: false, cameraYaw };
    for (let frame = 0; frame < 45; frame++) controller.update(1 / 60, { ...idle, moveY: 1 }, env);
    for (let frame = 0; frame < 600; frame++) controller.update(1 / 60, idle, env);
    expect(controller.position.y).toBeGreaterThan(FAR_WIND.top - 1);
    // Out of the column and straight back to the middle of the hub.
    const back = Math.atan2(controller.position.x, controller.position.z);
    for (let frame = 0; frame < 1500 && !(controller.grounded && frame > 60); frame++) controller.update(1 / 60, { ...idle, moveY: 1, cameraYaw: back }, env);
    expect(controller.grounded).toBe(true);
    expect(controller.position.x).toBeLessThan(42);
    expect(controller.position.y).toBeGreaterThan(-1);
  });
});
