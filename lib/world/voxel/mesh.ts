/**
 * Turns cells into triangles: greedy quads with ambient occlusion baked into the corners.
 * Colour stays flat per block so faces can merge; the material adds the per-cell variation.
 */
import { BLOCKS } from "../blocks";
import type { VoxelGrid } from "../contracts";

export interface MeshData {
  /** Metres, relative to the grid's origin. */
  position: Float32Array;
  normal: Int8Array;
  /** sRGB. */
  color: Uint8Array;
  /** Per vertex: occlusion (255 is open), grain, glow (0 or 255), sway (0 or 255). */
  shade: Uint8Array;
  index: Uint32Array;
}

export const CHUNK = 32;

/** Occlusion levels 0 (tucked in a corner) to 3 (open), on a soft curve. */
const AO_BYTES = [140, 184, 222, 255] as const;

const RED = new Uint8Array(256);
const GREEN = new Uint8Array(256);
const BLUE = new Uint8Array(256);
const GRAIN = new Uint8Array(256);
const GLOW = new Uint8Array(256);
const SWAY = new Uint8Array(256);
for (let id = 1; id < 256; id++) {
  const def = BLOCKS[id];
  const color = def?.color ?? 0xff00ff;
  RED[id] = color >> 16;
  GREEN[id] = (color >> 8) & 255;
  BLUE[id] = color & 255;
  GRAIN[id] = Math.round((def?.grain ?? 0.35) * 255);
  GLOW[id] = def?.glow ? 255 : 0;
  SWAY[id] = (id >= 64 && id <= 71) || (id >= 73 && id <= 75) ? 255 : 0;
}

/* Scratch buffers, grown as needed and reused, so meshing makes no garbage per face. */
let capacity = 0;
let positions = new Float32Array(0);
let normals = new Int8Array(0);
let colors = new Uint8Array(0);
let shades = new Uint8Array(0);
let indices = new Uint32Array(0);
let padded = new Uint8Array(0);
let mask = new Int32Array(0);

function grow(): void {
  const next = Math.max(4096, capacity * 2);
  const p = new Float32Array(next * 3);
  p.set(positions);
  positions = p;
  const n = new Int8Array(next * 3);
  n.set(normals);
  normals = n;
  const c = new Uint8Array(next * 3);
  c.set(colors);
  colors = c;
  const s = new Uint8Array(next * 4);
  s.set(shades);
  shades = s;
  const i = new Uint32Array((next / 4) * 6);
  i.set(indices);
  indices = i;
  capacity = next;
}

const corner = new Float64Array(12); // four corners, xyz
const cornerAo = new Uint8Array(4);

