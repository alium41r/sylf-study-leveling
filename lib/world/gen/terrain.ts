/**
 * A small toolkit for floating islands. Everything works in world metres. Shapes are decided on a world-aligned 0.5 m
 * lattice whatever the grid's cell size, so faces stay large and greedy meshing stays cheap.
 */
import { AIR, B } from "../blocks";
import type { IslandId, PropKind, PropPlacement, Rot, VoxelGrid } from "../contracts";
import { indexOf } from "../voxel/grid";
import { hash2, valueNoise2 } from "../voxel/noise";

const BLOCK = 0.5;

/** Positive inside, negative outside, roughly in metres from the outline. */
export type Falloff = (x: number, z: number) => number;

export interface IslandShape {
  inside: Falloff;
  /** Surface height in metres at a point. */
  height: (x: number, z: number) => number;
  /** How far the lowest roots hang below the datum, in metres. */
  depth: number;
  seed: number;
  layers?: {
    /** Heights above this keep their soil band down at this level, so terrace walls show soil rather than rock. */
    datum?: number;
    /** Thickness of the terracotta band in metres. */
    soil?: number;
  };
}

/** A rounded, notched outline: an ellipse whose edge wanders by `wobble` metres. */
export function blob(cx: number, cz: number, rx: number, rz: number, wobble: number, seed: number): Falloff {
  return (x, z) => {
    const dx = (x - cx) / rx;
    const dz = (z - cz) / rz;
    const edge = (1 - Math.sqrt(dx * dx + dz * dz)) * Math.min(rx, rz);
    return edge + (valueNoise2(x / 4.5, z / 4.5, seed) - 0.5) * 2 * wobble + (valueNoise2(x / 1.8, z / 1.8, seed + 1) - 0.5) * wobble;
  };
}

export const union = (...parts: Falloff[]): Falloff => (x, z) => {
  let best = -Infinity;
  for (const part of parts) best = Math.max(best, part(x, z));
  return best;
};

export const rectShape = (x0: number, z0: number, x1: number, z1: number): Falloff => (x, z) => Math.min(x - x0, x1 - x, z - z0, z1 - z);

/** Jittered cells: every point belongs to the nearest seed point, giving irregular but straight-edged patches. */
function cluster(x: number, z: number, size: number, seed: number): number {
  const gx = Math.floor(x / size);
  const gz = Math.floor(z / size);
  let best = Infinity;
  let id = 0;
  for (let j = gz - 1; j <= gz + 1; j++)
    for (let i = gx - 1; i <= gx + 1; i++) {
      const px = (i + 0.15 + hash2(i, j, seed) * 0.7) * size;
      const pz = (j + 0.15 + hash2(i, j, seed + 7) * 0.7) * size;
      const dist = Math.max(Math.abs(px - x), Math.abs(pz - z)) + (Math.abs(px - x) + Math.abs(pz - z)) * 0.25;
      if (dist < best) {
        best = dist;
        id = ((i + 512) * 1024 + (j + 512)) | 0;
      }
    }
  return id;
}

const roll = (id: number, seed: number): number => hash2(id % 1024, Math.floor(id / 1024), seed);
const half = (v: number): number => Math.round(v / BLOCK) * BLOCK;
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Writes one block into a span of world heights, in the cells of one grid column. */
function span(grid: VoxelGrid, ix: number, iz: number, bottom: number, top: number, block: number): void {
  const from = Math.max(0, Math.round((bottom - grid.origin.y) / grid.cell));
  const to = Math.min(grid.ny, Math.round((top - grid.origin.y) / grid.cell));
  for (let y = from; y < to; y++) grid.data[indexOf(grid, ix, y, iz)] = block;
}

/** Runs `visit` for every grid column, with the centre of the half metre lattice square that holds it. */
function eachColumn(grid: VoxelGrid, visit: (ix: number, iz: number, bx: number, bz: number) => void): void {
  for (let iz = 0; iz < grid.nz; iz++)
    for (let ix = 0; ix < grid.nx; ix++) {
      const bx = Math.floor((grid.origin.x + (ix + 0.5) * grid.cell) / BLOCK);
      const bz = Math.floor((grid.origin.z + (iz + 0.5) * grid.cell) / BLOCK);
      visit(ix, iz, bx, bz);
    }
}

interface Column { top: number; soilBottom: number; rockBottom: number; grass: number; hang: number; rock: number; low: number }

