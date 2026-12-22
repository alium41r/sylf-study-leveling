/** The ground itself: the floating body, its paths, rock faces and pool bed. */
import { AIR, B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { createGrid, indexOf } from "../voxel/grid";
import { hash2, valueNoise2 } from "../voxel/noise";
import { coast, FALL, heightAt, PATHS, PLAZA_RADIUS, type Point, POOL, SEED, SPILL } from "./dawnreach-layout";
import { paintPath, sculptIsland } from "./terrain";

const CELL = 0.5;
const GRASS: readonly number[] = [B.grass, B.grassLight];
const EARTH: readonly number[] = [B.soil, B.soilDark];

/** Repaints one column's earth and, with `cap`, its grass, down to `floor`. */
function stonify(grid: VoxelGrid, ix: number, iz: number, floor: number, block: number, cap: boolean): void {
  for (let y = grid.ny - 1; y >= 0 && grid.origin.y + y * CELL >= floor; y--) {
    const at = indexOf(grid, ix, y, iz);
    const here = grid.data[at];
    if (EARTH.includes(here) || (cap && GRASS.includes(here))) grid.data[at] = block;
  }
}

/** How much of a column near the falls, the shrine or a stray outcrop shows bare rock. */
function rockiness(x: number, z: number): "bare" | "face" | null {
  if (x > 15.5 && x < 23 && z > -27 && z < -16) return "bare";
  if (x > 17 && x < 28 && z > -36 && z < -23.5 && heightAt(x, z) > 6) return "bare";
  if (z < -12 && x > -12 && x < 28 && valueNoise2(x / 3.2, z / 3.2, SEED + 9) > 0.64) return "face";
  return null;
}

const ROCKS: readonly number[] = [B.rock, B.rockCool, B.rockDark];

/**
 * How far down the rock under a point reaches. Blunt tiles, shallow under the rim and stepping inwards, with clusters of
 * hanging root towards the middle.
 */
function rootBottom(x: number, z: number): number {
  // Courses are shifted against each other so the tiles never read as a grid.
  const course = Math.floor(z / 2);
  const tx = Math.floor((x + hash2(course, 0, 81) * 2) / 2);
  const cx = tx * 2 - hash2(course, 0, 81) * 2 + 1;
  const cz = course * 2 + 1;
  const inland = coast(cx, cz);
  const vary = hash2(tx, course, 82);
  if (inland < 1.5) return -(4 + vary * 1.5);
  if (inland < 4) return -(5.5 + vary * 1.5);
  if (inland < 7) return -(7.5 + vary * 2.5);
  const body = 9.5 + vary * 3 + Math.min(3, (inland - 7) * 0.3);
  // Some neighbourhoods hang as roots, longest at their heart.
  const heart = valueNoise2(cx / 6.5, cz / 6.5, SEED + 17);
  const root = heart > 0.52 ? (heart - 0.52) * 26 * (0.45 + hash2(tx, course, 83) * 0.55) : 0;
  // A few thinner tips hang below the rest.
  const thin = hash2(Math.floor(x), Math.floor(z), 84);
  const tip = heart > 0.48 && thin > 0.9 ? 2 + (thin - 0.9) * 40 : 0;
  return -Math.min(24, body + root + tip);
}

/** Replaces the rock under the soil band with the shape above. */
function shapeUnderside(grid: VoxelGrid): void {
  for (let iz = 0; iz < grid.nz; iz++)
    for (let ix = 0; ix < grid.nx; ix++) {
      let soil = 0;
      while (soil < grid.ny && !EARTH.includes(grid.data[indexOf(grid, ix, soil, iz)])) soil++;
      if (soil === grid.ny) continue;
      const x = grid.origin.x + (ix + 0.5) * CELL;
      const z = grid.origin.z + (iz + 0.5) * CELL;
      const bottom = Math.round((Math.round(rootBottom(x, z) * 2) / 2 - grid.origin.y) / CELL);
      for (let y = 0; y < Math.min(soil, bottom); y++) grid.data[indexOf(grid, ix, y, iz)] = AIR;
      const band = valueNoise2(x / 4, z / 4, SEED + 19);
      for (let y = Math.max(0, bottom); y < soil; y++) {
        const depth = grid.origin.y + y * CELL;
        const at = indexOf(grid, ix, y, iz);
        if (grid.data[at] === AIR || ROCKS.includes(grid.data[at]))
          grid.data[at] = depth < -12.5 ? B.rockDark : band > 0.56 ? B.rockCool : B.rock;
      }
    }
}

/** Rounds off the corners of a path's line. */
function smooth(points: readonly Point[]): { x: number; z: number }[] {
  const line: { x: number; z: number }[] = [];
  const at = (n: number) => points[Math.max(0, Math.min(points.length - 1, n))];
  for (let n = 0; n < points.length - 1; n++)
    for (let step = 0; step < 6; step++) {
      const t = step / 6;
      const curve = (axis: 0 | 1) => {
        const [a, b, c, d] = [at(n - 1)[axis], at(n)[axis], at(n + 1)[axis], at(n + 2)[axis]];
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      };
      line.push({ x: curve(0), z: curve(1) });
    }
  const end = at(points.length - 1);
  line.push({ x: end[0], z: end[1] });
  return line;
}

export function buildTerrain(): VoxelGrid {
  const grid = createGrid("dawnreach-terrain", CELL, { x: -39, y: -26, z: -36 }, 156, 76, 140);
  sculptIsland(grid, { inside: coast, height: heightAt, depth: 8, seed: SEED, layers: { datum: 0, soil: 2.5 } });
  shapeUnderside(grid);

  for (const [n, path] of PATHS.entries())
    paintPath(grid, smooth(path.points), path.width, B.path, SEED + n);

  for (let iz = 0; iz < grid.nz; iz++)
    for (let ix = 0; ix < grid.nx; ix++) {
      const x = grid.origin.x + (ix + 0.5) * CELL;
      const z = grid.origin.z + (iz + 0.5) * CELL;
      let top = grid.ny - 1;
      while (top >= 0 && grid.data[indexOf(grid, ix, top, iz)] === AIR) top--;
      if (top < 0) continue;
      const surface = grid.origin.y + (top + 1) * CELL;
      const at = indexOf(grid, ix, top, iz);

      const rocky = rockiness(x, z);
      if (rocky) {
        const tone = valueNoise2(x / 3, z / 3, SEED + 13);
        stonify(grid, ix, iz, -3, tone > 0.62 ? B.rockCool : tone < 0.25 ? B.rockDark : B.rock, rocky === "bare" && surface > 0 && tone < 0.7 && surface !== 3);
      }

      // Pool bed, its stone rim and the two little basins of the falls.
      const pool = POOL(x, z);
      const inFalls = x > FALL.x0 - 0.5 && x < FALL.x1 + 0.5 && z > FALL.spring && z < FALL.drop;
      if ((pool > 0 && surface < 0) || inFalls) {
        grid.data[at] = hash2(ix, iz, 5) > 0.6 ? B.rockCool : surface < -1 ? B.rockDark : B.sand;
        grid.data[at - grid.nx * grid.nz] = B.rock;
      } else if (surface === 0 && pool > -0.7 && x < 30.5) {
        grid.data[at] = hash2(Math.floor(x), Math.floor(z), 6) > 0.5 ? B.stone : B.rock;
      }
      // The spill has a worn stone lip.
      if (x > SPILL.x - 1 && x < SPILL.x && z > SPILL.z0 && z < SPILL.z1) grid.data[at] = B.rockCool;

      // Trodden clay, patched with darker earth and set with flat stones, thickest where a path leaves the plaza.
      if (grid.data[at] === B.path) {
        const from = Math.hypot(x, z) - PLAZA_RADIUS;
        const stone = hash2(Math.floor(x + 0.5), Math.floor(z), 7);
        if (from < 5 ? stone > 0.45 + from * 0.07 : stone > 0.87) grid.data[at] = B.sandstone;
        else if (valueNoise2(x / 2.2, z / 2.2, SEED + 23) > 0.72) grid.data[at] = B.soil;
      }
    }
  return grid;
}
