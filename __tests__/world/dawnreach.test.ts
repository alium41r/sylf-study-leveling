import { describe, expect, it } from "vitest";
import type { IslandBuild, VoxelGrid } from "@/lib/world/contracts";
import { buildDawnreach, WAYPOINTS } from "@/lib/world/gen/dawnreach";
import { ECHOES } from "@/lib/world/gen/echoes";
import { surfaceAt } from "@/lib/world/gen/terrain";
import { PROP_DEFS } from "@/lib/world/props";
import { indexOf } from "@/lib/world/voxel/grid";
import { type Body, isClear, moveBody, type SolidBox, type Solids } from "@/lib/world/voxel/physics";

const island = buildDawnreach();
const terrain = island.grids[0];

function solidsOf(build: IslandBuild): Solids {
  const boxes: SolidBox[] = [];
  for (const prop of build.props) {
    const solid = PROP_DEFS[prop.kind].solid;
    if (!solid) continue;
    const scale = prop.scale ?? 1;
    const hx = (prop.rot % 2 ? solid.hz : solid.hx) * scale;
    const hz = (prop.rot % 2 ? solid.hx : solid.hz) * scale;
    boxes.push({ x0: prop.x - hx, y0: prop.y, z0: prop.z - hz, x1: prop.x + hx, y1: prop.y + solid.h * scale, z1: prop.z + hz });
  }
  return { grids: build.grids, boxes };
}
const solids = solidsOf(island);

/** Walks in straight legs with gravity and no jumping. Returns where it gave up, or null when it arrived. */
function walk(route: readonly (readonly [number, number])[]): { body: Body; toward: readonly [number, number] } | null {
  const { x, y, z } = island.arrival;
  const body: Body = { x, y, z, vx: 0, vy: 0, vz: 0, half: 0.3, height: 1.9, grounded: true };
  const dt = 1 / 30;
  for (const toward of route) {
    let frames = 0;
    for (;;) {
      const dx = toward[0] - body.x;
      const dz = toward[1] - body.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.3) break;
      if (++frames > 600 || body.y < -3) return { body: { ...body }, toward };
      body.vx = (dx / far) * 4;
      body.vz = (dz / far) * 4;
      body.vy = Math.max(-20, body.vy - 20 * dt);
      moveBody(solids, body, dt);
    }
  }
  return null;
}

/** How many solid cells cannot be traced back to a seed cell. Cells meeting at an edge count as joined. */
function loose(grid: VoxelGrid, isSeed: (x: number, y: number, z: number) => boolean): number {
  const { nx, ny, nz, data } = grid;
  const seen = new Uint8Array(data.length);
  const queue: number[] = [];
  let solid = 0;
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        const i = indexOf(grid, x, y, z);
        if (!data[i]) continue;
        solid++;
        if (isSeed(x, y, z)) {
          seen[i] = 1;
          queue.push(i);
        }
      }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % nx;
    const z = Math.floor(i / nx) % nz;
    const y = Math.floor(i / (nx * nz));
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= nx || y + dy < 0 || y + dy >= ny || z + dz < 0 || z + dz >= nz) continue;
          const next = indexOf(grid, x + dx, y + dy, z + dz);
          if (seen[next] || !data[next]) continue;
          seen[next] = 1;
          queue.push(next);
        }
  }
  return solid - queue.length;
}

