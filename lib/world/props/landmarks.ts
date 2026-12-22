/** The pieces only a shared place has: gates, stalls, water and stones. Cells are 0.125 m unless noted. */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { box, disc, finish, put, quad, sculpt, type Sculpt } from "./kit";

const E = 0.125;

export function pillar(): VoxelGrid {
  const s = sculpt("pillar", E, 6, 20);
  box(s, -5, 0, -5, 5, 2, 5, B.stone);
  box(s, -4, 2, -4, 4, 3, 4, B.cobble);
  box(s, -3, 3, -3, 3, 14, 3, B.stone);
  quad(s, 2, 3, 2, 4, 14, 4, B.stone);
  // A raised frame on each face reads as carving.
  for (const [y0, y1] of [[5, 6], [11, 12]] as const) {
    box(s, -2, y0, -4, 2, y1, 4, B.stone);
    box(s, -4, y0, -2, 4, y1, 2, B.stone);
  }
  box(s, -1, 7, -4, 1, 10, 4, B.cobble);
  box(s, -4, 7, -1, 4, 10, 1, B.cobble);
  box(s, -4, 14, -4, 4, 15, 4, B.cobble);
  box(s, -5, 15, -5, 5, 17, 5, B.stone);
  box(s, -3, 17, -3, 3, 18, 3, B.cobble);
  box(s, -4, 18, -4, 4, 19, 4, B.stone);
  return finish(s);
}

export function torii(): VoxelGrid {
  const s = sculpt("torii", E, 24, 36, 4);
  for (const side of [-1, 1]) {
    const at = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, block: number) =>
      box(s, side > 0 ? x0 : -x1, y0, z0, side > 0 ? x1 : -x0, y1, z1, block);
    at(14, 20, 0, 4, -3, 3, B.slate); // stone foot, outside the 3.5 m passage
    at(15, 19, 4, 30, -2, 2, B.vermilion);
    at(14, 20, 26, 29, -2, 2, B.vermilion); // collar under the cap
  }
  box(s, -22, 26, -1, 22, 28, 1, B.vermilion); // tie beam, clear underside at 3.25 m
  box(s, -2, 28, -1, 2, 30, 1, B.vermilion);
  box(s, -21, 30, -2, 21, 32, 2, B.vermilion);
  box(s, -22, 32, -3, 22, 34, 3, B.slate);
  for (const x of [-24, 20]) box(s, x, 33, -3, x + 4, 35, 3, B.slate);
  for (const x of [-24, 22]) box(s, x, 35, -3, x + 2, 36, 3, B.slate);
  return finish(s);
}

export function well(): VoxelGrid {
  const s = sculpt("well", E, 10, 24);
  disc(s, 0, 0, 7, 7, 0, 6, B.cobble, 3);
  disc(s, 0, 0, 7.6, 7.6, 6, 7, B.stone, 3);
  disc(s, 0, 0, 5, 5, 1, 7, 0, 3);
  disc(s, 0, 0, 5, 5, 0, 3, B.tileDark, 3);
  for (const x of [-7, 5]) box(s, x, 6, -1, x + 2, 18, 1, B.darkwood);
  box(s, -5, 13, 0, 5, 14, 1, B.timber); // winding beam
  box(s, 0, 9, 0, 1, 13, 1, B.sandstone); // rope
  box(s, -1, 7, -1, 2, 9, 2, B.timber);
  // A small stepped teal roof with an orange ridge.
  for (let i = 0; i < 4; i++) box(s, -10 + i, 17 + i, -8 + i * 2, 10 - i, 18 + i, 8 - i * 2, i % 2 ? B.tile : B.tileDark);
  box(s, -7, 21, -1, 7, 22, 1, B.timber);
  return finish(s);
}

export function stall(): VoxelGrid {
  const s = sculpt("stall", E, 14, 27, 11);
  // Counter with a plank top and framed front.
  box(s, -11, 0, 2, 11, 7, 6, B.timber);
  box(s, -10, 1, 6, 10, 6, 7, B.plank);
  for (const x of [-11, -4, 3, 10]) box(s, x, 0, 6, x + 1, 7, 8, B.darkwood);
  box(s, -12, 7, 1, 12, 8, 8, B.plank);
  // Posts.
  for (const x of [-12, 10]) {
    box(s, x, 0, 6, x + 2, 19, 8, B.timber);
    box(s, x, 0, -8, x + 2, 23, -6, B.timber);
  }
  // Striped awning stepping down to the front, with a scalloped edge.
  for (let x = -14; x < 14; x++) {
    const cloth = Math.floor((x + 14) / 4) % 2 ? B.clothLilac : B.clothMint;
    for (let i = 0; i < 5; i++) box(s, x, 23 - i, -10 + i * 4, x + 1, 25 - i, -6 + i * 4, cloth);
    box(s, x, (x + 14) % 4 === 1 || (x + 14) % 4 === 2 ? 16 : 17, 9, x + 1, 19, 10, cloth);
  }
  // A few wares.
  box(s, -9, 8, 3, -6, 10, 6, B.sandstone);
  box(s, -5, 8, 4, -3, 9, 6, B.clothRose);
  box(s, 0, 8, 2, 4, 9, 6, B.darkwood);
  for (const [x, z, c] of [[0, 2, B.flowerRed], [2, 3, B.amber], [1, 4, B.flowerRed], [3, 5, B.leaf]] as const) box(s, x, 9, z, x + 1, 10, z + 1, c);
  box(s, 6, 8, 3, 8, 11, 5, B.tile);
  return finish(s);
}