/** Grows a floating island into a grid: grass cap and fringe, terracotta columns, planes of rock and hanging roots. */
export function sculptIsland(grid: VoxelGrid, shape: IslandShape): void {
  const { inside, height, depth, seed } = shape;
  const datum = shape.layers?.datum ?? Infinity;
  const soil = shape.layers?.soil ?? 2.5;
  const bx0 = Math.floor(grid.origin.x / BLOCK) - 1;
  const bz0 = Math.floor(grid.origin.z / BLOCK) - 1;
  const bw = Math.ceil((grid.nx * grid.cell) / BLOCK) + 3;
  const bh = Math.ceil((grid.nz * grid.cell) / BLOCK) + 3;
  const edge = new Float32Array(bw * bh);
  const tops = new Float32Array(bw * bh).fill(-Infinity);
  let reach = 1;
  for (let j = 0; j < bh; j++)
    for (let i = 0; i < bw; i++) {
      const x = (bx0 + i + 0.5) * BLOCK;
      const z = (bz0 + j + 0.5) * BLOCK;
      const d = inside(x, z);
      edge[i + bw * j] = d;
      if (d <= 0) continue;
      tops[i + bw * j] = half(height(x, z));
      reach = Math.max(reach, d);
    }

  const columns = new Map<number, Column>();
  for (let j = 1; j < bh - 1; j++)
    for (let i = 1; i < bw - 1; i++) {
      const at = i + bw * j;
      const d = edge[at];
      if (d <= 0) continue;
      const bx = bx0 + i;
      const bz = bz0 + j;
      const x = (bx + 0.5) * BLOCK;
      const z = (bz + 0.5) * BLOCK;
      const top = tops[at];
      const step = cluster(x, z, 1.6, seed);
      const plane = cluster(x, z, 3.4, seed + 11);
      const base = Math.min(top, datum);
      const low = Math.min(tops[at - 1], tops[at + 1], tops[at - bw], tops[at + bw]);

      // The soil band ends in stepped vertical columns, and some of them stop short at the very edge.
      let soilBottom = base - soil - half((roll(step, seed + 2) - 0.5) * 1.2);
      if (d < 0.6 && roll(step, seed + 3) < 0.35) soilBottom += 1;

      // Below the soil the body tapers in, then each cluster drops a broad root of its own length.
      const inward = clamp01(d / Math.min(reach, 11));
      const room = Math.max(2, depth - soil);
      const body = room * 0.5 * inward ** 1.1 + 0.5 + roll(plane, seed + 4) * 1.5;
      const rootCluster = cluster(x, z, 2.6, seed + 5);
      const chance = roll(rootCluster, seed + 6);
      let root = room * 0.8 * chance ** 3 * (0.15 + 0.85 * inward);
      // Step the ends so a root finishes in a few blunt tiers.
      if (root > 1.5 && (cluster(x + 0.5, z, 2.6, seed + 5) !== rootCluster || cluster(x, z + 0.5, 2.6, seed + 5) !== rootCluster)) root -= 1 + Math.round(roll(step, seed + 8) * 2) * BLOCK;
      // Rock sits back from the soil by up to two metres, in broad facets.
      const inset = half(roll(cluster(x, z, 2.2, seed + 9), seed + 9) * 1.8);
      const rockBottom = d > inset ? half(Math.max(datum === Infinity ? base - depth : datum - depth, soilBottom - body - root)) : soilBottom;

      // The fringe hangs only where there is a face to hang down.
      const outside = low === -Infinity;
      const exposed = outside || top - low >= BLOCK;
      const teeth = hash2(bx, bz, seed + 12);
      const hang = !exposed ? 0 : teeth < 0.34 ? 0 : teeth < 0.74 ? 0.25 : teeth < 0.92 ? 0.5 : 0.75;
      const meadow = valueNoise2(x / 7, z / 7, seed + 13);
      columns.set(at, {
        top,
        soilBottom,
        rockBottom,
        grass: meadow > 0.62 ? B.grassLight : B.grass,
        hang: grid.cell >= BLOCK ? Math.round(hang / BLOCK) * BLOCK : hang,
        rock: roll(plane, seed + 14) > 0.56 ? B.rockCool : B.rock,
        low: base - depth * 0.62 + (roll(plane, seed + 15) - 0.5) * 3,
      });
    }

  eachColumn(grid, (ix, iz, bx, bz) => {
    const column = columns.get(bx - bx0 + bw * (bz - bz0));
    if (!column) return;
    const { top, soilBottom, rockBottom } = column;
    span(grid, ix, iz, rockBottom, soilBottom, column.rock);
    span(grid, ix, iz, rockBottom, Math.min(soilBottom, column.low), B.rockDark);
    span(grid, ix, iz, soilBottom, top - BLOCK, B.soil);
    span(grid, ix, iz, soilBottom, Math.min(top - BLOCK, soilBottom + 0.5), B.soilDark);
    span(grid, ix, iz, top - BLOCK - column.hang, top, column.grass);
  });
}

