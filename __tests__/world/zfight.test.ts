/** Two surfaces in the same place flicker as the camera moves. This looks through every island for them. */
import { describe, expect, it } from "vitest";
import type { IslandBuild, VoxelGrid } from "@/lib/world/contracts";
import { buildDawnreach } from "@/lib/world/gen/dawnreach";
import { buildHome } from "@/lib/world/gen/home";
import { buildLibrary } from "@/lib/world/gen/library";
import { buildMarket } from "@/lib/world/gen/market";
import { propModel } from "@/lib/world/props";
import { ownSize } from "@/lib/world/engine/props";
import { meshGrid } from "@/lib/world/voxel/mesh";

/** Closer than this and the depth buffer cannot tell them apart from across the plaza. */
const CLOSE = 0.012;
/** Two objects are never quite the same size, and this much is enough up close, where objects can be told apart. */
const APART = 0.0004;
const MIN_AREA = 0.02;

interface Face { from: string; axis: number; side: number; plane: number; u0: number; u1: number; v0: number; v1: number }

function facesOf(from: string, grid: VoxelGrid, place: (p: number[]) => number[], into: Face[]): void {
  const mesh = meshGrid(grid);
  if (!mesh) return;
  for (let q = 0; q < mesh.position.length; q += 12) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 4; i++) {
      const p = place([mesh.position[q + i * 3] + grid.origin.x, mesh.position[q + i * 3 + 1] + grid.origin.y, mesh.position[q + i * 3 + 2] + grid.origin.z]);
      for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], p[a]);
        hi[a] = Math.max(hi[a], p[a]);
      }
    }
    const zero = place([0, 0, 0]);
    const tip = place([mesh.normal[q], mesh.normal[q + 1], mesh.normal[q + 2]]);
    const n = tip.map((value, a) => value - zero[a]);
    const axis = n.findIndex((value) => Math.abs(value) > 1e-3);
    into.push({ from, axis, side: Math.sign(n[axis]), plane: lo[axis], u0: lo[(axis + 1) % 3], u1: hi[(axis + 1) % 3], v0: lo[(axis + 2) % 3], v1: hi[(axis + 2) % 3] });
  }
}

const solidAt = (grids: readonly VoxelGrid[], p: number[]): boolean =>
  grids.some((g) => {
    const x = Math.floor((p[0] - g.origin.x) / g.cell), y = Math.floor((p[1] - g.origin.y) / g.cell), z = Math.floor((p[2] - g.origin.z) / g.cell);
    return x >= 0 && y >= 0 && z >= 0 && x < g.nx && y < g.ny && z < g.nz && g.data[x + g.nx * (z + g.nz * y)] !== 0;
  });

function clashes(build: IslandBuild): Map<string, { area: number; count: number; at: string }> {
  const faces: Face[] = [];
  for (const grid of build.grids) facesOf(`grid:${grid.id}`, grid, (p) => p, faces);
  for (const prop of build.props) {
    const s = (prop.scale ?? 1) * ownSize(prop);
    const [c, n] = [[1, 0], [0, 1], [-1, 0], [0, -1]][prop.rot];
    facesOf(`${prop.kind}#${prop.id}`, propModel(prop.kind), ([x, y, z]) => [prop.x + (x * c + z * n) * s, prop.y + y * s, prop.z + (z * c - x * n) * s], faces);
  }
  for (const w of build.water) {
    const from = `water:${w.id}`;
    const [x0, x1, z0, z1] = [Math.min(w.x0, w.x1), Math.max(w.x0, w.x1), Math.min(w.z0, w.z1), Math.max(w.z0, w.z1)];
    faces.push({ from, axis: 1, side: 1, plane: w.y, u0: z0, u1: z1, v0: x0, v1: x1 });
    if (w.kind !== "fall") continue;
    for (const [side, x, z] of [[-1, x0, z0], [1, x1, z1]]) {
      faces.push({ from, axis: 0, side, plane: x, u0: w.bottom, u1: w.y, v0: z0, v1: z1 });
      faces.push({ from, axis: 2, side, plane: z, u0: x0, u1: x1, v0: w.bottom, v1: w.y });
    }
  }
  const found = new Map<string, { area: number; count: number; at: string }>();
  const groups = new Map<string, Face[]>();
  for (const face of faces) {
    const key = `${face.axis}:${face.side}`;
    const list = groups.get(key);
    if (list) list.push(face);
    else groups.set(key, [face]);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => a.plane - b.plane);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length && list[j].plane - list[i].plane < CLOSE; j++) {
        const a = list[i], b = list[j];
        if (a.from === b.from) continue;
        // Grids each have a layer of their own and objects lie over them all (`engine/chunks.ts`), so the same one always wins.
        const grids = [a, b].filter(({ from }) => from.startsWith("grid:")).length;
        const water = a.from.startsWith("water:") || b.from.startsWith("water:");
        if (!water && grids > 0) continue;
        if (grids === 0 && b.plane - a.plane > APART) continue;
        const u0 = Math.max(a.u0, b.u0), u1 = Math.min(a.u1, b.u1), v0 = Math.max(a.v0, b.v0), v1 = Math.min(a.v1, b.v1);
        if (u1 - u0 < 0.02 || v1 - v0 < 0.02) continue;
        const area = (u1 - u0) * (v1 - v0);
        if (area < MIN_AREA) continue;
        const p = [0, 0, 0];
        p[a.axis] = b.plane + a.side * 0.02;
        p[(a.axis + 1) % 3] = (u0 + u1) / 2;
        p[(a.axis + 2) % 3] = (v0 + v1) / 2;
        // Buried in something else, so nobody can see it.
        if (solidAt(build.grids, p)) continue;
        const kinds = [a.from, b.from].map((name) => name.split("#")[0]).sort().join(" + ");
        const old = found.get(kinds) ?? { area: 0, count: 0, at: p.map((n) => n.toFixed(2)).join(",") + ` axis ${a.axis}` };
        old.area += area;
        old.count++;
        found.set(kinds, old);
      }
  }
  return found;
}

describe("no two surfaces share a place", () => {
  it("on any island, or where two of them meet", () => {
    const islands = [buildDawnreach(), buildHome(), buildLibrary(), buildMarket()];
    const all = { ...islands[0], grids: islands.flatMap((i) => i.grids), props: islands.flatMap((i) => i.props), water: islands.flatMap((i) => i.water) };
    const found = [...clashes(all)].map(([what, { area, count, at }]) => `${what}: ${count} faces, ${area.toFixed(2)} m2, near ${at}`);
    expect(found).toEqual([]);
  });
});
