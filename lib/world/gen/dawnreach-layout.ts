/** Where everything on Dawnreach lies, in world metres, following the owner's top-down plan. */
import { valueNoise2 } from "../voxel/noise";
import type { Falloff } from "./terrain";

export type Point = readonly [number, number];
export const SEED = 41;

/** Signed distance to a closed outline: positive inside. */
function polygon(points: readonly Point[]): Falloff {
  return (x, z) => {
    let near = Infinity;
    let within = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, az] = points[i];
      const [bx, bz] = points[j];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t));
      if (az > z !== bz > z && x < ax + (dx * (z - az)) / dz) within = !within;
    }
    return within ? near : -near;
  };
}

/** Wider across the middle, a lobe to the south, notches either side of it. */
const COAST = polygon([
  [-20, -31], [-11, -33.5], [-2, -31.5], [8, -34], [14, -35], [21, -34.5], [26, -30], [27, -22], [30.5, -19], [31, -16],
  [30.5, -7], [34, -6], [37.5, -4], [37.5, 2.5], [34, 5], [35, 10], [31, 13], [29.5, 17], [25.5, 20], [24.5, 28],
  [19.5, 28], [15.5, 26], [11.5, 25.5], [7, 28.5], [3, 32], [-4, 32], [-8, 29], [-11.5, 26.5], [-15.5, 26.5],
  [-19.5, 29], [-24.5, 29], [-25.5, 23], [-30, 20], [-31.5, 15], [-35.5, 11], [-37.5, 3], [-37.5, -4],
  [-34, -7], [-35, -13], [-31, -16], [-29, -23], [-25, -24.5], [-24, -29],
]);

const within = (x: number, z: number, x0: number, z0: number, x1: number, z1: number): boolean => x > x0 && x < x1 && z > z0 && z < z1;

/** The outline, with every landing for a bridge or stair squared off so the neighbouring grid meets it flush. */
export const coast: Falloff = (x, z) => {
  if ((x < -37 && z > -4 && z < 4) || (x > 37 && z > -4 && z < 2)) return -1;
  if (z < -33 && x > -16.5 && x < -11.5) return -1;
  if ((z > 29 && x > -25 && x < -19) || (z > 28 && x > 19 && x < 25)) return -1;
  if (x > 30.5 && z > -16 && z < -7) return -1;
  if (within(x, z, -37, -2.5, -30, 2.5) || within(x, z, 30, -3, 37, 1) || within(x, z, -16, -33, -12, -28)) return 1;
  if (within(x, z, -24, 22, -20, 29) || within(x, z, 20, 21, 24, 28)) return 1;
  return COAST(x, z) + (valueNoise2(x / 2.6, z / 2.6, SEED) - 0.5) * 1.5;
};

const SANCTUARY = polygon([
  [-6.5, -40], [-5.5, -26], [-7, -21], [-4, -17], [6, -17], [10, -18.5], [16, -19.5], [22, -22], [22.5, -26], [28, -40],
]);
const NORTH_WEST = polygon([[-33, -16.5], [-24, -19], [-19, -17], [-9, -17.5], [-6, -22], [-4, -40], [-40, -40], [-40, -16]]);
const OUTCROP = polygon([[20.5, -36], [28, -31], [27, -24.5], [22, -23.5], [20.8, -28]]);
/** The pool the falls run into. It reaches past the east edge, where it spills. */
export const POOL = polygon([
  [12.5, -12], [13.5, -15], [17.5, -16.5], [21, -16.5], [23, -14.5], [28, -14.5], [32, -14], [32, -8.5],
  [26, -8], [20, -7], [14.5, -8],
]);

export const PLAZA_RADIUS = 8.5;
/** The stair corridor, treads in the middle and a low stone cheek on each side. */
export const STAIR = { x0: -1.25, x1: 3.25, z0: -17, z1: -9 } as const;
export const POOL_WATER = -0.25;
export const FALL = { x0: 18, x1: 20.5, spring: -25, lip: -20, drop: -16.5, upper: 5.75, lower: 2.75 } as const;
export const SPILL = { x: 30.5, z0: -13.5, z1: -9.5 } as const;