/** Meshes the cells from (x0,y0,z0) up to but not including (x1,y1,z1). Cells outside the region still hide faces. */
export function meshRegion(grid: VoxelGrid, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): MeshData | null {
  const { nx, ny, nz, data, cell } = grid;
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  z0 = Math.max(0, z0);
  x1 = Math.min(nx, x1);
  y1 = Math.min(ny, y1);
  z1 = Math.min(nz, z1);
  const sx = x1 - x0;
  const sy = y1 - y0;
  const sz = z1 - z0;
  if (sx <= 0 || sy <= 0 || sz <= 0) return null;

  // Copy the region with a one cell rim, so neighbour lookups need no bounds checks.
  const px = sx + 2;
  const pz = sz + 2;
  const layer = px * pz;
  const total = layer * (sy + 2);
  if (padded.length < total) padded = new Uint8Array(total);
  else padded.fill(0, 0, total);
  let filled = 0;
  const fromX = Math.max(0, x0 - 1);
  const toX = Math.min(nx, x1 + 1);
  for (let y = Math.max(0, y0 - 1); y < Math.min(ny, y1 + 1); y++) {
    for (let z = Math.max(0, z0 - 1); z < Math.min(nz, z1 + 1); z++) {
      const source = nx * (z + nz * y);
      const target = px * (z - z0 + 1 + pz * (y - y0 + 1)) - x0 + 1;
      const inside = y >= y0 && y < y1 && z >= z0 && z < z1;
      for (let x = fromX; x < toX; x++) {
        const block = data[source + x];
        padded[target + x] = block;
        if (inside && block !== 0 && x >= x0 && x < x1) filled++;
      }
    }
  }
  if (filled === 0) return null;

  const size = [sx, sy, sz];
  const start = [x0, y0, z0];
  const stride = [1, layer, px];
  const first = 1 + px + layer;
  const cells = padded;
  let vertices = 0;
  let count = 0;

  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const du = size[u];
    const dv = size[v];
    const su = stride[u];
    const sv = stride[v];
    if (mask.length < du * dv) mask = new Int32Array(du * dv);
    for (let side = 1; side >= -1; side -= 2) {
      const out = side * stride[d];
      for (let slice = 0; slice < size[d]; slice++) {
        const base = first + slice * stride[d];
        let faces = 0;
        for (let j = 0, m = 0; j < dv; j++) {
          let c = base + j * sv;
          for (let i = 0; i < du; i++, m++, c += su) {
            const block = cells[c];
            const p = c + out;
            if (block === 0 || cells[p] !== 0) {
              mask[m] = 0;
              continue;
            }
            const left = cells[p - su] === 0 ? 0 : 1;
            const right = cells[p + su] === 0 ? 0 : 1;
            const down = cells[p - sv] === 0 ? 0 : 1;
            const up = cells[p + sv] === 0 ? 0 : 1;
            const a00 = left && down ? 0 : 3 - left - down - (cells[p - su - sv] === 0 ? 0 : 1);
            const a10 = right && down ? 0 : 3 - right - down - (cells[p + su - sv] === 0 ? 0 : 1);
            const a11 = right && up ? 0 : 3 - right - up - (cells[p + su + sv] === 0 ? 0 : 1);
            const a01 = left && up ? 0 : 3 - left - up - (cells[p - su + sv] === 0 ? 0 : 1);
            mask[m] = block | (a00 << 8) | (a10 << 10) | (a11 << 12) | (a01 << 14);
            faces++;
          }
        }
        if (faces === 0) continue;

        const plane = (start[d] + slice + (side > 0 ? 1 : 0)) * cell;
        for (let j = 0; j < dv; j++) {
          for (let i = 0; i < du; ) {
            const m = i + j * du;
            const key = mask[m];
            if (key === 0) {
              i++;
              continue;
            }
            let w = 1;
            while (i + w < du && mask[m + w] === key) w++;
            let h = 1;
            tall: while (j + h < dv) {
              for (let k = 0; k < w; k++) if (mask[m + k + h * du] !== key) break tall;
              h++;
            }
            for (let row = 0; row < h; row++) mask.fill(0, m + row * du, m + row * du + w);

            if (vertices + 4 > capacity) grow();
            const block = key & 255;
            const lowU = (start[u] + i) * cell;
            const highU = (start[u] + i + w) * cell;
            const lowV = (start[v] + j) * cell;
            const highV = (start[v] + j + h) * cell;
            // Counter-clockwise seen from outside: (low,low) (high,low) (high,high) (low,high), reversed for back faces.
            for (let q = 0; q < 4; q++) {
              const around = side > 0 ? q : (4 - q) & 3;
              corner[q * 3 + d] = plane;
              corner[q * 3 + u] = around === 1 || around === 2 ? highU : lowU;
              corner[q * 3 + v] = around >= 2 ? highV : lowV;
              cornerAo[q] = AO_BYTES[(key >> (8 + around * 2)) & 3];
            }
            for (let q = 0; q < 4; q++) {
              const at = (vertices + q) * 3;
              positions[at] = corner[q * 3];
              positions[at + 1] = corner[q * 3 + 1];
              positions[at + 2] = corner[q * 3 + 2];
              normals[at] = d === 0 ? side * 127 : 0;
              normals[at + 1] = d === 1 ? side * 127 : 0;
              normals[at + 2] = d === 2 ? side * 127 : 0;
              colors[at] = RED[block];
              colors[at + 1] = GREEN[block];
              colors[at + 2] = BLUE[block];
              const s = (vertices + q) * 4;
              shades[s] = cornerAo[q];
              shades[s + 1] = GRAIN[block];
              shades[s + 2] = GLOW[block];
              shades[s + 3] = SWAY[block];
            }
            // Split along the brighter diagonal, so one dark corner stays in its own triangle.
            const turn = cornerAo[1] + cornerAo[3] > cornerAo[0] + cornerAo[2] ? 1 : 0;
            indices[count++] = vertices + turn;
            indices[count++] = vertices + turn + 1;
            indices[count++] = vertices + turn + 2;
            indices[count++] = vertices + turn;
            indices[count++] = vertices + turn + 2;
            indices[count++] = vertices + ((turn + 3) & 3);
            vertices += 4;
            i += w;
          }
        }
      }
    }
  }
  if (vertices === 0) return null;
  return {
    position: positions.slice(0, vertices * 3),
    normal: normals.slice(0, vertices * 3),
    color: colors.slice(0, vertices * 3),
    shade: shades.slice(0, vertices * 4),
    index: indices.slice(0, count),
  };
}

export function meshGrid(grid: VoxelGrid): MeshData | null {
  return meshRegion(grid, 0, 0, 0, grid.nx, grid.ny, grid.nz);
}
