import { AIR } from "../blocks";
import type { Vec3, VoxelGrid } from "../contracts";

/** The one way to make a grid. `data` may be passed in to wrap cells that already exist. */
export function createGrid(id: string, cell: number, origin: Vec3, nx: number, ny: number, nz: number, data?: Uint8Array): VoxelGrid {
  if (data && data.length !== nx * ny * nz) throw new Error(`Grid ${id}: ${data.length} cells for ${nx} x ${ny} x ${nz}`);
  return { id, cell, origin: { ...origin }, nx, ny, nz, data: data ?? new Uint8Array(nx * ny * nz) };
}

export const indexOf = (grid: VoxelGrid, x: number, y: number, z: number): number => x + grid.nx * (z + grid.nz * y);

export function inGrid(grid: VoxelGrid, x: number, y: number, z: number): boolean {
  return x >= 0 && y >= 0 && z >= 0 && x < grid.nx && y < grid.ny && z < grid.nz;
}

export function blockAt(grid: VoxelGrid, x: number, y: number, z: number): number {
  return inGrid(grid, x, y, z) ? grid.data[indexOf(grid, x, y, z)] : AIR;
}

/** Writes a cell, ignoring anything outside the grid. */
export function setBlock(grid: VoxelGrid, x: number, y: number, z: number, block: number): void {
  if (inGrid(grid, x, y, z)) grid.data[indexOf(grid, x, y, z)] = block;
}

/** Fills an inclusive box of cells, clipped to the grid. */
export function fillBox(grid: VoxelGrid, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number): void {
  for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(grid.ny - 1, Math.max(y0, y1)); y++)
    for (let z = Math.max(0, Math.min(z0, z1)); z <= Math.min(grid.nz - 1, Math.max(z0, z1)); z++)
      for (let x = Math.max(0, Math.min(x0, x1)); x <= Math.min(grid.nx - 1, Math.max(x0, x1)); x++) grid.data[indexOf(grid, x, y, z)] = block;
}

/** The cell holding a world position. It may lie outside the grid. */
export function cellOf(grid: VoxelGrid, point: Vec3): Vec3 {
  return { x: Math.floor((point.x - grid.origin.x) / grid.cell), y: Math.floor((point.y - grid.origin.y) / grid.cell), z: Math.floor((point.z - grid.origin.z) / grid.cell) };
}

export function cloneGrid(grid: VoxelGrid): VoxelGrid {
  return { ...grid, origin: { ...grid.origin }, data: grid.data.slice() };
}
