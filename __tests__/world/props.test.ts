import { describe, expect, it, vi } from "vitest";
import { AIR, BLOCKS } from "@/lib/world/blocks";
import type { PropKind, VoxelGrid } from "@/lib/world/contracts";
import { PROP_DEFS, propModel } from "@/lib/world/props";
import { meshGrid } from "@/lib/world/voxel/mesh";

const KINDS = Object.keys(PROP_DEFS) as PropKind[];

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
    expect(glows).toBe(!!PROP_DEFS[kind].light);
  });

  it.each(KINDS)("%s stays within its triangle budget", (kind) => {
    const triangles = meshGrid(propModel(kind))!.index.length / 3;
    const budget = kind === "golden-tree" ? 14000 : kind.startsWith("cherry") || kind.startsWith("tree") ? 6000 : kind === "flowers" || kind === "grass-tuft" ? 300 : kind === "fountain" ? 2000 : 1500;
    expect(triangles).toBeLessThanOrEqual(budget);
  });

  it("builds the same models every time", async () => {
    vi.resetModules();
    const again = await import("@/lib/world/props");
    for (const kind of KINDS) expect(again.propModel(kind).data).toEqual(propModel(kind).data);
    expect(again.propModel("bench")).toBe(again.propModel("bench"));
  });

  it("lets people walk through small planting and collide with trunks only", () => {
    for (const kind of ["bush", "bush-flower", "flowers", "grass-tuft", "rug", "lily", "torii", "arrival-anchor"] as const) expect(PROP_DEFS[kind].solid).toBeNull();
    for (const kind of ["cherry-large", "cherry-small", "tree-round", "tree-tall", "golden-tree"] as const) expect(PROP_DEFS[kind].solid!.hx * 2).toBeLessThan(size(kind).x / 3);
  });

  it("leaves a 3.4 by 3.2 metre way through the torii", () => {
    const inTheWay = cells(propModel("torii")).filter((c) => c.x + 0.125 > -1.7 && c.x < 1.7 && c.y < 3.2);
    expect(inTheWay).toEqual([]);
  });

  it("makes the fence exactly two metres so it tiles", () => {
    expect(size("fence").x).toBe(2);
  });

  it("gives the landmark tree its height and the lamps their light", () => {
    expect(size("golden-tree").top).toBeGreaterThanOrEqual(11);
    expect(size("golden-tree").x).toBeGreaterThanOrEqual(11);
    expect(PROP_DEFS["lantern-post"].light).toBeDefined();
    expect(PROP_DEFS.desk.light).toBeDefined();
  });

  it("keeps the authored landmarks out of the player's catalogue", () => {
    const authored = KINDS.filter((kind) => !PROP_DEFS[kind].cost);
    expect(authored.sort()).toEqual(["arrival-anchor", "echo-stone", "golden-tree", "stall"]);
  });
});
