/** Things people place around a garden or a room. Cells are 0.125 m unless noted. */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { box, disc, finish, limb, put, quad, sculpt, type Sculpt } from "./kit";

const E = 0.125;

export function bench(): VoxelGrid {
  const s = sculpt("bench", E, 9, 12, 5);
  for (const x of [-8, 6]) {
    box(s, x, 0, 1, x + 2, 6, 3, B.darkwood); // front leg and arm post
    box(s, x, 0, -4, x + 2, 11, -2, B.darkwood); // back post
    box(s, x, 6, -2, x + 2, 7, 4, B.timber); // armrest
    box(s, x, 2, -2, x + 2, 3, 1, B.darkwood);
  }
  for (const z of [-2, 0, 2]) box(s, -7, 3, z, 7, 4, z + 1, B.timber);
  box(s, -7, 2, 2, 7, 3, 3, B.darkwood);
  for (const y of [5, 7, 9]) box(s, -7, y, -3, 7, y + 1, -2, B.timber);
  return finish(s);
}

export function lanternPost(): VoxelGrid {
  const s = sculpt("lantern-post", E, 10, 26, 4);
  box(s, -2, 0, -2, 2, 4, 2, B.darkwood);
  box(s, -1, 4, -1, 1, 24, 1, B.timber);
  box(s, -2, 22, -1, 8, 24, 1, B.timber);
  box(s, -1, 24, -1, 1, 25, 1, B.darkwood);
  limb(s, [1.5, 18.5, 0], [4.5, 21.5, 0], 1, 1, B.darkwood);
  // The hanging lantern: cap, lit paper on all four sides, corner posts and base.
  box(s, 5, 20, 0, 6, 22, 1, B.slate);
  box(s, 3, 19, -2, 8, 20, 3, B.darkwood);
  box(s, 4, 20, -1, 7, 21, 2, B.slate);
  box(s, 3, 14, -2, 8, 19, 3, B.lantern);
  for (const [x, z] of [[3, -2], [7, -2], [3, 2], [7, 2]] as const) box(s, x, 14, z, x + 1, 19, z + 1, B.darkwood);
  box(s, 3, 13, -2, 8, 14, 3, B.darkwood);
  return finish(s);
}

/** Exactly two metres: half posts at the ends meet their neighbours. Finer cells keep the crossed braces crisp. */
export function fence(): VoxelGrid {
  const s = sculpt("fence", 0.0625, 16, 18, 2);
  for (const [x0, x1] of [[-16, -14], [-2, 2], [14, 16]] as const) box(s, x0, 0, -2, x1, 18, 2, B.darkwood);
  for (const [a, b] of [[-14, -2], [2, 14]] as const) {
    box(s, a, 4, -1, b, 6, 1, B.timber);
    box(s, a, 14, -1, b, 16, 1, B.timber);
    for (let i = 0; i < b - a; i++) {
      const y = 6 + Math.floor((i * 7) / (b - a - 1));
      box(s, a + i, y, 0, a + i + 1, Math.min(14, y + 2), 1, B.timber);
      box(s, b - 1 - i, y, -1, b - i, Math.min(14, y + 2), 0, B.timber);
    }
  }
  return finish(s);
}

export function planter(): VoxelGrid {
  const s = sculpt("planter", E, 7, 9, 3);
  box(s, -6, 0, -3, 6, 1, 3, B.cobble);
  box(s, -6, 1, -3, 6, 4, 3, B.stone);
  box(s, -5, 3, -2, 5, 4, 2, B.soilDark);
  const heads: readonly number[] = [1, 2, 1, 3, 2, 1, 2, 3, 1, 2];
  heads.forEach((h, i) => {
    const x = i - 5;
    box(s, x, 4, -2 + (i % 2), x + 1, 4 + h, 1 + (i % 3 === 0 ? 1 : 0), i % 3 ? B.leaf : B.leafDark);
    if (i % 3 === 1) put(s, x, 4 + h, -1 + (i % 2), B.sakura);
    if (i % 4 === 2) put(s, x, 4, 1, B.flowerWhite);
  });
  return finish(s);
}

