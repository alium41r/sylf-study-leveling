import { describe, expect, it, vi } from "vitest";
import { AIR, BLOCKS } from "@/lib/world/blocks";
import type { PropKind, VoxelGrid } from "@/lib/world/contracts";
import { PROP_DEFS, propModel } from "@/lib/world/props";
import { meshGrid } from "@/lib/world/voxel/mesh";

const KINDS = Object.keys(PROP_DEFS) as PropKind[];
const LIBRARY: PropKind[] = ["armchair", "sofa", "stool", "floor-cushion", "carrel", "table-small", "table-round", "table-long", "table-low", "bookcase-tall", "bookcase-tall-b", "bookcase-tall-c", "bookcase-low", "floor-lamp", "book-cart", "globe"];

/** Every filled cell, as its minimum corner in metres from the foot. */
function cells(grid: VoxelGrid): { x: number; y: number; z: number; block: number }[] {
  const out: { x: number; y: number; z: number; block: number }[] = [];
  grid.data.forEach((block, i) => {
    if (block === AIR) return;
    const x = i % grid.nx, z = Math.floor(i / grid.nx) % grid.nz, y = Math.floor(i / (grid.nx * grid.nz));
    out.push({ x: grid.origin.x + x * grid.cell, y: grid.origin.y + y * grid.cell, z: grid.origin.z + z * grid.cell, block });
  });
  return out;
}

const size = (kind: PropKind) => {
  const grid = propModel(kind);
  return { x: grid.nx * grid.cell, y: grid.ny * grid.cell, z: grid.nz * grid.cell, top: grid.origin.y + grid.ny * grid.cell };
};

