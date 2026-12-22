/**
 * Making an island and its meshes: pure work, so a worker can do it as well as the page. Nothing here may touch the DOM
 * or three.js.
 */
import type { IslandBuild, IslandId, VoxelGrid } from "../contracts";
import { buildDawnreach } from "../gen/dawnreach";
import { buildHome } from "../gen/home";
import { buildLibrary } from "../gen/library";
import { buildMarket } from "../gen/market";
import { drawMap, type IslandPicture } from "../ui/topdown";
import { CHUNK, meshRegion, type MeshData } from "../voxel/mesh";

/** Larger pieces for islands that never change: fewer draw calls. */
const STATIC_CHUNK = 64;
const GENERATORS: Record<IslandId, () => IslandBuild> = { dawnreach: buildDawnreach, home: buildHome, library: buildLibrary, market: buildMarket };

/** Home is edited, so it keeps small chunks. */
export const chunkSize = (id: IslandId): number => (id === "home" ? CHUNK : STATIC_CHUNK);

export const generateIsland = (id: IslandId): IslandBuild => GENERATORS[id]();

/** The number of chunks along each axis. */
export const chunkCounts = (grid: VoxelGrid, size: number): [number, number, number] => [Math.ceil(grid.nx / size), Math.ceil(grid.ny / size), Math.ceil(grid.nz / size)];

export function meshChunk(grid: VoxelGrid, size: number, key: number): MeshData | null {
  const [cx, , cz] = chunkCounts(grid, size);
  const x = (key % cx) * size;
  const z = (Math.floor(key / cx) % cz) * size;
  const y = Math.floor(key / (cx * cz)) * size;
  return meshRegion(grid, x, y, z, Math.min(grid.nx, x + size), Math.min(grid.ny, y + size), Math.min(grid.nz, z + size));
}

export type ChunkMeshes = [key: number, data: MeshData][];

export interface MadeIsland {
  build: IslandBuild;
  /** One list for each grid, when the meshing was done along with the generating. */
  meshes: ChunkMeshes[] | null;
  /** The map of an island that never changes, painted along the way. */
  map?: IslandPicture;
}

export function meshIsland(id: IslandId): MadeIsland & { meshes: ChunkMeshes[] } {
  const build = generateIsland(id);
  const size = chunkSize(id);
  const meshes = build.grids.map((grid) => {
    const [cx, cy, cz] = chunkCounts(grid, size);
    const list: ChunkMeshes = [];
    for (let key = 0; key < cx * cy * cz; key++) {
      const data = meshChunk(grid, size, key);
      if (data) list.push([key, data]);
    }
    return list;
  });
  return { build, meshes, map: id === "home" ? undefined : drawMap(build) };
}
