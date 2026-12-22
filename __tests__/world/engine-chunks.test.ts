// @vitest-environment node
import { describe, expect, it } from "vitest";
import { chunkCounts, dirtyChunks } from "@/lib/world/engine/chunks";
import { createGrid, indexOf } from "@/lib/world/voxel/grid";

const grid = createGrid("test", 0.5, { x: 0, y: 0, z: 0 }, 96, 32, 64);
const dirty = (x: number, y: number, z: number): number[] => {
  const out = new Set<number>();
  dirtyChunks(grid, 32, indexOf(grid, x, y, z), out);
  return [...out].sort((a, b) => a - b);
};
// Three chunks along x, two along z, one high.
const key = (i: number, k: number): number => i + 3 * k;

describe("dirty chunks", () => {
  it("counts chunks on each axis", () => {
    expect(chunkCounts(grid, 32)).toEqual([3, 1, 2]);
  });

  it("marks only its own chunk for an inner cell", () => {
    expect(dirty(10, 10, 10)).toEqual([key(0, 0)]);
  });

  it("marks the neighbour across a border from either side", () => {
    expect(dirty(31, 10, 10)).toEqual([key(0, 0), key(1, 0)]);
    expect(dirty(32, 10, 10)).toEqual([key(0, 0), key(1, 0)]);
  });

  it("includes the diagonal neighbour, whose corner shading changes", () => {
    expect(dirty(31, 10, 31)).toEqual([key(0, 0), key(1, 0), key(0, 1), key(1, 1)]);
  });

  it("stays inside the grid at its edges", () => {
    expect(dirty(0, 0, 0)).toEqual([key(0, 0)]);
    expect(dirty(95, 31, 63)).toEqual([key(2, 1)]);
  });
});