describe("props", () => {
  it.each(KINDS)("%s stands on its foot, centred and within bounds", (kind) => {
    const grid = propModel(kind);
    expect(PROP_DEFS[kind].kind).toBe(kind);
    expect(PROP_DEFS[kind].label).toBeTruthy();
    const filled = cells(grid);
    expect(filled.length).toBeGreaterThan(0);
    expect(filled.every((c) => BLOCKS[c.block])).toBe(true);
    const low = Math.min(...filled.map((c) => c.y));
    expect(low).toBeLessThanOrEqual(0);
    expect(low).toBeGreaterThanOrEqual(-0.5);
    expect(grid.origin.x).toBeCloseTo((-grid.nx * grid.cell) / 2);
    expect(grid.origin.z).toBeCloseTo((-grid.nz * grid.cell) / 2);
    const s = size(kind);
    expect(Math.max(s.x, s.z)).toBeLessThanOrEqual(16);
    expect(s.y).toBeLessThanOrEqual(14);
  });

  it.each(KINDS)("%s has a solid part no larger than its model", (kind) => {
    const { solid } = PROP_DEFS[kind];
    if (!solid) return;
    const s = size(kind);
    expect(solid.hx * 2).toBeLessThanOrEqual(s.x);
    expect(solid.hz * 2).toBeLessThanOrEqual(s.z);
    expect(solid.h).toBeLessThanOrEqual(s.top);
  });

  it.each(KINDS)("%s glows only when it declares a light", (kind) => {
    const glows = cells(propModel(kind)).some((c) => BLOCKS[c.block]?.glow);
    // Carrels stand in rows, so their lamps glow without spending a real light each.
    expect(glows).toBe(!!PROP_DEFS[kind].light || kind === "carrel");
  });

  it.each(KINDS)("%s stays within its triangle budget", (kind) => {
    const triangles = meshGrid(propModel(kind))!.index.length / 3;
    const budget = LIBRARY.includes(kind) ? (kind.startsWith("bookcase-tall") || kind === "table-long" ? 1500 : kind === "globe" ? 900 : 700) : kind === "golden-tree" ? 14000 : kind.startsWith("cherry") || kind.startsWith("tree") ? 6000 : kind === "flowers" || kind === "grass-tuft" ? 300 : kind === "fountain" ? 2000 : 1500;
    expect(triangles).toBeLessThanOrEqual(budget);
  });

  it("builds the same models every time", async () => {
    vi.resetModules();
    const again = await import("@/lib/world/props");
    for (const kind of KINDS) expect(again.propModel(kind).data).toEqual(propModel(kind).data);
    expect(again.propModel("bench")).toBe(again.propModel("bench"));
  });

  it("lets people walk through small planting and collide with trunks only", () => {
    for (const kind of ["bush", "bush-flower", "flowers", "grass-tuft", "rug", "lily", "torii", "arrival-anchor", "pet-bed"] as const) expect(PROP_DEFS[kind].solid).toBeNull();
    for (const kind of ["cherry-large", "cherry-small", "tree-round", "tree-tall", "golden-tree"] as const) expect(PROP_DEFS[kind].solid!.hx * 2).toBeLessThan(size(kind).x / 3);
  });

  it("leaves a 3.4 by 3.2 metre way through the torii", () => {
    const inTheWay = cells(propModel("torii")).filter((c) => c.x + 0.125 > -1.7 && c.x < 1.7 && c.y < 3.2);
    expect(inTheWay).toEqual([]);
  });

  it("makes the fence exactly two metres so it tiles", () => {
    expect(size("fence").x).toBe(2);
  });

  it("puts seats and table tops where the sitting pose expects them", () => {
    const surface = (kind: PropKind, x: number, z: number) => {
      const grid = propModel(kind);
      const column = cells(grid).filter((c) => c.x <= x && x < c.x + grid.cell && c.z <= z && z < c.z + grid.cell);
      return Math.max(...column.map((c) => c.y + grid.cell));
    };
    for (const kind of ["armchair", "stool"] as const) expect(surface(kind, 0, 0.05)).toBeCloseTo(0.45);
    expect(surface("sofa", -0.42, 0.05)).toBeCloseTo(0.45);
    expect(surface("sofa", 0.42, 0.05)).toBeCloseTo(0.45);
    expect(surface("chair", 0, 0.05)).toBeCloseTo(0.5);
    expect(surface("floor-cushion", 0, 0)).toBeCloseTo(0.125);
    for (const kind of ["table-small", "carrel"] as const) expect(surface(kind, 0.2, 0.3)).toBeGreaterThanOrEqual(0.75);
    expect(surface("table-long", 0.9, 0.5)).toBeCloseTo(0.75);
    expect(surface("table-low", 0, 0)).toBeCloseTo(0.375);
  });

  it("makes bookcases exactly 1.5 metres wide with flat ends, so they tile", () => {
    for (const kind of ["bookcase-tall", "bookcase-tall-b", "bookcase-tall-c", "bookcase-low"] as const) {
      expect(size(kind).x).toBe(1.5);
      const grid = propModel(kind);
      const edge = (x: number) => cells(grid).filter((c) => Math.abs(c.x - x) < 0.01).map((c) => `${c.y},${c.z}`).sort();
      expect(edge(-0.75).length).toBeGreaterThan(0);
      expect(edge(-0.75)).toEqual(edge(0.625));
    }
    expect(size("bookcase-tall").top).toBeGreaterThanOrEqual(3.4);
  });

  it("gives the three tall cases one frame and three arrangements of books", () => {
    const [a, b, c] = (["bookcase-tall", "bookcase-tall-b", "bookcase-tall-c"] as const).map((kind) => propModel(kind));
    expect([b.nx, b.ny, b.nz, c.nx, c.ny, c.nz]).toEqual([a.nx, a.ny, a.nz, a.nx, a.ny, a.nz]);
    expect(b.data).not.toEqual(a.data);
    expect(c.data).not.toEqual(a.data);
    expect(c.data).not.toEqual(b.data);
  });

  it("gives the landmark tree its height and the lamps their light", () => {
    expect(size("golden-tree").top).toBeGreaterThanOrEqual(11);
    expect(size("golden-tree").x).toBeGreaterThanOrEqual(11);
    expect(PROP_DEFS["lantern-post"].light).toBeDefined();
    expect(PROP_DEFS.desk.light).toBeDefined();
  });

  it("keeps the authored landmarks out of the player's catalogue", () => {
    const authored = KINDS.filter((kind) => !PROP_DEFS[kind].cost);
    expect(authored.sort()).toEqual(["arrival-anchor", "bookcase-tall-b", "bookcase-tall-c", "echo-stone", "golden-tree", "locker-chest", "stall", "story-book", "story-lamp"]);
  });
});
