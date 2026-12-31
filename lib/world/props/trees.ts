/** Trees. Cells are 0.25 m, so a canopy terrace of two cells is half a metre. */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { type Blob, box, disc, finish, hash, type Leaves, limb, mass, sculpt, type Sculpt } from "./kit";

const CELL = 0.25;
const BLOSSOM: Leaves = { top: B.sakuraLight, mid: B.sakura, low: B.sakuraDark, crown: 0.55 };
const PALE: Leaves = { top: B.sakura, mid: B.sakura, low: B.sakuraDark };
// Only foliage blocks move in the wind, so a crown must not mix in ground colours.
const GREEN: Leaves = { top: B.leaf, mid: B.leaf, low: B.leafDark };
const SUN: Leaves = { top: B.goldLight, mid: B.gold, low: B.amber, crown: 0.15 };

/** A warm brown trunk on a stepped flare, forking into the canopy. */
function trunk(s: Sculpt, height: number, width: number, forks: readonly (readonly [number, number, number])[]): void {
  const h = width / 2;
  disc(s, 0, 0, h, h, 0, height, B.soilDark, 6);
  // Two steps of buttress on each side, set off centre so the foot is not a cross.
  const step = width > 2 ? 2 : 1;
  for (const [out, y1] of [[h + step, 2], [h + step * 2, 1]] as const) {
    box(s, -out, 0, -step, 0, y1, 0, B.soilDark);
    box(s, 0, 0, 0, out, y1, step, B.soilDark);
    box(s, -step, 0, 0, 0, y1, out, B.soilDark);
    box(s, 0, 0, -out, step, y1, 0, B.soilDark);
  }
  box(s, -h - 1, 0, -h, h, 1, h + 1, B.soilDark);
  for (const fork of forks) limb(s, [0, height - 3, 0], fork, Math.max(2, width - 2), 2, B.soilDark);
}

function crown(s: Sculpt, blobs: readonly Blob[], leaves: Leaves, seed: number): void {
  blobs.forEach((blob, i) => mass(s, blob, leaves, seed + i));
}

export function cherryLarge(): VoxelGrid {
  const s = sculpt("cherry-large", CELL, 22, 36);
  trunk(s, 14, 6, [[-7, 15, 3], [4, 20, -1]]);
  crown(s, [
    { x: 2, y: 21.5, z: -1, rx: 10, ry: 8.6, rz: 9 },
    { x: -7, y: 16, z: 3, rx: 6.8, ry: 5.2, rz: 6.4 },
    { x: 7, y: 17.5, z: 2, rx: 5.8, ry: 4.4, rz: 6 },
    { x: 0, y: 28, z: -1, rx: 5.6, ry: 3.2, rz: 5.6 },
  ], BLOSSOM, 11);
  return finish(s);
}

export function cherrySmall(): VoxelGrid {
  const s = sculpt("cherry-small", CELL, 16, 28);
  trunk(s, 10, 2, [[-4, 11, 1], [2, 13, 0]]);
  crown(s, [
    { x: 1, y: 15, z: 0, rx: 6.6, ry: 5.8, rz: 7.4 },
    { x: -4.5, y: 11.5, z: 1, rx: 4.6, ry: 3.6, rz: 5 },
    { x: 1, y: 19.5, z: 0, rx: 4, ry: 2.6, rz: 4.6 },
  ], PALE, 23);
  return finish(s);
}

export function treeRound(): VoxelGrid {
  const s = sculpt("tree-round", CELL, 16, 28);
  trunk(s, 10, 2, [[3, 12, 1]]);
  crown(s, [
    { x: 0, y: 14.5, z: 0, rx: 7.2, ry: 6.2, rz: 6.8 },
    { x: 4, y: 11.5, z: 2, rx: 4.4, ry: 3.4, rz: 4.4 },
    { x: -1, y: 19.5, z: -1, rx: 4.4, ry: 2.6, rz: 4.4 },
  ], GREEN, 37);
  return finish(s);
}

export function treeTall(): VoxelGrid {
  const s = sculpt("tree-tall", CELL, 16, 34);
  trunk(s, 11, 2, [[-2, 14, 1]]);
  crown(s, [
    { x: 0, y: 15, z: 0, rx: 7, ry: 5.2, rz: 6.8 },
    { x: 1, y: 21, z: 0, rx: 6.2, ry: 5.4, rz: 6 },
    { x: 0, y: 26.5, z: -0.5, rx: 4.4, ry: 3, rz: 4.4 },
  ], GREEN, 53);
  return finish(s);
}

