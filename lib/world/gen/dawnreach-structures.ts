/** The made things: the ringed plaza, the sanctuary stair and the bridges. All on 0.25 m cells. */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { createGrid, fillBox, indexOf, setBlock } from "../voxel/grid";
import { hash2 } from "../voxel/noise";
import { PLAZA_RADIUS, STAIR } from "./dawnreach-layout";
import { surfaceAt } from "./terrain";

const CELL = 0.25;

/** Fills a box given in world metres. */
function box(grid: VoxelGrid, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number): void {
  const at = (v: number, from: number) => Math.round((v - from) / grid.cell);
  const { origin } = grid;
  if (x1 > x0 && y1 > y0 && z1 > z0) fillBox(grid, at(x0, origin.x), at(y0, origin.y), at(z0, origin.z), at(x1, origin.x) - 1, at(y1, origin.y) - 1, at(z1, origin.z) - 1, block);
}

const empty = (id: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): VoxelGrid =>
  createGrid(id, CELL, { x: x0, y: y0, z: z0 }, Math.round((x1 - x0) / CELL), Math.round((y1 - y0) / CELL), Math.round((z1 - z0) / CELL));

/** The stone of the medallion at a point: rim, joints, four quarters and a small heart. */
function medallion(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const turn = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1;
  /** True on the joint between two slabs when the ring is cut into `count`. */
  const joint = (count: number, offset = 0): boolean => {
    const part = (turn * count + offset) % 1;
    return Math.min(part, 1 - part) * ((Math.PI * 2 * r) / count) < 0.14;
  };
  if (r > 8.15) return B.rock;
  if (r > 7.05) return joint(20, 0.5) ? B.rock : Math.floor(turn * 20 + 0.5) % 4 === 0 ? B.sand : B.sandstone;
  if (r > 6.6) return B.stone;
  if (r > 3.2) {
    // Two crossing bands cut the field into four wedges, pale north and south, warmer east and west.
    const diagonal = Math.min(Math.abs(x - z), Math.abs(x + z)) * Math.SQRT1_2;
    if (diagonal < 0.4) return B.sandstone;
    if (diagonal < 0.62) return B.rock;
    return Math.abs(x) > Math.abs(z) ? B.sandstone : B.sand;
  }
  if (r > 2.7) return B.rock;
  if (r > 1.75) return joint(8) ? B.stone : B.sandstone;
  if (r > 1.4) return B.rock;
  return B.sand;
}

/**
 * A finer skin for the plaza. The terrain under it drops half a metre and this fills the space, so the rings are drawn at
 * 0.25 m while the walking surface stays at 0.
 */
export function buildPlaza(terrain: VoxelGrid): VoxelGrid {
  const grid = empty("dawnreach-plaza", -9, -0.5, -9, 9, 0, 9);
  for (let j = 0; j < 36; j++)
    for (let i = 0; i < 36; i++) {
      const x = -9 + i * 0.5;
      const z = -9 + j * 0.5;
      if (Math.hypot(x + 0.25, z + 0.25) > PLAZA_RADIUS + 0.2) continue;
      const tx = Math.round((x - terrain.origin.x) / terrain.cell);
      const tz = Math.round((z - terrain.origin.z) / terrain.cell);
      const ty = Math.round((-terrain.cell - terrain.origin.y) / terrain.cell);
      const was = terrain.data[indexOf(terrain, tx, ty, tz)];
      terrain.data[indexOf(terrain, tx, ty, tz)] = 0;
      for (let dz = 0; dz < 2; dz++)
        for (let dx = 0; dx < 2; dx++) {
          const px = x + dx * CELL + CELL / 2;
          const pz = z + dz * CELL + CELL / 2;
          const inside = Math.hypot(px, pz) <= PLAZA_RADIUS;
          setBlock(grid, i * 2 + dx, 0, j * 2 + dz, B.rock);
          setBlock(grid, i * 2 + dx, 1, j * 2 + dz, inside ? medallion(px, pz) : was);
        }
    }
  return grid;
}

/** Two flights of 0.25 m steps with a landing at 3 m, between low cheeks that step with them. */
export function buildStairs(): VoxelGrid {
  const grid = empty("dawnreach-stairs", STAIR.x0, -0.5, STAIR.z0, STAIR.x1, 7.5, STAIR.z1);
  const inner = [STAIR.x0 + 0.75, STAIR.x1 - 0.75] as const;
  for (let n = 0; n < 32; n++) {
    const z0 = STAIR.z1 - (n + 1) * CELL;
    const z1 = z0 + CELL;
    const tread = n < 12 ? (n + 1) * CELL : n < 20 ? 3 : 3 + (n - 19) * CELL;
    box(grid, inner[0], -0.5, z0, inner[1], tread - CELL, z1, B.rock);
    const landing = n >= 12 && n < 20;
    for (let x = inner[0]; x < inner[1]; x += CELL) {
      const slab = landing ? Math.floor(x + 4) + Math.floor(n / 4) : Math.floor((x - inner[0] + (n % 2) * 0.5) / 1);
      const worn = hash2(slab, landing ? Math.floor(n / 4) : n, 11);
      const seam = landing ? n % 4 === 0 : false;
      box(grid, x, tread - CELL, z0, x + CELL, tread, z1, seam ? B.rock : worn > 0.62 ? B.sandstone : worn < 0.18 ? B.rock : B.stone);
    }
    // Cheeks climb in longer, blunter steps than the treads.
    const cap = Math.min(6.5, Math.ceil(tread / 0.75) * 0.75 + 0.25);
    for (const x0 of [STAIR.x0, inner[1]]) {
      box(grid, x0, -0.5, z0, x0 + 0.75, cap - CELL, z1, hash2(Math.floor(n / 4), Math.round(x0), 12) > 0.5 ? B.rock : B.cobble);
      box(grid, x0, cap - CELL, z0, x0 + 0.75, cap, z1, B.stone);
    }
  }
  // Newel stones at the foot.
  for (const x0 of [STAIR.x0, inner[1]]) {
    box(grid, x0, 0, STAIR.z1 - 0.75, x0 + 0.75, 1.5, STAIR.z1, B.cobble);
    box(grid, x0, 1.5, STAIR.z1 - 0.75, x0 + 0.75, 1.75, STAIR.z1, B.sandstone);
  }
  return grid;
}

