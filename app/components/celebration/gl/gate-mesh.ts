import { seeded } from "@/lib/celebration/motion";
import { linear } from "@/lib/celebration/rank-skies";

/**
 * The Gate, built from blocks like World's. Its plan follows the rank: every promotion opens a larger, richer gate, and the number of
 * lantern pairs on the way to it is the rank's place on the ladder.
 */

export interface GatePlan {
  /** Interleaved position, normal, color, then [glow, lantern pair or -1, door: -1 left, 1 right, 0 none]. */
  vertices: Float32Array;
  count: number;
  /** The opening between the posts. */
  opening: { width: number; height: number; floor: number };
  /** The top of the roof. */
  height: number;
  /** Width across the main posts. */
  span: number;
  pairs: number;
  lantern: { x: number; y: number; near: number; step: number };
}

interface Palette { post: string; roof: string; trim: string; door: string }

/** Plain timber first, then painted, then gilded, then stone that should not exist. */
const PALETTES: readonly Palette[] = [
  { post: "#3a2a26", roof: "#2b3038", trim: "#5b4636", door: "#33241f" },
  { post: "#4a2c24", roof: "#2c3a46", trim: "#7a5a3c", door: "#3a221c" },
  { post: "#6a2520", roof: "#1f3d5c", trim: "#8d6a45", door: "#44201b" },
  { post: "#7d2320", roof: "#1d4066", trim: "#b98a46", door: "#4d1d1a" },
  { post: "#8a1f1d", roof: "#3a1b2c", trim: "#d1993f", door: "#541716" },
  { post: "#2c2350", roof: "#171034", trim: "#c9a2ff", door: "#221a44" },
  { post: "#1b3440", roof: "#0f2029", trim: "#ffd27a", door: "#152a34" },
  { post: "#15121f", roof: "#0a0812", trim: "#b9a6ff", door: "#100d19" },
];

const SCALES = [1.2, 1.3, 1.45, 1.62, 1.78, 2, 2.25, 2.7];