function pot(s: Sculpt, x: number, z: number, w: number, h: number, clay: number): void {
  box(s, x, 0, z, x + w, h - 1, z + w, clay);
  box(s, x - 1, h - 1, z - 1, x + w + 1, h, z + w + 1, clay);
  box(s, x, h - 1, z, x + w, h, z + w, B.soilDark);
}

export function pots(): VoxelGrid {
  const s = sculpt("pots", E, 8, 10);
  pot(s, -1, -5, 5, 5, B.cobble);
  pot(s, -6, 0, 3, 4, B.brick);
  pot(s, 3, 2, 2, 3, B.brick);
  // Leafy clumps at different heights, one in bloom.
  for (const [x, y, z, h] of [[0, 5, -4, 2], [2, 5, -3, 3], [1, 5, -2, 1], [-5, 4, 1, 2], [-4, 4, 2, 1], [3, 3, 2, 2]] as const) {
    box(s, x, y, z, x + 1, y + h, z + 1, B.leaf);
    put(s, x + 1, y + h - 1, z, B.leafDark);
  }
  put(s, 3, 6, -2, B.sakura);
  put(s, -5, 6, 1, B.flowerWhite);
  return finish(s);
}

export function crate(): VoxelGrid {
  const s = sculpt("crate", E, 4, 8);
  box(s, -3, 0, -3, 3, 7, 3, B.plank);
  quad(s, 3, 0, 3, 4, 8, 4, B.darkwood);
  quad(s, 2, 0, 3, 4, 8, 4, B.darkwood);
  for (const y of [0, 7]) {
    box(s, -4, y, -4, 4, y + 1, -3, B.timber);
    box(s, -4, y, 3, 4, y + 1, 4, B.timber);
    box(s, -4, y, -3, -3, y + 1, 3, B.timber);
    box(s, 3, y, -3, 4, y + 1, 3, B.timber);
  }
  box(s, -3, 7, -3, 3, 8, 3, B.plank);
  // One brace across each side, two cells deep so it reads as a solid strut.
  for (let i = 0; i < 4; i++) {
    const y = 1 + i + (i > 1 ? 1 : 0);
    const top = Math.min(7, y + 2);
    box(s, -2 + i, y, 3, -1 + i, top, 4, B.timber);
    box(s, 1 - i, y, -4, 2 - i, top, -3, B.timber);
    box(s, 3, y, 1 - i, 4, top, 2 - i, B.timber);
    box(s, -4, y, -2 + i, -3, top, -1 + i, B.timber);
  }
  return finish(s);
}

export function barrel(): VoxelGrid {
  const s = sculpt("barrel", E, 4, 8);
  disc(s, 0, 0, 3, 3, 0, 8, B.timber, 2.6);
  disc(s, 0, 0, 3.7, 3.7, 1, 7, B.timber, 2.6);
  for (const y of [1, 6]) disc(s, 0, 0, 3.7, 3.7, y, y + 1, B.slate, 2.6);
  disc(s, 0, 0, 2, 2, 7, 8, B.plank, 3);
  return finish(s);
}

export function signpost(): VoxelGrid {
  const s = sculpt("signpost", E, 9, 20, 2);
  box(s, -1, 0, -1, 1, 19, 1, B.darkwood);
  const board = (y: number, right: boolean, x0: number, x1: number) => {
    box(s, x0, y, 1, x1, y + 3, 2, B.timber);
    // A stepped arrow head on the pointing end.
    const tip = right ? x1 : x0 - 1;
    put(s, tip, y + 1, 1, B.timber);
    box(s, x0 + 1, y + 1, 1, x1 - 1, y + 2, 2, B.plank);
  };
  board(15, true, -4, 6);
  board(11, false, -6, 4);
  board(7, true, -3, 5);
  return finish(s);
}

export function chair(): VoxelGrid {
  const s = sculpt("chair", E, 3, 10);
  quad(s, 2, 0, 2, 3, 3, 3, B.darkwood);
  box(s, -3, 3, -3, 3, 4, 3, B.timber);
  box(s, -2, 4, -1, 2, 5, 3, B.clothMint);
  for (const x of [-3, 2]) box(s, x, 4, -3, x + 1, 10, -2, B.darkwood);
  box(s, -2, 6, -3, 2, 7, -2, B.timber);
  box(s, -2, 8, -3, 2, 10, -2, B.timber);
  return finish(s);
}

