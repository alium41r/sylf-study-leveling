/** Turning and pasting boxes of cells: pieces, blueprints and copies all go through here. */
import type { CellChange, Rot, VoxelGrid } from "../contracts";

export interface CellBox {
  nx: number;
  ny: number;
  nz: number;
  data: Uint8Array;
}

/** Quarter turns counter-clockwise seen from above, the same sense as three.js rotation.y. */
export function rotateCells(nx: number, ny: number, nz: number, data: Uint8Array, rot: Rot): { nx: number; nz: number; data: Uint8Array } {
  const turnedX = rot % 2 ? nz : nx;
  const turnedZ = rot % 2 ? nx : nz;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < ny; y++) {
    for (let z = 0; z < nz; z++) {
      for (let x = 0; x < nx; x++) {
        const tx = rot === 0 ? x : rot === 1 ? z : rot === 2 ? nx - 1 - x : nz - 1 - z;
        const tz = rot === 0 ? z : rot === 1 ? nx - 1 - x : rot === 2 ? nz - 1 - z : x;
        out[tx + turnedX * (tz + turnedZ * y)] = data[x + nx * (z + nz * y)];
      }
    }
  }
  return { nx: turnedX, nz: turnedZ, data: out };
}

/**
 * Pastes `source` into `target` with its minimum corner at cell (cx,cy,cz), and returns what changed so it can be undone.
 * Cells falling outside the target are dropped. With `skipAir`, empty source cells leave the target alone.
 */
export function stamp(target: VoxelGrid, source: CellBox, cx: number, cy: number, cz: number, options: { skipAir?: boolean } = {}): CellChange[] {
  const changes: CellChange[] = [];
  for (let y = Math.max(0, -cy); y < Math.min(source.ny, target.ny - cy); y++) {
    for (let z = Math.max(0, -cz); z < Math.min(source.nz, target.nz - cz); z++) {
      for (let x = Math.max(0, -cx); x < Math.min(source.nx, target.nx - cx); x++) {
        const to = source.data[x + source.nx * (z + source.nz * y)];
        if (to === 0 && options.skipAir) continue;
        const i = x + cx + target.nx * (z + cz + target.nz * (y + cy));
        const from = target.data[i];
        if (from === to) continue;
        target.data[i] = to;
        changes.push({ i, from, to });
      }
    }
  }
  return changes;
}
