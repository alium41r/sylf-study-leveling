import { describe, expect, it } from "vitest";
import { B } from "@/lib/world/blocks";
import { createGrid, fillBox } from "@/lib/world/voxel/grid";
import { groundBelow, isClear, moveBody, type Body, type Solids } from "@/lib/world/voxel/physics";

/** A floor with its top at y = 0, spanning x and z from -10 to 10, on a 0.25 m grid. */
function world(): Solids {
  const g = createGrid("floor", 0.25, { x: -10, y: -1, z: -10 }, 80, 24, 80);
  fillBox(g, 0, 0, 0, 79, 3, 79, B.stone);
  return { grids: [g], boxes: [] };
}
/** Fills world metres on that floor grid. */
function solid(s: Solids, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
  const c = (v: number, o: number) => Math.round((v - o) / 0.25);
  fillBox(s.grids[0], c(x0, -10), c(y0, -1), c(z0, -10), c(x1, -10) - 1, c(y1, -1) - 1, c(z1, -10) - 1, B.stone);
}
const body = (x = 0, y = 0, z = 0): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, half: 0.3, height: 1.9, grounded: true });

function run(s: Solids, b: Body, seconds: number, vx = 0, each?: (stepped: number) => void, dt = 1 / 60): void {
  for (let t = 0; t < seconds; t += dt) {
    b.vx = vx;
    b.vy -= 24 * dt;
    const r = moveBody(s, b, dt);
    each?.(r.stepped);
  }
}

describe("physics", () => {
  it("stands still on the floor", () => {
    const s = world();
    const b = body();
    run(s, b, 1);
    expect([b.y, b.grounded]).toEqual([0, true]);
    expect(groundBelow(s, 1, 3, 1, 10)).toBe(0);
    expect(groundBelow(s, 1, 3, 1, 1)).toBeNull();
    expect(isClear(s, 0, 0, 0, 0.3, 1.9)).toBe(true);
    expect(isClear(s, 0, -0.1, 0, 0.3, 1.9)).toBe(false);
  });

  it("lands and reports the fall speed once", () => {
    const s = world();
    const b = { ...body(0, 2, 0), grounded: false };
    const landings: number[] = [];
    for (let i = 0; i < 60; i++) {
      b.vy -= 24 / 60;
      const { landed } = moveBody(s, b, 1 / 60);
      if (landed) landings.push(landed);
    }
    expect(landings).toHaveLength(1);
    expect(landings[0]).toBeGreaterThan(8);
  });

  it("stops at walls, including a box", () => {
    const s = world();
    solid(s, 2, 0, -10, 3, 3, 10);
    s.boxes.push({ x0: -3, y0: 0, z0: -1, x1: -2, y1: 2, z1: 1 });
    const b = body();
    run(s, b, 2, 4);
    expect(b.x).toBeCloseTo(1.7, 5);
    run(s, b, 3, -4);
    expect(b.x).toBeCloseTo(-1.7, 5);
    expect(b.y).toBe(0);
  });

  it("steps up half a metre and back down without leaving the ground", () => {
    const s = world();
    solid(s, 1, 0, -10, 3, 0.5, 10);
    const b = body();
    let up = 0;
    run(s, b, 0.5, 4, (d) => (up += d));
    expect([b.y, up]).toEqual([0.5, 0.5]);
    let airborne = 0;
    run(s, b, 1.2, 4, (d) => {
      up += d;
      if (!b.grounded) airborne++;
    });
    expect([b.y, up, airborne]).toEqual([0, 0, 0]);
  });

  it("walks stairs of 0.25 like a ramp, both ways", () => {
    const s = world();
    for (let i = 0; i < 8; i++) solid(s, 1 + i * 0.5, 0, -10, 9, (i + 1) * 0.25, 10);
    const b = body();
    let airborne = 0;
    const watch = () => {
      if (!b.grounded) airborne++;
    };
    run(s, b, 1.2, 5, watch);
    expect(b.y).toBe(2);
    run(s, b, 1.4, -5, watch);
    expect([b.y, airborne]).toEqual([0, 0]);
  });

  it("does not tunnel at 60 m/s", () => {
    const s = world();
    solid(s, 5, 0, -10, 5.25, 3, 10);
    const b = body();
    run(s, b, 0.5, 60, undefined, 0.05);
    expect(b.x).toBeCloseTo(4.7, 5);
    const falling = { ...body(0, 4, 0), vy: -60, grounded: false };
    moveBody(s, falling, 0.05);
    moveBody(s, falling, 0.05);
    expect(falling.y).toBe(0);
  });

  it("slides smoothly across the seam between two grids of different cell size", () => {
    const fine = createGrid("fine", 0.25, { x: -4, y: -0.5, z: -2 }, 16, 2, 16);
    const coarse = createGrid("coarse", 0.5, { x: 0, y: -1, z: -2 }, 8, 2, 8);
    fine.data.fill(B.stone);
    coarse.data.fill(B.stone);
    const s: Solids = { grids: [fine, coarse], boxes: [] };
    const b = body(-2, 0, 0);
    let blockedOrMoved = 0;
    run(s, b, 1, 4, (d) => (blockedOrMoved += Math.abs(d)));
    expect(b.x).toBeCloseTo(2, 5);
    expect([b.y, blockedOrMoved, b.grounded]).toEqual([0, 0, true]);
  });

  it("rises out of a block placed on top of it", () => {
    const s = world();
    solid(s, -0.5, 0, -0.5, 0.5, 1, 0.5);
    const b = body();
    let highest = 0;
    run(s, b, 1, 0, () => (highest = Math.max(highest, b.y)));
    expect(b.y).toBeCloseTo(1, 6);
    expect(highest).toBeLessThan(1.2);
  });
});