export function buildGate(tier: number): GatePlan {
  const level = Math.min(8, Math.max(1, Math.round(tier)));
  const palette = PALETTES[level - 1];
  const scale = SCALES[level - 1];
  const random = seeded(level * 101 + 7);
  const out: number[] = [];

  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string, options: { glow?: number; pair?: number; door?: number; vary?: number } = {}) => {
    const shade = 1 + (random() - 0.5) * (options.vary ?? 0.12);
    const [r, g, b] = linear(color).map((channel) => channel * shade);
    const [hx, hy, hz] = [w / 2, h / 2, d / 2];
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      // Two directions across the face, wound so the normal points out.
      const u = nx !== 0 ? [0, 1, 0] : [1, 0, 0];
      const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        out.push(
          x + (nx + u[0] * a + v[0] * c) * hx, y + (ny + u[1] * a + v[1] * c) * hy, z + (nz + u[2] * a + v[2] * c) * hz,
          nx, ny, nz, r, g, b, options.glow ?? 0, options.pair ?? -1, options.door ?? 0,
        );
      }
    }
  };

  // The platform, and the steps up to it.
  const width = 4.1 * scale;
  const tall = 5 * scale;
  const floor = 1.2;
  const post = 0.62 * scale;
  const deck = width + post * 2 + 3.4 * scale + (level >= 5 ? 5 * scale : 0);
  for (let step = 0; step < 5; step += 1) {
    const y = (floor / 5) * (step + 0.5);
    const run = 3.2 * scale + (4 - step) * 0.62;
    for (let slab = 0; slab < 9; slab += 1) {
      const w = (deck + (4 - step) * 0.9) / 9;
      box((slab - 4) * w, y, run / 2 - 1.6 * scale, w * 0.985, floor / 5, run + 1.6 * scale, "#3a3d52", { vary: 0.35 });
    }
  }

  // The path: worn slabs, never quite level.
  for (let z = 6; z < 62; z += 1.15) {
    for (let lane = -1; lane <= 1; lane += 1) {
      box(lane * 1.12 + (random() - 0.5) * 0.08, 0.02 + random() * 0.05, z + (random() - 0.5) * 0.1, 1.04, 0.16, 1.05, "#34374c", { vary: 0.5 });
    }
  }

  const frame = (z: number, size: number, rich: boolean) => {
    const w = width * size;
    const h = tall * size;
    const p = post * size;
    for (const side of [-1, 1]) {
      const x = side * (w / 2 + p / 2);
      box(x, floor + 0.28 * size, z, p * 1.5, 0.56 * size, p * 1.5, "#15151f");
      box(x, floor + (h + p) / 2, z, p, h + p, p, palette.post);
      if (level >= 4 && rich) box(x, floor + h * 0.62, z, p * 1.14, p * 0.3, p * 1.14, palette.trim, { glow: level >= 6 ? 0.35 : 0 });
    }
    // Two beams with the rank's tablet between them.
    const span = w + p * 2;
    box(0, floor + h + p * 0.45, z, span + p * 2.4, p * 0.62, p * 0.86, palette.post);
    box(0, floor + h + p * 1.9, z, span + p * 3.6, p * 0.92, p * 1.1, palette.post);
    box(0, floor + h + p * 2.5, z, span + p * 4.1, p * 0.26, p * 1.4, palette.trim);
    return { span, top: floor + h + p * 2.6, p };
  };

  /** A roof of stepped tiles with lifted corners. */
  const roof = (y: number, z: number, w: number, d: number, rise: number, rows: number, unit: number): number => {
    const step = rise / rows;
    for (let row = 0; row < rows; row += 1) {
      const t = row / rows;
      const rw = w * (1 - 0.42 * Math.pow(t, 0.8));
      const rd = d * (1 - 0.82 * t);
      const tiles = Math.max(5, Math.round(rw / (unit * 0.9)));
      for (let tile = 0; tile < tiles; tile += 1) {
        box((tile - (tiles - 1) / 2) * (rw / tiles), y + step * (row + 0.5), z, (rw / tiles) * 0.97, step, rd, palette.roof, { vary: 0.5 });
      }
    }
    for (const side of [-1, 1]) {
      box(side * (w / 2 + unit * 0.1), y + step * 0.9, z, unit * 0.7, step * 1.2, d * 0.96, palette.roof);
      box(side * (w / 2 + unit * 0.5), y + step * 1.7, z, unit * 0.5, step, d * 0.8, palette.trim);
    }
    box(0, y + rise + unit * 0.16, z, w * 0.6, unit * 0.36, unit * 0.7, palette.trim);
    return y + rise + unit * 0.4;
  };

  const main = frame(0, 1, true);
  let height = roof(main.top, 0, main.span + main.p * 7.4, main.p * 5.6, main.p * 3, 6, main.p);
  if (level >= 5) {
    for (const side of [-1, 1]) box(side * width * 0.32, height + main.p * 0.55, 0, main.p * 0.6, main.p * 1.2, main.p * 0.6, palette.post);
    box(0, height + main.p * 0.6, -0.1, width * 0.5, main.p * 1.05, main.p * 0.4, palette.door);
    height = roof(height + main.p * 1.1, 0, main.span * 0.86, main.p * 3.8, main.p * 2, 4, main.p * 0.9);
  }
  if (level >= 5) {
    // Wings: lower gates to each side.
    for (const side of [-1, 1]) {
      const far = side * (width / 2 + post + 2.5 * scale);
      box(far, floor + tall * 0.34, 0, post * 0.8, tall * 0.68, post * 0.8, palette.post);
      box(side * (width / 2 + post + 1.2 * scale), floor + tall * 0.3, -0.1, 2.5 * scale, tall * 0.6, 0.3 * scale, palette.door, { vary: 0.2 });
      box(side * (width / 2 + post + 1.3 * scale), floor + tall * 0.7, 0, 3.2 * scale, post * 0.5, post * 1.4, palette.trim);
      roof(floor + tall * 0.74, 0, 3.7 * scale, post * 3.2, post * 1.2, 3, post * 0.7);
    }
  }
  if (level >= 7) {
    // Monoliths that hang in the air, because by now the place has stopped obeying.
    for (let index = 0; index < (level === 8 ? 22 : 12); index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const h = (0.8 + random() * 2.6) * scale;
      box(side * (width * 1.5 + random() * 9 * scale), floor + 3 + random() * 13 * scale, -3 - random() * 9, h * 0.34, h, h * 0.34, palette.post, { vary: 0.5 });
    }
  }

  // Doors, each with panels, studs and a seam of trim.
  for (const side of [-1, 1]) {
    const w = width / 2;
    const at = (side * w) / 2;
    box(at, floor + tall / 2, 0.12, w * 0.99, tall, 0.2 * scale, palette.door, { door: side });
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 2; column += 1) {
        const x = at + (column - 0.5) * w * 0.44;
        const y = floor + tall * (0.14 + row * 0.24);
        box(x, y, 0.12 + 0.13 * scale, w * 0.36, tall * 0.19, 0.07 * scale, palette.post, { door: side });
        box(x, y, 0.12 + 0.18 * scale, 0.14 * scale, 0.14 * scale, 0.08 * scale, palette.trim, { door: side, glow: level >= 6 ? 0.4 : 0 });
      }
    }
    box(side * 0.07 * scale, floor + tall / 2, 0.12 + 0.12 * scale, 0.1 * scale, tall * 0.98, 0.1 * scale, palette.trim, { door: side });
  }

  // The lanterns, nearest first.
  const lantern = { x: 2.5, y: 1.62, near: 25.5, step: level > 2 ? 17.5 / (level - 1) : 11 };
  for (let pair = 0; pair < level; pair += 1) {
    const z = lantern.near - pair * lantern.step;
    for (const side of [-1, 1]) {
      const x = side * lantern.x;
      box(x, 0.12, z, 0.72, 0.24, 0.72, "#2a2c3d");
      box(x, 0.72, z, 0.24, 1, 0.24, "#33364a");
      box(x, 1.26, z, 0.62, 0.12, 0.62, "#2a2c3d");
      box(x, lantern.y, z, 0.42, 0.56, 0.42, "#ffd9a0", { glow: 1, pair });
      for (const cx of [-1, 1]) for (const cz of [-1, 1]) box(x + cx * 0.23, lantern.y, z + cz * 0.23, 0.06, 0.6, 0.06, "#1a1a26");
      box(x, 1.97, z, 0.78, 0.13, 0.78, palette.roof);
      box(x, 2.09, z, 0.46, 0.13, 0.46, palette.roof);
    }
  }

  const vertices = new Float32Array(out);
  return { vertices, count: vertices.length / 12, opening: { width, height: tall, floor }, height, span: main.span, pairs: level, lantern };
}
