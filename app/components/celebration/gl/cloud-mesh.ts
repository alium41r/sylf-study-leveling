import { seeded } from "@/lib/celebration/motion";

/**
 * Skybreak's clouds, built from blocks like the Gate. The sea of cloud is a field of columns that puff up in rounded heaps, with a valley
 * down the middle where the rank rises. A few small clouds float above it. The camera stands at z 0 and looks toward -z.
 */

/** Edge of one block. */
export const BLOCK = 1.5;
/** Where the rank stands. Blocks nearer than this are drawn over it. */
export const RANK_Z = -46;
const NEAREST = -12;
const FARTHEST = -138;
const DEPTH = 17;

export interface CloudPlan {
  /** Per block: x, top, z, height, then a random share, how sheltered it is (0..1), and 1 if it floats. Nearest first. */
  near: Float32Array;
  far: Float32Array;
}
export const CLOUD_STREAM = [4, 3];
const STRIDE = 7;

export function buildClouds(tier: number): CloudPlan {
  const random = seeded(tier * 977 + 41);
  const near: number[][] = [];
  const far: number[][] = [];
  const snap = (value: number) => Math.round(value / BLOCK) * BLOCK;

  // Heaps: each is a big dome with smaller ones leaning on it.
  const domes: { x: number; z: number; r: number; base: number }[] = [];
  for (let heap = 0; heap < 74; heap += 1) {
    const z = NEAREST - 4 + (FARTHEST - NEAREST) * Math.pow((heap + random()) / 74, 0.8);
    const wide = -z * 1.1 + 8;
    const x = (random() * 2 - 1) * wide;
    const aside = Math.min(1, Math.abs(x) / (8 - z * 0.34));
    const r = (3.4 + random() * 3.4 - z * 0.028) * (0.6 + aside * 0.75);
    domes.push({ x, z, r, base: -1.5 + aside * 2.4 });
    for (let lump = 0; lump < 3; lump += 1) {
      const way = random() * Math.PI * 2;
      domes.push({ x: x + Math.cos(way) * r * 0.95, z: z + Math.sin(way) * r * 0.8, r: r * (0.42 + random() * 0.3), base: -0.5 + aside * 1.8 });
    }
  }
  // Small puffs everywhere, so no stretch of the sea is ever flat.
  for (let puff = 0; puff < 420; puff += 1) {
    const z = NEAREST + (FARTHEST - NEAREST) * Math.pow((puff + random()) / 420, 0.72);
    domes.push({ x: (random() * 2 - 1) * (-z * 1.1 + 8), z, r: 2 + random() * 2.2 - z * 0.012, base: -1.4 + random() * 1.1 });
  }
  const tops = new Map<string, number>();
  const cells: { i: number; k: number; top: number }[] = [];
  for (let k = Math.round(NEAREST / BLOCK); k * BLOCK >= FARTHEST; k -= 1) {
    const z = k * BLOCK;
    const close = domes.filter((dome) => Math.abs(dome.z - z) < dome.r);
    const side = Math.ceil((-z * 1.15 + 8) / BLOCK);
    for (let i = -side; i <= side; i += 1) {
      const x = i * BLOCK;
      let top = -0.7 + Math.sin(x * 0.21 + z * 0.13) * 0.9 + Math.sin(x * 0.07 - z * 0.19) * 1.1;
      for (const dome of close) {
        const inside = dome.r * dome.r - (x - dome.x) ** 2 - (z - dome.z) ** 2;
        if (inside > 0) top = Math.max(top, dome.base + Math.sqrt(inside) * 0.92);
      }
      // Nothing near the middle may stand so tall that it hides the rank. Heaps are pressed down rather than cut, so they stay round.
      const limit = 3 + Math.max(0, Math.abs(x) - 5) * 0.55 + Math.max(0, RANK_Z - z) * 0.05;
      top = snap(top > 0 ? limit * (1 - Math.exp((-top * 1.15) / limit)) : top);
      tops.set(`${i},${k}`, top);
      cells.push({ i, k, top });
    }
  }
  for (const { i, k, top } of cells) {
    const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((sum, [a, b]) => sum + Math.max(0, (tops.get(`${i + a},${k + b}`) ?? top) - top), 0);
    const z = k * BLOCK;
    (z > RANK_Z ? near : far).push([i * BLOCK, top, z, DEPTH + top, random(), Math.min(1, around / (BLOCK * 5)), 0]);
  }

  // Small clouds of their own, off to the sides so the light stays clear. Only blocks with an open side are kept.
  for (let cloud = 0; cloud < 11; cloud += 1) {
    const side = cloud % 2 === 0 ? -1 : 1;
    const z = -74 - random() * 58;
    const [cx, cy] = [side * (-z) * (0.24 + random() * 0.62), 8 - z * (0.2 + random() * 0.38)];
    const puffs = Array.from({ length: 4 }, (_, puff) => ({ x: (puff - 1.5) * 4.6 + random() * 2, y: random() * 1.6, z: (random() - 0.5) * 4, rx: 3.4 + random() * 3, ry: 1.7 + random() * 1.5, rz: 2.6 + random() * 1.8 }));
    const filled = (x: number, y: number, depth: number) => y >= -1 && puffs.some((puff) => ((x * BLOCK - puff.x) / puff.rx) ** 2 + ((y * BLOCK - puff.y) / puff.ry) ** 2 + ((depth * BLOCK - puff.z) / puff.rz) ** 2 < 1);
    for (let x = -10; x <= 10; x += 1) for (let y = -1; y <= 4; y += 1) for (let depth = -4; depth <= 4; depth += 1) {
      if (!filled(x, y, depth)) continue;
      const open = !filled(x + 1, y, depth) || !filled(x - 1, y, depth) || !filled(x, y + 1, depth) || !filled(x, y - 1, depth) || !filled(x, y, depth + 1);
      if (open) far.push([snap(cx) + x * BLOCK, snap(cy) + (y + 1) * BLOCK, snap(z) + depth * BLOCK, BLOCK, random(), filled(x, y + 1, depth) ? 0.5 : 0, 1]);
    }
  }
  const pack = (blocks: number[][]) => new Float32Array(blocks.sort((a, b) => b[2] - a[2]).flat());
  return { near: pack(near), far: pack(far) };
}

export const blockCount = (stream: Float32Array): number => stream.length / STRIDE;

/** One block, without the back the camera never sees: position (y 0 at the bottom, 1 at the top) and normal. */
export function blockFaces(): Float32Array {
  const out: number[] = [];
  for (const [nx, ny, nz] of [[0, 1, 0], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, -1, 0]]) {
    const u = nx !== 0 ? [0, 1, 0] : [1, 0, 0];
    const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      out.push((nx + u[0] * a + v[0] * c) / 2, (ny + u[1] * a + v[1] * c) / 2 + 0.5, (nz + u[2] * a + v[2] * c) / 2, nx, ny, nz);
    }
  }
  return new Float32Array(out);
}
