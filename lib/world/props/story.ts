/** The pet's bed, the lamps and book of the story, and the locker chest. Cells are 0.0625 m. */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { box, disc, finish, peek, put, quad, sculpt, type Sculpt } from "./kit";

const E = 0.0625;

export function petBed(): VoxelGrid {
  // Big enough that the dragon curls up on it, not over it.
  const s = sculpt("pet-bed", E, 10, 5);
  disc(s, 0, 0, 10, 10, 0, 3, B.timber);
  // The weave: pale and warm withies turn about round the side.
  for (let y = 0; y < 3; y++)
    for (let x = -10; x < 10; x++)
      for (let z = -10; z < 10; z++) if (peek(s, x, y, z) === B.timber && (((x + z + y * 2) % 4) + 4) % 4 < 2) put(s, x, y, z, B.plank);
  disc(s, 0, 0, 8.2, 8.2, 1, 3, 0);
  disc(s, 0, 0, 8.2, 8.2, 1, 2, B.plaster);
  // Open at the front, so it can be stepped into, with two tufts pulled tight in the cushion.
  box(s, -4, 2, 6, 4, 3, 10, 0);
  for (const x of [-4, 3]) put(s, x, 1, -1, B.clothRose);
  return finish(s);
}

/** A square lamp with corner posts, glass on all four sides and a stepped cap, its underside at `y`. */
function lamp(s: Sculpt, y: number, half: number, tall: number): number {
  box(s, -half - 1, y, -half - 1, half + 1, y + 1, half + 1, B.darkwood);
  box(s, -half, y + 1, -half, half, y + 1 + tall, half, B.lantern);
  quad(s, half - 1, y + 1, half - 1, half, y + 1 + tall, half, B.goldwood);
  const top = y + 1 + tall;
  box(s, -half - 1, top, -half - 1, half + 1, top + 1, half + 1, B.goldwood);
  box(s, -half, top + 1, -half, half, top + 2, half, B.darkwood);
  box(s, -half + 1, top + 2, -half + 1, half - 1, top + 3, half - 1, B.darkwood);
  return top + 3;
}

export function keeperLamp(): VoxelGrid {
  const s = sculpt("keeper-lamp", E, 5, 20);
  disc(s, 0, 0, 5, 5, 0, 1, B.cobble);
  disc(s, 0, 0, 4, 4, 1, 2, B.stone);
  box(s, -2, 2, -2, 2, 3, 2, B.darkwood);
  box(s, -1, 3, -1, 1, 9, 1, B.timber);
  box(s, -2, 7, -2, 2, 8, 2, B.goldwood);
  const top = lamp(s, 9, 3, 5);
  box(s, -1, top, -1, 1, top + 1, 1, B.gold);
  return finish(s);
}

export function storyLamp(): VoxelGrid {
  const s = sculpt("story-lamp", E, 7, 32);
  box(s, -7, 0, -7, 7, 2, 7, B.stone);
  box(s, -5, 2, -5, 5, 4, 5, B.sandstone);
  box(s, -3, 4, -3, 3, 5, 3, B.stone);
  box(s, -1, 5, -1, 1, 17, 1, B.goldwood);
  quad(s, 1, 5, 0, 2, 8, 1, B.goldwood);
  box(s, -2, 11, -2, 2, 12, 2, B.gold);
  box(s, -3, 16, -3, 3, 17, 3, B.goldwood);
  const top = lamp(s, 17, 4, 7);
  // A stepped gold point, as on the keeper's lamp.
  box(s, -2, top, -2, 2, top + 1, 2, B.gold);
  box(s, -1, top + 1, -1, 1, top + 3, 1, B.goldLight);
  return finish(s);
}

export function storyBook(): VoxelGrid {
  const s = sculpt("story-book", E, 8, 14);
  box(s, -6, 0, -5, 6, 1, 5, B.cobble);
  box(s, -4, 1, -3, 4, 8, 3, B.stone);
  box(s, -6, 8, -5, 6, 9, 5, B.sandstone);
  // Warm light spills from under the closed book.
  box(s, -5, 9, -4, 5, 10, 4, B.lantern);
  // An old book in deep night cloth: spine to the left, cream pages showing.
  box(s, -6, 10, -4, 6, 11, 4, B.slate);
  box(s, -5, 11, -4, 6, 13, 3, B.plaster);
  box(s, -6, 13, -4, 6, 14, 4, B.slate);
  box(s, -6, 11, -4, -5, 13, 4, B.slate);
  // Worn gold bands round the spine and corners at the other edge.
  for (const z of [-3, 1]) {
    box(s, -6, 10, z, -5, 14, z + 2, B.goldwood);
    box(s, -5, 13, z, -4, 14, z + 2, B.goldwood);
  }
  for (const z of [-4, 3]) {
    box(s, 4, 13, z, 6, 14, z + 1, B.goldwood);
    box(s, 5, 13, z < 0 ? -3 : 2, 6, 14, z < 0 ? -2 : 3, B.gold);
  }
  // The name plate, still blank.
  box(s, -2, 13, -2, 4, 14, 2, B.flowerWhite);
  // A clasp over the pages, and the ribbon that keeps the place.
  box(s, 1, 11, 3, 3, 13, 4, B.gold);
  box(s, 1, 13, 3, 3, 14, 4, B.gold);
  box(s, -3, 9, 4, -2, 12, 5, B.clothLilac);
  box(s, -3, 11, 3, -2, 12, 4, B.clothLilac);
  return finish(s);
}

export function lockerChest(): VoxelGrid {
  const s = sculpt("locker-chest", E, 8, 13, 6);
  box(s, -8, 1, -5, 8, 8, 5, B.timber);
  for (const y of [3, 5]) {
    box(s, -8, y, -5, 8, y + 1, -4, B.plank);
    box(s, -8, y, 4, 8, y + 1, 5, B.plank);
  }
  // The lid steps in as it rises.
  box(s, -8, 8, -5, 8, 10, 5, B.timber);
  box(s, -8, 10, -4, 8, 11, 4, B.timber);
  box(s, -8, 11, -3, 8, 12, 3, B.plank);
  box(s, -8, 7, -5, 8, 8, 5, B.darkwood);
  // Iron feet, corners and two bands over the lid.
  quad(s, 6, 0, 3, 8, 8, 5, B.slate);
  box(s, -5, 1, -6, -3, 8, 6, B.slate);
  box(s, 3, 1, -6, 5, 8, 6, B.slate);
  for (const x of [-5, 3]) {
    box(s, x, 8, -5, x + 2, 10, 5, B.slate);
    box(s, x, 10, -4, x + 2, 11, 4, B.slate);
    box(s, x, 11, -3, x + 2, 12, 3, B.slate);
  }
  box(s, -2, 5, 5, 2, 9, 6, B.gold);
  box(s, -1, 6, 5, 1, 7, 6, B.slate);
  return finish(s);
}
