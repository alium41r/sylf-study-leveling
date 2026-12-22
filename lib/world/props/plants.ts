/** Low planting and rocks: the small shapes that dress the ground. */
import { AIR, B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { box, disc, finish, hash, mass, peek, put, sculpt, type Sculpt } from "./kit";

const BUSH = { top: B.leaf, mid: B.leaf, low: B.leafDark };

/** Dots single blossoms over whatever faces the open air. */
function speckle(s: Sculpt, seed: number, density: number, colours: readonly number[]): void {
  const hits: [number, number, number, number][] = [];
  for (let y = 1; y < s.grid.ny + s.low; y++)
    for (let z = -s.hz; z < s.hz; z++)
      for (let x = -s.hx; x < s.hx; x++) {
        if (peek(s, x, y, z) !== AIR || hash(x, y, z + seed) > density) continue;
        if (peek(s, x, y - 1, z) !== AIR || peek(s, x, y, z - 1) !== AIR || peek(s, x - 1, y, z) !== AIR || peek(s, x + 1, y, z) !== AIR)
          hits.push([x, y, z, colours[Math.floor(hash(z, x, y + seed) * colours.length)]]);
      }
  for (const [x, y, z, block] of hits) put(s, x, y, z, block);
}

export function bush(): VoxelGrid {
  const s = sculpt("bush", 0.125, 10, 11);
  mass(s, { x: -0.5, y: 3, z: -2, rx: 4, ry: 6.4, rz: 3.8 }, BUSH, 3, 2, 0.24);
  mass(s, { x: 4.5, y: 1.5, z: 1.5, rx: 3.6, ry: 4.6, rz: 3.4 }, BUSH, 4, 2, 0.24);
  mass(s, { x: -4.5, y: 1, z: 2, rx: 3.4, ry: 3.6, rz: 3.2 }, BUSH, 5, 2, 0.24);
  return finish(s);
}

export function bushFlower(): VoxelGrid {
  const s = sculpt("bush-flower", 0.125, 10, 11);
  const leaves = { top: B.leaf, mid: B.leafDark, low: B.leafDark };
  mass(s, { x: 1, y: 3, z: -1, rx: 5.6, ry: 6, rz: 5.2 }, leaves, 8, 2, 0.14);
  mass(s, { x: -4, y: 1.5, z: 2.5, rx: 4, ry: 4.4, rz: 3.8 }, leaves, 9, 2, 0.14);
  speckle(s, 17, 0.07, [B.sakuraLight, B.flowerWhite, B.sakura]);
  return finish(s);
}

export function flowers(): VoxelGrid {
  const s = sculpt("flowers", 0.0625, 8, 10);
  const stems: readonly (readonly [number, number, number, number])[] = [
    [-5, -3, 5, B.flowerRed], [2, -4, 7, B.flowerYellow], [-1, 3, 6, B.flowerWhite], [4, 3, 3, B.flowerRed],
  ];
  stems.forEach(([x, z, height, petal], i) => {
    box(s, x, 0, z, x + 1, height, z + 1, B.leafDark);
    if (i < 2) put(s, x + 1, 1, z, B.leaf);
    box(s, x - 1, height, z, x + 2, height + 2, z + 1, petal);
    box(s, x, height, z - 1, x + 1, height + 1, z + 2, petal);
  });
  return finish(s);
}

export function grassTuft(): VoxelGrid {
  const s = sculpt("grass-tuft", 0.0625, 8, 11);
  const blades: readonly (readonly [number, number, number])[] = [
    [-1, 0, 9], [2, -2, 7], [-4, -2, 5], [1, 3, 6], [-3, 3, 4], [4, 1, 4], [-6, 1, 2], [3, -5, 3], [-1, -5, 4],
  ];
  blades.forEach(([x, z, height], i) => box(s, x, 0, z, x + 1, height, z + 1, i % 3 === 0 ? B.leafDark : B.leaf));
  return finish(s);
}

/** A faceted stone layer: a squared-off outline with a ledge or two broken out of its edge. */
function slab(s: Sculpt, x: number, z: number, rx: number, rz: number, y0: number, y1: number, block: number): void {
  disc(s, x, z, rx, rz, y0, y1, block, 3.4);
  for (let i = 0; i < 2; i++) {
    const a = hash(Math.round(x * 7), y0, i + Math.round(rx * 3)) * Math.PI * 2;
    const px = Math.round(x + Math.cos(a) * rx * 0.8), pz = Math.round(z + Math.sin(a) * rz * 0.8);
    box(s, px - 1, y0, pz - 1, px + 2, y1 - (y1 - y0 > 2 ? 1 : 0), pz + 2, block);
  }
}

/** Moss laid over the upper faces in two-cell patches, with a few drips down the sides. */
function mossOver(s: Sculpt, seed: number, from: number, cover: number): void {
  const marks: [number, number, number][] = [];
  for (let y = from; y < s.grid.ny + s.low; y++)
    for (let z = -s.hz; z < s.hz; z++)
      for (let x = -s.hx; x < s.hx; x++)
        if (peek(s, x, y, z) !== AIR && peek(s, x, y + 1, z) === AIR && hash(x >> 2, z >> 2, seed + y) < cover) marks.push([x, y, z]);
  for (const [x, y, z] of marks) {
    put(s, x, y, z, hash(x >> 1, z >> 1, seed) < 0.5 ? B.moss : B.grass);
    if (hash(x, z, y) < 0.18 && peek(s, x, y - 1, z) !== AIR) put(s, x, y - 1, z, B.moss);
  }
}

export function mossyRock(): VoxelGrid {
  const s = sculpt("mossy-rock", 0.125, 11, 12);
  slab(s, 0, 0, 7, 5.5, 0, 3, B.cobble);
  slab(s, -1, -1, 5.5, 4.5, 3, 6, B.stone);
  slab(s, -2, -1.5, 3.2, 3, 6, 8, B.cobble);
  slab(s, 5, 2.5, 3, 3, 0, 4, B.rockCool);
  slab(s, -6, 2, 2.5, 2.5, 0, 2, B.stone);
  mossOver(s, 5, 2, 0.55);
  for (const [x, z, h] of [[-8, -3, 4], [-7, -4, 2], [6, -5, 3], [2, 7, 2]] as const) box(s, x, 0, z, x + 1, h, z + 1, B.grass);
  return finish(s);
}

export function boulder(): VoxelGrid {
  const s = sculpt("boulder", 0.25, 9, 10);
  slab(s, 0, 0, 4.6, 3.8, 0, 2, B.rockCool);
  slab(s, -0.5, -0.5, 4.2, 3.4, 2, 4, B.cobble);
  slab(s, -1, -1, 3.2, 2.6, 4, 6, B.stone);
  slab(s, -1.5, -1, 1.8, 1.8, 6, 7, B.cobble);
  slab(s, 3.5, 2, 2.2, 2, 0, 3, B.stone);
  slab(s, -3.5, 2.5, 1.6, 1.6, 0, 2, B.rockCool);
  mossOver(s, 12, 3, 0.45);
  return finish(s);
}

export function lily(): VoxelGrid {
  const s = sculpt("lily", 0.0625, 10, 4);
  const pad = (x: number, z: number, r: number, turn: number) => {
    disc(s, x, z, r, r, 0, 1, B.leaf, 2);
    // The wedge cut that makes a round leaf read as a lily pad.
    for (let d = 0; d < r; d++) for (let w = 0; w <= d >> 1; w++) put(s, x + (turn ? d : w), 0, z + (turn ? w : d), AIR);
  };
  pad(-3, -2, 5, 0);
  pad(5, 3, 3.6, 1);
  pad(-2, 6, 2.6, 1);
  box(s, -5, 1, -5, -2, 2, -2, B.sakura);
  box(s, -6, 1, -4, -1, 2, -3, B.sakuraLight);
  box(s, -4, 1, -6, -3, 2, -1, B.sakuraLight);
  put(s, -4, 2, -4, B.flowerYellow);
  return finish(s);
}
