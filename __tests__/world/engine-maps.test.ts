// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { IslandBuild } from "@/lib/world/contracts";
import { generateIsland } from "@/lib/world/engine/islands";
import { createMaps } from "@/lib/world/engine/maps";
import { indexOf } from "@/lib/world/voxel/grid";

describe("map pictures", () => {
  const home = generateIsland("home");
  const builds = new Map<string, IslandBuild>();
  const maps = createMaps((island) => builds.get(island) ?? null);

  it("has nothing for an island that is not made yet", () => {
    expect(maps.of("home")).toBeNull();
    expect(maps.of("dawnreach")).toBeNull();
  });

  it("returns the same picture while nothing changes", () => {
    builds.set("home", home);
    const first = maps.of("home")!;
    expect(first.width).toBeGreaterThan(0);
    expect(maps.of("home")).toBe(first);
  });

  it("returns a newer picture after an edit on home", () => {
    const first = maps.of("home")!;
    const grid = home.grids[0]!;
    const at = indexOf(grid, grid.nx >> 1, Math.round(-grid.origin.y / grid.cell) + 8, grid.nz >> 1);
    grid.data[at] = 1;
    maps.cell(grid, at);
    const next = maps.of("home")!;
    expect(next).not.toBe(first);
    expect(next.version).toBeGreaterThan(first.version);
    expect(maps.of("home")).toBe(next);
    maps.redraw();
    expect(maps.of("home")!.version).toBeGreaterThan(next.version);
  });
});
