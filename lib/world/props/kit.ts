/**
 * The small sculpting kit the props are modelled with. Coordinates are cells measured from the prop's foot: x and z are
 * centred on it, y counts up from the ground, and boxes exclude their far edge. A prop's front faces +z.
 */
import { AIR } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { blockAt, createGrid, fillBox, setBlock } from "../voxel/grid";

export interface Sculpt { grid: VoxelGrid; hx: number; hz: number; low: number }

/** A blank block of clay reaching `hx` and `hz` cells either side of the foot, from `low` up to `high`. */
export function sculpt(id: string, cell: number, hx: number, high: number, hz = hx, low = 0): Sculpt {
  return { grid: createGrid(id, cell, { x: -hx * cell, y: low * cell, z: -hz * cell }, hx * 2, high - low, hz * 2), hx, hz, low };
}

export function box(s: Sculpt, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number): void {
  if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
  fillBox(s.grid, x0 + s.hx, y0 - s.low, z0 + s.hz, x1 - 1 + s.hx, y1 - 1 - s.low, z1 - 1 + s.hz, block);
}

export const put = (s: Sculpt, x: number, y: number, z: number, block: number): void => setBlock(s.grid, x + s.hx, y - s.low, z + s.hz, block);
export const peek = (s: Sculpt, x: number, y: number, z: number): number => blockAt(s.grid, x + s.hx, y - s.low, z + s.hz);

/** The same box in all four mirror images about the foot. */
export function quad(s: Sculpt, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number): void {
  box(s, x0, y0, z0, x1, y1, z1, block);
  box(s, -x1, y0, z0, -x0, y1, z1, block);
  box(s, x0, y0, -z1, x1, y1, -z0, block);
  box(s, -x1, y0, -z1, -x0, y1, -z0, block);
}

/** A repeatable 0 to 1 value for any few integers. */
export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A flat slab whose outline is a squared-off ellipse: `power` 2 is round, higher is boxier. */
export function disc(s: Sculpt, cx: number, cz: number, rx: number, rz: number, y0: number, y1: number, block: number, power = 2.4): void {
  for (let z = Math.floor(cz - rz); z < Math.ceil(cz + rz); z++)
    for (let x = Math.floor(cx - rx); x < Math.ceil(cx + rx); x++)
      if (Math.abs((x + 0.5 - cx) / rx) ** power + Math.abs((z + 0.5 - cz) / rz) ** power <= 1) box(s, x, y0, z, x + 1, y1, z + 1, block);
}

/** A stepped bar from one point to another, `w0` cells thick at the start and `w1` at the end. */
export function limb(s: Sculpt, from: readonly [number, number, number], to: readonly [number, number, number], w0: number, w1: number, block: number): void {
  const steps = Math.ceil(Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]), Math.abs(to[2] - from[2])));
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    const w = Math.max(1, Math.round(w0 + (w1 - w0) * t));
    const at = (axis: 0 | 1 | 2) => Math.round(from[axis] + (to[axis] - from[axis]) * t - w / 2);
    const x = at(0), y = at(1), z = at(2);
    box(s, x, y, z, x + w, y + w, z + w, block);
  }
}

export interface Blob { x: number; y: number; z: number; rx: number; ry: number; rz: number }
/** `crown` is how high up a mass the top colour starts, from -1 at its underside to 1 at its peak. */
export interface Leaves { top: number; mid: number; low: number; crown?: number }

/**
 * A foliage mass built in terraces `q` cells high and wide. Every terrace pushes a few sides out or pulls them in, which
 * gives the crisp stepped ledges of the art sheets instead of a smooth ball. Cells already filled are kept.
 */
export function mass(s: Sculpt, blob: Blob, leaves: Leaves, seed: number, q = 2, ragged = 0.2): void {
  const { x: cx, y: cy, z: cz, rx, ry, rz } = blob;
  for (let yl = Math.floor((cy - ry) / q); yl * q < cy + ry; yl++) {
    const t = ((yl + 0.5) * q - cy) / ry;
    if (Math.abs(t) >= 1) continue;
    const shrink = (1 - Math.abs(t) ** 2.2) ** (1 / 2.2);
    const block = t > (leaves.crown ?? 0.45) ? leaves.top : t < -0.55 ? leaves.low : leaves.mid;
    for (let zl = Math.floor((cz - rz * 1.3) / q); zl * q < cz + rz * 1.3; zl++)
      for (let xl = Math.floor((cx - rx * 1.3) / q); xl * q < cx + rx * 1.3; xl++) {
        const dx = ((xl + 0.5) * q - cx) / (rx * shrink);
        const dz = ((zl + 0.5) * q - cz) / (rz * shrink);
        const sector = Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * 11);
        const reach = 1 + (hash(seed, sector, yl) - 0.5) * ragged * 2;
        if (Math.abs(dx) ** 2.3 + Math.abs(dz) ** 2.3 > reach ** 2.3) continue;
        for (let y = yl * q; y < (yl + 1) * q; y++)
          for (let z = zl * q; z < (zl + 1) * q; z++)
            for (let x = xl * q; x < (xl + 1) * q; x++) if (peek(s, x, y, z) === AIR) put(s, x, y, z, block);
      }
  }
}

/** Fills air that nothing outside can see, so it never costs triangles. */
function seal(grid: VoxelGrid): void {
  const { nx, ny, nz, data } = grid;
  const open = new Uint8Array(data.length);
  const queue: number[] = [];
  const visit = (x: number, y: number, z: number) => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return;
    const i = x + nx * (z + nz * y);
    if (open[i] || data[i] !== AIR) return;
    open[i] = 1;
    queue.push(i);
  };
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) if (x === 0 || z === 0 || y === 0 || x === nx - 1 || y === ny - 1 || z === nz - 1) visit(x, y, z);
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % nx, z = Math.floor(i / nx) % nz, y = Math.floor(i / (nx * nz));
    visit(x - 1, y, z); visit(x + 1, y, z); visit(x, y - 1, z); visit(x, y + 1, z); visit(x, y, z - 1); visit(x, y, z + 1);
  }
  for (let i = 0; i < data.length; i++) if (data[i] === AIR && !open[i]) data[i] = data[i - 1] || data[i - nx];
}

/** Trims the empty margin, keeping x and z centred on the foot. */
export function finish(s: Sculpt): VoxelGrid {
  const g = s.grid;
  seal(g);
  let reachX = 0, reachZ = 0, low = g.ny, high = 0;
  for (let y = 0; y < g.ny; y++)
    for (let z = 0; z < g.nz; z++)
      for (let x = 0; x < g.nx; x++) {
        if (blockAt(g, x, y, z) === AIR) continue;
        reachX = Math.max(reachX, s.hx - x, x + 1 - s.hx);
        reachZ = Math.max(reachZ, s.hz - z, z + 1 - s.hz);
        low = Math.min(low, y);
        high = Math.max(high, y + 1);
      }
  const out = createGrid(g.id, g.cell, { x: -reachX * g.cell, y: g.origin.y + low * g.cell, z: -reachZ * g.cell }, reachX * 2, high - low, reachZ * 2);
  for (let y = 0; y < out.ny; y++)
    for (let z = 0; z < out.nz; z++)
      for (let x = 0; x < out.nx; x++) setBlock(out, x, y, z, blockAt(g, x + s.hx - reachX, y + low, z + s.hz - reachZ));
  return out;
}
