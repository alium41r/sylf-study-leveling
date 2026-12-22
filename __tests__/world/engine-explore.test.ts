// @vitest-environment node
import { describe, expect, it } from "vitest";
import { islandAt, seatFor, standSpot } from "@/lib/world/engine/explore";
import type { Solids } from "@/lib/world/voxel/physics";

/** A floor at y 0, with a table on the north side of the seat. */
const solids: Solids = {
  grids: [],
  boxes: [
    { x0: -5, y0: -1, z0: -5, x1: 5, y1: 0, z1: 5 },
    { x0: -1, y0: 0, z0: -1.6, x1: 1, y1: 0.8, z1: -0.4 },
  ],
};
const seat = { x: 0, y: 0, z: 0, yaw: 0 };

describe("sitting", () => {
  it("uses the seat an interactable names", () => {
    const spot = { x: 2, y: 0, z: 3, yaw: 1, pose: "floor" as const };
    expect(seatFor({ id: "a", kind: "bench", x: 0, y: 0, z: 0, radius: 1, prompt: "Sit", seat: spot }, [])).toBe(spot);
  });

  it("stands a person up beside the furniture in front of them", () => {
    const spot = standSpot(solids, seat, { x: 9, y: 0, z: 9 });
    expect(spot.y).toBeCloseTo(0);
    expect(spot.z).toBeGreaterThan(-0.4);
    expect(Math.abs(spot.x) + Math.abs(spot.z)).toBeCloseTo(0.75);
  });

  it("goes back where they came from when boxed in", () => {
    const from = { x: 1, y: 0, z: 1 };
    expect(standSpot({ grids: [], boxes: [] }, seat, from)).toBe(from);
  });
});

describe("islandAt", () => {
  it("counts the far west of the Library as the Library", () => {
    expect(islandAt({ x: -63, y: -14, z: 84 })).toBe("library");
    expect(islandAt({ x: -80, y: 0, z: 0 })).toBe("home");
    expect(islandAt({ x: 0, y: 0, z: 4 })).toBe("dawnreach");
  });
});