describe("Dawnreach", () => {
  it("is the same island every time", () => {
    const again = buildDawnreach();
    expect(again.props).toEqual(island.props);
    again.grids.forEach((grid, n) => expect(Buffer.from(grid.data).equals(Buffer.from(island.grids[n].data))).toBe(true));
  });

  it("keeps to its footprint", () => {
    const min = { x: Infinity, z: Infinity, y: Infinity };
    const max = { x: -Infinity, z: -Infinity };
    for (let i = 0; i < terrain.data.length; i++) {
      if (!terrain.data[i]) continue;
      const x = terrain.origin.x + (i % terrain.nx) * terrain.cell;
      const z = terrain.origin.z + (Math.floor(i / terrain.nx) % terrain.nz) * terrain.cell;
      const y = terrain.origin.y + Math.floor(i / (terrain.nx * terrain.nz)) * terrain.cell;
      min.x = Math.min(min.x, x);
      min.y = Math.min(min.y, y);
      min.z = Math.min(min.z, z);
      max.x = Math.max(max.x, x + terrain.cell);
      max.z = Math.max(max.z, z + terrain.cell);
    }
    expect(max.x - min.x).toBeGreaterThan(70);
    expect(max.x - min.x).toBeLessThanOrEqual(77);
    expect(max.z - min.z).toBeGreaterThan(62);
    expect(max.z - min.z).toBeLessThanOrEqual(69);
    expect(min.y).toBeGreaterThanOrEqual(-25);
  });

  it("has a flat, open plaza and a clear arrival", () => {
    for (let x = -8; x <= 8; x += 0.25)
      for (let z = -8; z <= 8; z += 0.25) {
        if (Math.hypot(x, z) > 8) continue;
        const top = Math.max(...island.grids.map((grid) => surfaceAt(grid, x, z) ?? -Infinity));
        expect(top, `plaza at ${x}, ${z}`).toBe(0);
      }
    const { x, y, z, yaw } = island.arrival;
    expect(yaw).toBe(0);
    expect(isClear(solids, x, y, z, 1.5, 3)).toBe(true);
  });

  for (const [name, route] of Object.entries(WAYPOINTS))
    it(`can be walked from arrival to ${name}`, () => {
      expect(walk(route)).toBeNull();
    });

  it("reaches every one of its echoes and docks", () => {
    const mine = ECHOES.filter((echo) => echo.island === "dawnreach").map((echo) => echo.id);
    expect(island.interactables.filter((i) => i.kind === "echo").map((i) => i.id)).toEqual(mine);
    for (const id of mine) {
      const stone = island.interactables.find((i) => i.id === id)!;
      const end = WAYPOINTS[id].at(-1)!;
      expect(Math.hypot(end[0] - stone.x, end[1] - stone.z)).toBeLessThan(stone.radius);
    }
    for (const [id, route] of [["dawn-dock-north", "northDock"], ["dawn-dock-east", "eastDock"], ["dawn-shrine", "sanctuary"]] as const) {
      const spot = island.interactables.find((i) => i.id === id)!;
      const end = WAYPOINTS[route].at(-1)!;
      expect(Math.hypot(end[0] - spot.x, end[1] - spot.z)).toBeLessThan(spot.radius);
    }
  });

  it("can be climbed out of anywhere in the pool", () => {
    const wet: [number, number][] = [];
    for (let x = 12.75; x < 30; x += 0.5)
      for (let z = -16.25; z < -7; z += 0.5) if ((surfaceAt(terrain, x, z) ?? 0) < -0.25) wet.push([x, z]);
    expect(wet.length).toBeGreaterThan(200);
    const out = new Set<string>();
    for (let changed = true; changed; ) {
      changed = false;
      for (const [x, z] of wet) {
        const key = `${x},${z}`;
        if (out.has(key)) continue;
        const here = surfaceAt(terrain, x, z)!;
        const leaves = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([dx, dz]) => {
          const next = surfaceAt(terrain, x + dx, z + dz);
          return next !== null && next - here <= 0.5 && (next >= -0.25 || out.has(`${x + dx},${z + dz}`));
        });
        if (leaves) {
          out.add(key);
          changed = true;
        }
      }
    }
    expect(out.size).toBe(wet.length);
  });

  it("is planted in clusters that leave the lawns open", () => {
    const small = island.props.filter((p) => ["grass-tuft", "flowers", "bush", "bush-flower"].includes(p.kind));
    expect(small.length).toBeGreaterThan(130);
    expect(small.length).toBeLessThan(190);
  });

  it("has nothing floating", () => {
    const deep = Math.round((-3.5 - terrain.origin.y) / terrain.cell);
    expect(loose(terrain, (x, y, z) => y === deep && !!terrain.data[indexOf(terrain, x, y, z)])).toBe(0);
    // The far islet hangs in the air by design, but it must be one piece of rock.
    const islet = island.grids.find((grid) => grid.id === "dawnreach-far-islet")!;
    const heart = Math.round((-3.5 - islet.origin.y) / islet.cell);
    expect(loose(islet, (x, y, z) => y === heart && !!islet.data[indexOf(islet, x, y, z)])).toBe(0);
    for (const grid of island.grids.slice(1).filter((entry) => entry !== islet)) {
      const touches = (x: number, y: number, z: number) => {
        const wx = grid.origin.x + (x + 0.5) * grid.cell;
        const wy = grid.origin.y + (y + 0.5) * grid.cell;
        const wz = grid.origin.z + (z + 0.5) * grid.cell;
        // Resting on, inside or butted against the ground.
        return [[0, -grid.cell, 0], [0, 0, 0], [grid.cell, 0, 0], [-grid.cell, 0, 0], [0, 0, grid.cell], [0, 0, -grid.cell]].some(([dx, dy, dz]) => {
          const tx = Math.floor((wx + dx - terrain.origin.x) / terrain.cell);
          const ty = Math.floor((wy + dy - terrain.origin.y) / terrain.cell);
          const tz = Math.floor((wz + dz - terrain.origin.z) / terrain.cell);
          return tx >= 0 && tz >= 0 && tx < terrain.nx && tz < terrain.nz && !!terrain.data[indexOf(terrain, tx, ty, tz)];
        });
      };
      expect(loose(grid, touches), grid.id).toBe(0);
    }
    const shrine = island.grids.find((grid) => grid.id === "dawnreach-shrine")!;
    expect(surfaceAt(terrain, 16, -29.5)).toBeGreaterThanOrEqual(shrine.origin.y);
    for (const prop of island.props) {
      if (prop.kind === "lily") continue;
      const top = Math.max(...island.grids.map((grid) => surfaceAt(grid, prop.x, prop.z) ?? -Infinity));
      expect(prop.y, `${prop.kind} at ${prop.x}, ${prop.z}`).toBe(top);
      // Its ground is not a lone spur over the void.
      expect(surfaceAt(terrain, prop.x, prop.z) ?? surfaceAt(island.grids[1], prop.x, prop.z), `${prop.kind} at ${prop.x}, ${prop.z}`).not.toBeNull();
    }
  });
});