export function bed(): VoxelGrid {
  const s = sculpt("bed", E, 6, 10, 9);
  quad(s, 4, 0, 7, 6, 2, 9, B.darkwood);
  box(s, -5, 2, -8, 5, 3, 8, B.timber);
  box(s, -6, 0, -9, 6, 8, -8, B.darkwood);
  box(s, -4, 8, -9, 4, 9, -8, B.darkwood);
  box(s, -5, 4, -9, 5, 7, -8, B.timber);
  box(s, -6, 0, 8, 6, 5, 9, B.darkwood);
  box(s, -5, 3, -8, 5, 4, 8, B.plaster);
  box(s, -5, 4, -3, 5, 5, 8, B.clothRose);
  box(s, -5, 4, -3, 5, 5, -1, B.plaster);
  box(s, -5, 4, 4, 5, 5, 5, B.clothLilac);
  box(s, -4, 4, -7, 4, 5, -5, B.plaster);
  return finish(s);
}

export function rug(): VoxelGrid {
  const s = sculpt("rug", 0.0625, 20, 1, 14);
  const ring = (x: number, z: number, block: number) => box(s, -x, 0, -z, x, 1, z, block);
  ring(20, 14, B.tileDark);
  ring(18, 12, B.plaster);
  ring(17, 11, B.clothRose);
  ring(12, 7, B.plaster);
  ring(11, 6, B.tile);
  disc(s, 0, 0, 7, 4, 0, 1, B.clothLilac, 1);
  // Fringe on the short ends.
  for (let z = -13; z < 14; z += 3) {
    put(s, -20, 0, z, B.plaster);
    put(s, 19, 0, z, B.plaster);
  }
  return finish(s);
}

export function desk(): VoxelGrid {
  const s = sculpt("desk", E, 7, 14, 4);
  box(s, -6, 6, -3, 6, 7, 3, B.timber);
  quad(s, 4, 0, 2, 6, 6, 3, B.darkwood);
  box(s, -4, 4, -3, 4, 5, -2, B.darkwood);
  box(s, 2, 4, -2, 5, 6, 2, B.darkwood);
  put(s, 3, 5, 2, B.sandstone);
  // Open book: two pale pages either side of a rose spine.
  box(s, -4, 7, -1, 2, 8, 2, B.clothRose);
  box(s, -4, 7, -1, -1, 8, 2, B.plaster);
  box(s, 0, 7, -1, 2, 8, 2, B.plaster);
  box(s, -3, 8, -1, -1, 9, 2, B.plaster);
  box(s, 0, 8, -1, 1, 9, 2, B.plaster);
  // Lamp.
  box(s, 3, 7, -3, 6, 8, -1, B.slate);
  box(s, 4, 8, -3, 5, 10, -2, B.slate);
  box(s, 3, 10, -3, 6, 12, -1, B.lantern);
  box(s, 3, 12, -3, 6, 13, -1, B.tileDark);
  return finish(s);
}

export function bookshelf(): VoxelGrid {
  const s = sculpt("bookshelf", E, 7, 19, 2);
  box(s, -6, 0, -2, 6, 18, -1, B.darkwood);
  for (const x of [-7, 6]) box(s, x, 0, -2, x + 1, 18, 2, B.timber);
  box(s, -7, 17, -2, 7, 18, 2, B.timber);
  box(s, -6, 18, -2, 6, 19, 1, B.timber);
  const spines = [B.clothRose, B.tileDark, B.sandstone, B.moss, B.tile, B.brick, B.plaster, B.clothLilac, B.soilDark] as const;
  [0, 4, 8, 12].forEach((floor, row) => {
    box(s, -6, floor, -1, 6, floor + 1, 2, B.timber);
    for (let x = -6, n = 0; x < 6; x++, n++) {
      // A gap or a leaning stack now and then, so the rows do not look printed.
      if ((n + row * 3) % 11 === 7) continue;
      const tall = 2 + ((n * 7 + row * 5) % 3 > 0 ? 1 : 0);
      box(s, x, floor + 1, -1, x + 1, floor + 1 + Math.min(tall, row === 3 ? 4 : 3), 1, spines[(n * 2 + row * 4 + (n >> 2)) % spines.length]);
    }
  });
  return finish(s);
}
