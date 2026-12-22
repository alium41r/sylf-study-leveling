/** Voxel grids as culled chunk meshes, built a few at a time and rebuilt only where something changed. */
import * as THREE from "three";
import type { VoxelGrid } from "../contracts";
import { createVoxelMaterial, toGeometry } from "../render/material";
import { meshRegion } from "../voxel/mesh";

/** Larger pieces for islands that never change: fewer draw calls. */
export const STATIC_CHUNK = 64;

/** The number of chunks along each axis. */
export const chunkCounts = (grid: VoxelGrid, size: number): [number, number, number] => [Math.ceil(grid.nx / size), Math.ceil(grid.ny / size), Math.ceil(grid.nz / size)];

/**
 * Adds to `into` every chunk whose mesh can change when this cell does. A cell on a border also shows in its neighbours,
 * through hidden faces and the occlusion baked into corners, diagonals included.
 */
export function dirtyChunks(grid: VoxelGrid, size: number, index: number, into: Set<number>): void {
  const { nx, nz, ny } = grid;
  const x = index % nx;
  const z = Math.floor(index / nx) % nz;
  const y = Math.floor(index / (nx * nz));
  const [cx, cy, cz] = chunkCounts(grid, size);
  const from = (v: number): number => Math.max(0, Math.floor((v - 1) / size));
  const to = (v: number, side: number): number => Math.floor(Math.min(side - 1, v + 1) / size);
  for (let j = from(y); j <= to(y, ny); j++)
    for (let k = from(z); k <= to(z, nz); k++) for (let i = from(x); i <= to(x, nx); i++) if (i < cx && j < cy && k < cz) into.add(i + cx * (k + cz * j));
}

interface Entry { grid: VoxelGrid; size: number; meshes: Map<number, THREE.Mesh>; dirty: Set<number> }

interface ChunkRenderer {
  /** Registers a grid with every chunk that holds something waiting to be built. */
  add(grid: VoxelGrid, size: number): void;
  remove(grid: VoxelGrid): void;
  markCells(grid: VoxelGrid, indexes: Iterable<number>): void;
  markAll(grid: VoxelGrid): void;
  /** Builds waiting chunks until the budget is spent, nearest to `near` first. Returns how many are still waiting. */
  process(budgetMs: number, near: THREE.Vector3): number;
  readonly pending: number;
  dispose(): void;
}

export function createChunkRenderer(scene: THREE.Scene): ChunkRenderer {
  const entries = new Map<VoxelGrid, Entry>();
  let pending = 0;

  const occupied = (entry: Entry): void => {
    const { grid, size, dirty } = entry;
    const [cx, cy, cz] = chunkCounts(grid, size);
    const { nx, nz, data } = grid;
    for (let i = 0; i < data.length; i++) {
      if (!data[i]) continue;
      const x = i % nx;
      const z = Math.floor(i / nx) % nz;
      const y = Math.floor(i / (nx * nz));
      const key = Math.floor(x / size) + cx * (Math.floor(z / size) + cz * Math.min(cy - 1, Math.floor(y / size)));
      dirty.add(key);
    }
  };

  const drop = (entry: Entry, key: number): void => {
    const mesh = entry.meshes.get(key);
    if (!mesh) return;
    scene.remove(mesh);
    mesh.geometry.dispose();
    entry.meshes.delete(key);
  };

  const build = (entry: Entry, key: number): void => {
    const { grid, size } = entry;
    const [cx, , cz] = chunkCounts(grid, size);
    const x = (key % cx) * size;
    const z = (Math.floor(key / cx) % cz) * size;
    const y = Math.floor(key / (cx * cz)) * size;
    const data = meshRegion(grid, x, y, z, Math.min(grid.nx, x + size), Math.min(grid.ny, y + size), Math.min(grid.nz, z + size));
    if (!data) return drop(entry, key);
    const geometry = toGeometry(data);
    let mesh = entry.meshes.get(key);
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      return;
    }
    mesh = new THREE.Mesh(geometry, createVoxelMaterial({ cell: grid.cell }));
    mesh.position.set(grid.origin.x, grid.origin.y, grid.origin.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    entry.meshes.set(key, mesh);
  };

  const count = (): void => {
    pending = 0;
    for (const entry of entries.values()) pending += entry.dirty.size;
  };

  /** Squared distance from a chunk's middle to a point. */
  const distance = (entry: Entry, key: number, near: THREE.Vector3): number => {
    const { grid, size } = entry;
    const [cx, , cz] = chunkCounts(grid, size);
    const span = size * grid.cell;
    const x = grid.origin.x + ((key % cx) + 0.5) * span - near.x;
    const z = grid.origin.z + ((Math.floor(key / cx) % cz) + 0.5) * span - near.z;
    const y = grid.origin.y + (Math.floor(key / (cx * cz)) + 0.5) * span - near.y;
    return x * x + y * y + z * z;
  };

  return {
    add(grid, size) {
      const entry: Entry = { grid, size, meshes: new Map(), dirty: new Set() };
      entries.set(grid, entry);
      occupied(entry);
      count();
    },
    remove(grid) {
      const entry = entries.get(grid);
      if (!entry) return;
      for (const key of [...entry.meshes.keys()]) drop(entry, key);
      entries.delete(grid);
      count();
    },
    markCells(grid, indexes) {
      const entry = entries.get(grid);
      if (!entry) return;
      for (const index of indexes) dirtyChunks(grid, entry.size, index, entry.dirty);
      count();
    },
    markAll(grid) {
      const entry = entries.get(grid);
      if (!entry) return;
      for (const key of entry.meshes.keys()) entry.dirty.add(key);
      occupied(entry);
      count();
    },
    process(budgetMs, near) {
      if (!pending) return 0;
      const start = performance.now();
      do {
        let best: Entry | null = null;
        let bestKey = 0;
        let bestDistance = Infinity;
        for (const entry of entries.values()) {
          for (const key of entry.dirty) {
            const d = distance(entry, key, near);
            if (d < bestDistance) {
              best = entry;
              bestKey = key;
              bestDistance = d;
            }
          }
        }
        if (!best) break;
        best.dirty.delete(bestKey);
        pending--;
        build(best, bestKey);
      } while (pending && performance.now() - start < budgetMs);
      return pending;
    },
    get pending() {
      return pending;
    },
    dispose() {
      for (const entry of entries.values()) for (const key of [...entry.meshes.keys()]) drop(entry, key);
      entries.clear();
      pending = 0;
    },
  };
}