/** Roots step down and out from the trunk, each ending in a low toe. */
function roots(s: Sculpt): void {
  const list: readonly (readonly [number, number, number])[] = [
    // angle, reach, width
    [0.15, 15, 4], [1.05, 12, 3], [1.85, 14, 4], [2.75, 13, 3], [3.55, 15, 4], [4.45, 11, 3], [5.35, 14, 4],
  ];
  list.forEach(([angle, reach, width], n) => {
    for (let d = 3; d <= reach; d++) {
      const t = (d - 3) / (reach - 3);
      const bend = (hash(n, Math.floor(d / 4), 5) - 0.5) * 0.3;
      const cx = Math.round(Math.cos(angle + bend) * d);
      const cz = Math.round(Math.sin(angle + bend) * d);
      const w = Math.max(2, Math.round(width * (1 - t * 0.45)));
      const top = Math.max(1, Math.round(9 * (1 - t) ** 1.7));
      const h = w >> 1;
      box(s, cx - h, -2, cz - h, cx - h + w, top, cz - h + w, B.goldwood);
    }
  });
}

/** Terraced cross-sections that lean and turn as they climb, with raised ribs spiralling round them. */
function bole(s: Sculpt, top: number): void {
  for (let y = 0; y < top; y += 2) {
    const t = y / top;
    const r = 6.6 - 3.1 * Math.min(1, t * 1.5) + Math.max(0, t - 0.75) * 5;
    const cx = Math.sin(y * 0.24) * 2;
    const cz = Math.cos(y * 0.19) * 1.5 - 1.5;
    disc(s, cx, cz, r, r, y, y + 2, B.goldwood, 3);
    for (let rib = 0; rib < 4; rib++) {
      const a = rib * (Math.PI / 2) + y * 0.17 + 0.3;
      const x = Math.round(cx + Math.cos(a) * (r - 0.3)), z = Math.round(cz + Math.sin(a) * (r - 0.3));
      box(s, x - 1, y, z - 1, x + 1, y + 2, z + 1, B.goldwood);
    }
  }
}

/**
 * `bare` is the share of its crown the story has taken, 0 to 1. A thinner crown is built thinner, each mass drawn in towards the
 * branch that carries it, so there is never a hollow shell to see into.
 */
export function goldenTree(bare = 0): VoxelGrid {
  const s = sculpt("golden-tree", CELL, 30, 56, 30, -2);
  roots(s);
  bole(s, 26);
  const branch = (points: readonly (readonly [number, number, number])[], w0: number, w1: number) => {
    for (let i = 1; i < points.length; i++) {
      const a = w0 + ((w1 - w0) * (i - 1)) / (points.length - 1);
      const b = w0 + ((w1 - w0) * i) / (points.length - 1);
      limb(s, points[i - 1], points[i], a, b, B.goldwood);
    }
  };
  branch([[-1, 18, 0], [-10, 22, 1], [-16, 27, 3]], 5, 3);
  branch([[1, 21, 0], [10, 25, -1], [15, 31, -2]], 5, 3);
  branch([[0, 23, -2], [-2, 31, -4], [2, 38, -4]], 6, 3);
  branch([[0, 23, -1], [-7, 30, -5], [-11, 37, -8]], 4, 2);
  branch([[1, 16, 1], [6, 19, 7], [9, 22, 11]], 4, 2);
  // Each mass is a rounded core with flat plates jutting from it, so the crown stays angular.
  const clusters: readonly (readonly Blob[])[] = [
    [{ x: 2, y: 41, z: -4, rx: 10.5, ry: 6.2, rz: 11 }, { x: 0, y: 46, z: -5, rx: 6, ry: 3, rz: 7 }, { x: 9, y: 38, z: 0, rx: 6, ry: 2, rz: 5 }, { x: -6, y: 39, z: 2, rx: 5, ry: 2, rz: 4.5 }],
    [{ x: -17, y: 29, z: 3, rx: 8, ry: 5.2, rz: 9.5 }, { x: -22, y: 27, z: 5, rx: 5, ry: 2, rz: 5 }, { x: -14, y: 33, z: 2, rx: 5, ry: 2.4, rz: 5 }],
    [{ x: 17, y: 33, z: -2, rx: 8.5, ry: 5.6, rz: 10 }, { x: 22, y: 30, z: 2, rx: 5, ry: 2, rz: 5 }, { x: 15, y: 38, z: -3, rx: 5, ry: 2.4, rz: 5 }],
    [{ x: 10, y: 24, z: 12, rx: 6.5, ry: 4, rz: 6 }, { x: 6, y: 22, z: 14, rx: 4, ry: 1.8, rz: 3.5 }],
    [{ x: -12, y: 39, z: -9, rx: 7.5, ry: 4.4, rz: 7 }],
  ];
  const full = 1 - Math.min(1, Math.max(0, bare));
  const wide = 0.42 + 0.58 * full;
  const tall = 0.55 + 0.45 * full;
  clusters.forEach((blobs, n) => blobs.forEach((blob, i) => {
    // The outer plates are the last to grow back.
    if (i > 0 && full < 0.6 + i * 0.08) return;
    const { x, y, z } = blobs[0];
    const at = { x: x + (blob.x - x) * wide, y: y + (blob.y - y) * tall, z: z + (blob.z - z) * wide };
    mass(s, { ...at, rx: blob.rx * wide, ry: blob.ry * tall, rz: blob.rz * wide }, SUN, 71 + n * 7 + i, 2, 0.24);
  }));
  return finish(s);
}