/** Broad irregular paving: slabs in courses of different lengths with darker seams. */
function paving(along: number, across: number): number {
  const course = Math.floor(across / 1.25);
  const length = 1.25 + Math.floor(hash2(course, 1, 21) * 3) * 0.5;
  const at = along + hash2(course, 2, 21) * length;
  if (((at % length) + length) % length < 0.25) return B.rock;
  const tone = hash2(course, Math.floor(at / length), 22);
  return tone > 0.6 ? B.sandstone : tone < 0.2 ? B.cobble : B.stone;
}

/**
 * A stone bridge built along its own axis. `u` runs from the island outwards, `v` across. The deck top is `deck`, with low
 * parapets, taller posts and arches underneath.
 */
function span(id: string, axis: "x" | "z", start: number, length: number, way: 1 | -1, centre: number, deck: number, gate: boolean): VoxelGrid {
  const u0 = way > 0 ? start : start - length;
  const grid = axis === "x"
    ? empty(id, u0, deck - 3.5, centre - 2, u0 + length, deck + 3, centre + 2)
    : empty(id, centre - 2, deck - 3.5, u0, centre + 2, deck + 3, u0 + length);
  const put = (a: number, b: number, v0: number, y0: number, v1: number, y1: number, block: number) => {
    const from = way > 0 ? start + a : start - b;
    const to = way > 0 ? start + b : start - a;
    if (axis === "x") box(grid, from, deck + y0, centre + v0, to, deck + y1, centre + v1, block);
    else box(grid, centre + v0, deck + y0, from, centre + v1, deck + y1, to, block);
  };
  for (let a = 0; a < length; a += CELL) {
    for (let v = -2; v < 2; v += CELL) put(a, a + CELL, v, -0.25, v + CELL, 0, Math.abs(v + CELL / 2) > 1.5 ? B.rock : paving(a, v + 2));
    // Arches: thick at each pier, thin at the crown.
    const local = ((a % 8) + 8) % 8;
    const toPier = Math.min(local, 8 - local);
    const under = toPier < 0.75 ? 3.5 : 0.5 + Math.round(Math.max(0, 2.2 - toPier) ** 2 * 2) * CELL;
    put(a, a + CELL, -1.5, -under, 1.5, -0.25, toPier < 0.75 ? B.rockCool : B.rock);
    put(a, a + CELL, -1.75, -0.75, 1.75, -0.25, B.cobble);
    for (const side of [-2, 1.5]) {
      put(a, a + CELL, side, -0.5, side + 0.5, 0.5, Math.floor(a / 1.5) % 2 ? B.stone : B.cobble);
      put(a, a + CELL, side, 0.5, side + 0.5, 0.75, B.sandstone);
    }
  }
  for (let a = 0; a <= length - 0.5; a += (length - 0.5) / Math.max(1, Math.round(length / 7)))
    for (const side of [-2, 1.5]) {
      const at = Math.round(a * 4) / 4;
      put(at, at + 0.5, side, 0, side + 0.5, 1.25, B.stone);
      put(at, at + 0.5, side, 1.25, side + 0.5, 1.5, B.slate);
    }
  if (gate) {
    const a = length - 0.75;
    for (const v of [-1.75, 1.25]) {
      put(a, a + 0.5, v, 0, v + 0.5, 2.75, B.darkwood);
      put(a, a + 0.5, v, 2.75, v + 0.5, 3, B.slate);
    }
    for (let v = -1.25; v < 1.25; v += 0.5) put(a + 0.25, a + 0.5, v, 0, v + 0.25, 1.75, B.timber);
    for (const y of [0.5, 1.5]) put(a, a + 0.25, -1.25, y, 1.25, y + 0.25, B.darkwood);
    put(a, a + 0.5, -1.25, 2.25, 1.25, 2.5, B.timber);
  }
  return grid;
}

/** West to home, and the two short stubs that wait for friends' islands. */
export function buildBridges(): VoxelGrid[] {
  return [
    span("dawnreach-bridge-home", "x", -37, 23, -1, 0, 0, false),
    span("dawnreach-bridge-north", "z", -33, 6, -1, -14, 3, true),
    span("dawnreach-bridge-east", "x", 37, 6, 1, -1, 0, true),
  ];
}

/** The height of the ground a prop should stand on, looking through every grid. */
export function groundAt(grids: readonly VoxelGrid[], x: number, z: number): number {
  let best = -Infinity;
  for (const grid of grids) best = Math.max(best, surfaceAt(grid, x, z) ?? -Infinity);
  return best;
}