/** World height of the top of the highest solid cell at a point, or null over open air. */
export function surfaceAt(grid: VoxelGrid, x: number, z: number): number | null {
  const ix = Math.floor((x - grid.origin.x) / grid.cell);
  const iz = Math.floor((z - grid.origin.z) / grid.cell);
  if (ix < 0 || iz < 0 || ix >= grid.nx || iz >= grid.nz) return null;
  for (let y = grid.ny - 1; y >= 0; y--) if (grid.data[indexOf(grid, ix, y, iz)] !== AIR) return grid.origin.y + (y + 1) * grid.cell;
  return null;
}

/** Repaints the top half metre of the ground in one column. */
function repaint(grid: VoxelGrid, ix: number, iz: number, block: number): void {
  let y = grid.ny - 1;
  while (y >= 0 && grid.data[indexOf(grid, ix, y, iz)] === AIR) y--;
  const lowest = y - Math.round(BLOCK / grid.cell);
  for (; y >= 0 && y > lowest; y--) grid.data[indexOf(grid, ix, y, iz)] = block;
}

export function paintDisc(grid: VoxelGrid, x: number, z: number, radius: number, block: number, seed = 1): void {
  eachColumn(grid, (ix, iz, bx, bz) => {
    const dx = (bx + 0.5) * BLOCK - x;
    const dz = (bz + 0.5) * BLOCK - z;
    if (Math.hypot(dx, dz) <= radius + (hash2(bx, bz, seed) - 0.5) * 0.6) repaint(grid, ix, iz, block);
  });
}

/** A trodden path through the given points, with slightly ragged edges. */
export function paintPath(grid: VoxelGrid, points: readonly { x: number; z: number }[], width: number, block: number, seed = 1): void {
  eachColumn(grid, (ix, iz, bx, bz) => {
    const px = (bx + 0.5) * BLOCK;
    const pz = (bz + 0.5) * BLOCK;
    let near = Infinity;
    for (let n = 1; n < points.length; n++) {
      const a = points[n - 1];
      const b = points[n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = clamp01(((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz || 1));
      near = Math.min(near, Math.hypot(px - a.x - dx * t, pz - a.z - dz * t));
    }
    if (near <= width / 2 + (hash2(bx, bz, seed) - 0.55) * 0.8) repaint(grid, ix, iz, block);
  });
}

/** Raises a flat shelf to `y` wherever `inside` is positive, with soil faces and a grass fringe. */
export function terrace(grid: VoxelGrid, inside: Falloff, y: number, seed: number): void {
  eachColumn(grid, (ix, iz, bx, bz) => {
    const x = (bx + 0.5) * BLOCK;
    const z = (bz + 0.5) * BLOCK;
    if (inside(x, z) <= 0) return;
    const ground = surfaceAt(grid, grid.origin.x + (ix + 0.5) * grid.cell, grid.origin.z + (iz + 0.5) * grid.cell);
    if (ground === null || ground >= y) return;
    const exposed = inside(x - BLOCK, z) <= 0 || inside(x + BLOCK, z) <= 0 || inside(x, z - BLOCK) <= 0 || inside(x, z + BLOCK) <= 0;
    const teeth = hash2(bx, bz, seed);
    const hang = !exposed || teeth < 0.4 ? 0 : teeth < 0.8 ? 0.25 : 0.5;
    span(grid, ix, iz, ground - BLOCK, y - BLOCK, B.soil);
    span(grid, ix, iz, Math.max(ground - BLOCK, y - BLOCK - (grid.cell >= BLOCK ? Math.round(hang / BLOCK) * BLOCK : hang)), y, B.grass);
  });
}

/** Deterministic, evenly spread points that pass `accept`, for dressing real ground with props. */
export function scatter(seed: number, area: { x0: number; z0: number; x1: number; z1: number }, count: number, minGap: number, accept: (x: number, z: number) => boolean): { x: number; z: number }[] {
  const found: { x: number; z: number }[] = [];
  for (let n = 0; found.length < count && n < count * 40; n++) {
    const x = area.x0 + hash2(n, 0, seed) * (area.x1 - area.x0);
    const z = area.z0 + hash2(n, 1, seed) * (area.z1 - area.z0);
    if (found.every((p) => Math.hypot(p.x - x, p.z - z) >= minGap) && accept(x, z)) found.push({ x, z });
  }
  return found;
}

/** Collects an island's props with stable ids. Without a height, a prop stands on the ground of `grid`. */
export function dressing(island: IslandId, grid: VoxelGrid): { props: PropPlacement[]; add: (kind: PropKind, x: number, z: number, rot?: Rot, y?: number) => void } {
  const props: PropPlacement[] = [];
  return {
    props,
    add(kind, x, z, rot = 0, y) {
      const ground = y ?? surfaceAt(grid, x, z);
      if (ground !== null) props.push({ id: `${island}-${kind}-${props.length}`, kind, x, y: ground, z, rot });
    },
  };
}