const jag = (x: number, z: number, seed: number, amount: number, size = 2.2): number => (valueNoise2(x / size, z / size, seed) - 0.5) * 2 * amount;

/** Height of the ground surface at a point. */
export function heightAt(x: number, z: number): number {
  if (within(x, z, STAIR.x0, STAIR.z0, STAIR.x1, STAIR.z1)) return 0;
  // Steps up the west side to the northern terrace, and up from the pool to the hidden ledge.
  if (within(x, z, -16, -17, -12, -11)) return 0.5 * Math.ceil(-11 - z);
  if (within(x, z, 25, -18, 27.5, -15)) return 0.5 * Math.ceil((-15 - z) * 2);

  if (within(x, z, FALL.x0, FALL.spring, FALL.x1, FALL.lip)) return FALL.upper - 0.25;
  if (within(x, z, FALL.x0 - 0.5, FALL.lip, FALL.x1 + 0.5, FALL.drop)) return FALL.lower - 0.25;
  // Rock shoulders either side of the falls, each column its own height.
  if (within(x, z, 16, -21.5, FALL.x0, -16.5)) return (z < -19 ? 6 : 3.5) + Math.round(jag(x, z, 71, 0.9, 1) * 2) / 2;
  if (within(x, z, FALL.x1, -22, 22.5, -16.5)) return (z < -19 ? 6.5 : 4) + Math.round(jag(x, z, 73, 1, 1) * 2) / 2;
  if (within(x, z, 22.5, -23.5, 28.5, -18)) return 3;

  const pool = POOL(x, z);
  if (pool > 0) {
    const inland = Math.min(pool, coast(x - 1, z), x < 29 ? 9 : (30.5 - x) * 1.2);
    return inland < 0.9 ? -0.5 : inland < 1.8 ? -1 : -1.5;
  }
  if (within(x, z, -2.5, -19.5, 4.5, -17)) return 6;

  if (OUTCROP(x, z) + jag(x, z, 61, 1.2, 1.6) > 0) return 8 + Math.round(jag(x, z, 63, 1.6, 1.8) * 2) / 2;
  const sanctuary = SANCTUARY(x, z);
  if (sanctuary + jag(x, z, 51, 0.7) > 0) return 6;
  // Grassy ledges step down from the sanctuary, each edge wandering on its own.
  let height = 0;
  if (x > -11 && z > -30) {
    if (sanctuary + 1.3 + jag(x, z, 53, 2, 4.5) > 0) height = 4.5;
    else if (sanctuary + 2.8 + jag(x, z, 55, 2.4, 4) > 0) height = 3;
    else if (sanctuary + 4.4 + jag(x, z, 57, 2.6, 3.4) > 0 && (x < -2.5 || x > 4.5 || z < -13)) height = 1.5;
  }
  if (NORTH_WEST(x, z) + jag(x, z, 59, 0.9) > 0) height = Math.max(height, 3);
  return height;
}

/** Clay paths, each a line a person can walk from end to end. */
export const PATHS: readonly { width: number; points: readonly Point[] }[] = [
  { width: 3.2, points: [[1, -8], [1, -9.5]] },
  { width: 3.4, points: [[-7.5, 0], [-12.5, -1.5], [-18, -1.5], [-23, 0.5], [-30, 0.5], [-33, 0], [-37, 0]] },
  { width: 3.2, points: [[7.5, 1], [13, 2], [18, 2], [24, 0], [29, -1], [37, -1]] },
  { width: 3.4, points: [[0, 8], [0, 14], [0.5, 21], [0, 28]] },
  { width: 3.4, points: [[0.5, 14], [-7, 10], [-15, 10], [-20.5, 15], [-22, 21], [-22, 29]] },
  { width: 3.4, points: [[0.5, 14], [8, 10], [15.5, 10.5], [20.5, 15], [22, 21], [22, 28]] },
  { width: 2.6, points: [[-12, -1.5], [-14.5, -6], [-14, -11], [-14, -17], [-15.5, -21], [-15.5, -25], [-13, -29], [-14, -33]] },
  { width: 2.2, points: [[1, -17.5], [1, -18.5], [6, -20], [10, -21], [13, -21.5]] },
];