/** A shallow dish of water on the stem. */
function bowl(s: Sculpt, r: number, y: number): void {
  disc(s, 0, 0, r, r, y, y + 2, B.stone, 3);
  disc(s, 0, 0, r - 1, r - 1, y + 1, y + 2, B.tile, 3);
}

export function fountain(): VoxelGrid {
  const s = sculpt("fountain", E, 13, 24);
  disc(s, 0, 0, 12.5, 12.5, 0, 2, B.cobble, 2.6);
  disc(s, 0, 0, 11, 11, 2, 5, B.stone, 2.6);
  disc(s, 0, 0, 9, 9, 2, 5, 0, 2.6);
  disc(s, 0, 0, 9, 9, 2, 4, B.tile, 2.6);
  quad(s, 7, 2, 7, 9, 6, 9, B.cobble);
  box(s, -3, 2, -3, 3, 10, 3, B.stone);
  bowl(s, 6, 9);
  box(s, -2, 11, -2, 2, 15, 2, B.stone);
  bowl(s, 4, 14);
  box(s, -1, 16, -1, 1, 19, 1, B.stone);
  box(s, -2, 19, -2, 2, 20, 2, B.clothMint);
  box(s, -1, 20, -1, 1, 21, 1, B.plaster);
  // Falling sheets on all four sides, each ending in a ring of foam.
  for (const [r, top, bottom] of [[6, 11, 4], [4, 16, 11]] as const) {
    for (const [x0, z0, x1, z1] of [[-2, r - 1, 2, r], [-2, -r, 2, -r + 1], [r - 1, -2, r, 2], [-r, -2, -r + 1, 2]] as const) {
      box(s, x0, bottom, z0, x1, top, z1, B.clothMint);
      const dx = x1 - x0 > 1 ? 0 : Math.sign(x0 + 0.5);
      const dz = z1 - z0 > 1 ? 0 : Math.sign(z0 + 0.5);
      box(s, x0 + dx, bottom - 1, z0 + dz, x1 + dx, bottom, z1 + dz, B.plaster);
    }
  }
  return finish(s);
}

export function echoStone(): VoxelGrid {
  const s = sculpt("echo-stone", E, 6, 12, 4);
  box(s, -4, 0, -3, 3, 1, 2, B.cobble);
  box(s, -2, 0, -2, 5, 1, 3, B.cobble);
  box(s, -3, 1, -2, 3, 7, 1, B.stone);
  box(s, -4, 1, -1, -3, 4, 1, B.stone);
  box(s, -3, 7, -2, 2, 8, 1, B.stone);
  box(s, -2, 8, -2, 1, 9, 1, B.stone);
  // Sky glass set flush into the face.
  box(s, -1, 4, 0, 1, 6, 1, B.magic);
  put(s, -2, 8, -1, B.moss);
  box(s, -3, 7, -2, 0, 8, -1, B.moss);
  put(s, 1, 7, -1, B.moss);
  box(s, 2, 1, -2, 4, 3, 0, B.cobble);
  for (const [x, z, h] of [[-5, 1, 3], [-4, 2, 2], [4, 1, 2]] as const) box(s, x, 1, z, x + 1, 1 + h, z + 1, B.grass);
  return finish(s);
}

/** A low round dais. Cells are 0.0625 m, so it stands barely proud of the ground and can be walked over. */
export function arrivalAnchor(): VoxelGrid {
  const s = sculpt("arrival-anchor", 0.0625, 17, 9);
  disc(s, 0, 0, 16, 16, 0, 1, B.cobble, 2);
  disc(s, 0, 0, 13, 13, 0, 1, B.sandstone, 2);
  disc(s, 0, 0, 9, 9, 0, 1, B.stone, 2);
  disc(s, 0, 0, 6, 6, 0, 1, B.sandstone, 2);
  disc(s, 0, 0, 4, 4, 0, 1, B.magic, 1);
  // Joints between the outer paving stones.
  box(s, -1, 0, -13, 1, 1, -9, B.cobble);
  box(s, -1, 0, 9, 1, 1, 13, B.cobble);
  box(s, -13, 0, -1, -9, 1, 1, B.cobble);
  box(s, 9, 0, -1, 13, 1, 1, B.cobble);
  quad(s, 10, 0, 10, 13, 6, 13, B.stone);
  quad(s, 9, 6, 9, 14, 8, 14, B.sandstone);
  return finish(s);
}
