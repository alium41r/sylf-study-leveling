/**
 * The reading house's furniture. Seats have their tops near 0.45 m and tables at 0.75 m. As everywhere, the front is +z:
 * the side a person sits at, or comes to for a book.
 */
import { B } from "../blocks";
import type { VoxelGrid } from "../contracts";
import { box, disc, finish, hash, put, quad, sculpt, type Sculpt } from "./kit";

const E = 0.125;
/** Soft seats use 0.09 m cells, so five of them are exactly a seat's height. */
const S = 0.09;

const SPINES = [B.clothRose, B.tileDark, B.sandstone, B.moss, B.tile, B.brick, B.plaster, B.clothLilac, B.soilDark, B.darkwood, B.clothMint] as const;

/**
 * Fills one shelf from x0 to x1: spines of one or two cells and uneven heights, with the odd gap, leaning book or flat stack.
 * Books stand from `y`, no taller than `room`, between z0 and z1.
 */
function shelfRow(s: Sculpt, x0: number, x1: number, y: number, room: number, z0: number, z1: number, seed: number): void {
  let previous = -1;
  for (let x = x0, n = 0; x < x1; n++) {
    const roll = hash(seed, n, 1);
    let pick = Math.floor(hash(seed, n, 2) * SPINES.length);
    if (pick === previous) pick = (pick + 3) % SPINES.length;
    previous = pick;
    const spine = SPINES[pick];
    if (roll < 0.07) {
      x += 1;
    } else if (roll < 0.15 && x + 3 <= x1) {
      // A short stack lying flat.
      box(s, x, y, z0, x + 3, y + 1, z1, spine);
      box(s, x, y + 1, z0, x + 2, y + 2, z1, SPINES[(pick + 4) % SPINES.length]);
      x += 3;
    } else if (roll < 0.22 && x + 2 <= x1) {
      // A book leaning on its neighbour.
      box(s, x + 1, y, z0, x + 2, y + 1, z1, spine);
      box(s, x, y + 1, z0, x + 1, y + room, z1, spine);
      x += 2;
    } else {
      const wide = roll > 0.82 && x + 2 <= x1 ? 2 : 1;
      box(s, x, y, z0, x + wide, y + room - (hash(seed, n, 3) < 0.45 ? 1 : 0), z1, spine);
      x += wide;
    }
  }
}

/** A padded seat between two arms with a tall soft back. `half` is the seat's half width in cells. */
function upholstered(id: string, half: number, cloth: number, cushion: number, seats: readonly (readonly [number, number])[]): VoxelGrid {
  const s = sculpt(id, S, half + 2, 12, 5);
  quad(s, half, 0, 3, half + 1, 1, 4, B.darkwood);
  box(s, -half - 1, 1, -5, half + 1, 3, 5, B.darkwood);
  box(s, -half, 3, -3, half, 4, 5, cloth);
  for (const [a, b] of seats) box(s, a, 4, -3, b, 5, 5, cushion);
  box(s, -half - 1, 3, -5, half + 1, 10, -3, cloth);
  box(s, -half, 10, -5, half, 11, -3, cloth);
  for (const x of [-half - 2, half]) {
    box(s, x, 1, -5, x + 2, 7, 5, cloth);
    box(s, x, 7, -4, x + 2, 8, 5, B.timber);
  }
  return finish(s);
}

export function armchair(): VoxelGrid {
  return upholstered("armchair", 4, B.tileDark, B.tile, [[-4, 4]]);
}

export function sofa(): VoxelGrid {
  return upholstered("sofa", 9, B.clothRose, B.clothLilac, [[-9, 0], [0, 9]]);
}

export function stool(): VoxelGrid {
  const s = sculpt("stool", S, 2, 5);
  quad(s, 1, 0, 1, 2, 4, 2, B.darkwood);
  box(s, -2, 2, -1, 2, 3, 1, B.darkwood);
  box(s, -2, 4, -2, 2, 5, 2, B.timber);
  return finish(s);
}

export function floorCushion(): VoxelGrid {
  const s = sculpt("floor-cushion", 0.0625, 6, 2);
  disc(s, 0, 0, 6, 6, 0, 1, B.clothRose, 5);
  disc(s, 0, 0, 5, 5, 1, 2, B.clothRose, 4);
  box(s, -2, 1, -2, 2, 2, 2, B.clothLilac);
  return finish(s);
}

/** A plank top with a darker edge line under it. */
function top(s: Sculpt, hx: number, hz: number, y: number): void {
  box(s, -hx, y, -hz, hx, y + 1, hz, B.timber);
  box(s, -hx + 1, y - 1, -hz + 1, hx - 1, y, hz - 1, B.darkwood);
}

/** An open book lying flat: two pale pages either side of its spine. */
function openBook(s: Sculpt, x: number, y: number, z: number, cover: number): void {
  box(s, x, y, z, x + 5, y + 1, z + 3, cover);
  box(s, x, y, z, x + 2, y + 1, z + 3, B.plaster);
  box(s, x + 3, y, z, x + 5, y + 1, z + 3, B.plaster);
}

export function carrel(): VoxelGrid {
  const s = sculpt("carrel", E, 5, 12, 3);
  box(s, -4, 5, -3, 4, 6, 3, B.timber);
  for (const x of [-5, 4]) {
    box(s, x, 0, -3, x + 1, 11, -1, B.darkwood);
    box(s, x, 0, -1, x + 1, 9, 3, B.timber);
    box(s, x, 9, -1, x + 1, 10, 1, B.timber);
  }
  box(s, -4, 2, -3, 4, 11, -2, B.plank);
  box(s, -5, 11, -3, 5, 12, -1, B.darkwood);
  // A shelf of the reader's own books.
  box(s, -4, 8, -2, 4, 9, -1, B.darkwood);
  shelfRow(s, -4, 1, 9, 2, -2, -1, 41);
  // Small lamp.
  box(s, 3, 6, -2, 4, 8, -1, B.slate);
  box(s, 2, 7, -1, 4, 8, 0, B.lantern);
  box(s, 2, 8, -2, 4, 9, 0, B.moss);
  openBook(s, -3, 6, 0, B.tile);
  return finish(s);
}

export function tableSmall(): VoxelGrid {
  const s = sculpt("table-small", E, 4, 7, 3);
  top(s, 4, 3, 5);
  box(s, -1, 1, -1, 1, 4, 1, B.darkwood);
  box(s, -3, 0, -1, 3, 1, 1, B.darkwood);
  box(s, -1, 0, -2, 1, 1, 2, B.darkwood);
  return finish(s);
}

export function tableRound(): VoxelGrid {
  const s = sculpt("table-round", E, 6, 8);
  disc(s, 0, 0, 6, 6, 5, 6, B.timber, 2.3);
  disc(s, 0, 0, 4, 4, 4, 5, B.darkwood, 2.3);
  box(s, -1, 1, -1, 1, 4, 1, B.darkwood);
  box(s, -3, 0, -1, 3, 1, 1, B.darkwood);
  box(s, -1, 0, -3, 1, 1, 3, B.darkwood);
  // A couple of books someone left.
  box(s, -3, 6, -1, -1, 7, 2, B.clothRose);
  box(s, -3, 7, -1, -1, 8, 1, B.sandstone);
  return finish(s);
}

/** A green-shaded reading lamp on a brass-dark stem. */
function bankersLamp(s: Sculpt, x: number, y: number): void {
  box(s, x - 1, y, -1, x + 1, y + 1, 1, B.slate);
  box(s, x, y + 1, -1, x + 1, y + 3, 0, B.slate);
  box(s, x - 2, y + 2, -1, x + 2, y + 3, 1, B.lantern);
  box(s, x - 2, y + 3, -1, x + 2, y + 4, 1, B.moss);
}

export function tableLong(): VoxelGrid {
  const s = sculpt("table-long", E, 15, 10, 5);
  box(s, -15, 5, -5, 15, 6, 5, B.timber);
  box(s, -15, 5, -1, -14, 6, 1, B.darkwood);
  box(s, 14, 5, -1, 15, 6, 1, B.darkwood);
  box(s, -14, 4, -3, 14, 5, 3, B.darkwood);
  // Trestles at the two ends only, so eight pairs of knees fit between them.
  for (const x of [-14, 12]) {
    box(s, x, 1, -2, x + 2, 4, 2, B.darkwood);
    box(s, x, 0, -4, x + 2, 1, 4, B.darkwood);
  }
  box(s, -12, 1, -1, 12, 2, 0, B.darkwood);
  bankersLamp(s, -7, 6);
  bankersLamp(s, 7, 6);
  openBook(s, -3, 6, 1, B.clothRose);
  box(s, 11, 6, -3, 13, 7, -1, B.tileDark);
  box(s, -12, 6, 1, -10, 7, 3, B.sandstone);
  return finish(s);
}

export function tableLow(): VoxelGrid {
  const s = sculpt("table-low", E, 5, 5, 4);
  box(s, -5, 2, -4, 5, 3, 4, B.timber);
  quad(s, 3, 0, 2, 5, 2, 4, B.darkwood);
  box(s, -4, 1, -1, 4, 2, 1, B.darkwood);
  box(s, -3, 3, -1, -1, 4, 1, B.tile);
  box(s, 1, 3, 0, 3, 4, 2, B.plaster);
  return finish(s);
}

/** Uprights stay inside the 1.5 m width, so cases set side by side meet face to face. */
function tallCase(id: string, seed: number): VoxelGrid {
  const s = sculpt(id, E, 6, 28, 3);
  box(s, -6, 0, -2, 6, 26, -1, B.darkwood);
  for (const x of [-6, 5]) box(s, x, 0, -1, x + 1, 26, 2, B.timber);
  box(s, -6, 0, -1, 6, 2, 2, B.darkwood);
  [2, 7, 12, 17, 22].forEach((y, row) => {
    box(s, -5, y - 1, -1, 5, y, 2, B.timber);
    shelfRow(s, -5, 5, y, row === 4 ? 3 : 4, -1, 1, seed + row * 13);
  });
  // Cornice.
  box(s, -6, 25, -2, 6, 26, 2, B.timber);
  box(s, -6, 26, -2, 6, 27, 3, B.darkwood);
  box(s, -6, 27, -2, 6, 28, 2, B.timber);
  return finish(s);
}

// The same joinery with the books put away differently, so a long wall does not repeat itself.
export const bookcaseTall = (): VoxelGrid => tallCase("bookcase-tall", 200);
export const bookcaseTallB = (): VoxelGrid => tallCase("bookcase-tall-b", 517);
export const bookcaseTallC = (): VoxelGrid => tallCase("bookcase-tall-c", 881);

export function bookcaseLow(): VoxelGrid {
  const s = sculpt("bookcase-low", E, 6, 10, 3);
  box(s, -5, 0, -1, 5, 8, 1, B.darkwood);
  for (const x of [-6, 5]) box(s, x, 0, -3, x + 1, 8, 3, B.timber);
  box(s, -5, 0, -3, 5, 1, 3, B.darkwood);
  box(s, -5, 4, -3, 5, 5, 3, B.timber);
  box(s, -6, 8, -3, 6, 9, 3, B.plank);
  box(s, -4, 9, -2, -1, 10, 1, B.tileDark);
  [1, 5].forEach((y, row) => {
    shelfRow(s, -5, 5, y, 3, 1, 2, 300 + row);
    shelfRow(s, -5, 5, y, 3, -2, -1, 310 + row);
  });
  return finish(s);
}

export function floorLamp(): VoxelGrid {
  const s = sculpt("floor-lamp", E, 2, 14);
  box(s, -2, 0, -2, 2, 1, 2, B.darkwood);
  box(s, -1, 1, -1, 0, 10, 0, B.slate);
  box(s, -2, 10, -2, 2, 13, 2, B.window);
  quad(s, 1, 10, 1, 2, 13, 2, B.darkwood);
  box(s, -2, 13, -2, 2, 14, 2, B.timber);
  return finish(s);
}

export function bookCart(): VoxelGrid {
  const s = sculpt("book-cart", E, 4, 8, 2);
  for (const x of [-4, 3]) {
    box(s, x, 0, -2, x + 1, 1, -1, B.slate);
    box(s, x, 0, 1, x + 1, 1, 2, B.slate);
    box(s, x, 1, -2, x + 1, 8, 2, B.timber);
  }
  box(s, -3, 1, -2, 3, 2, 2, B.plank);
  box(s, -3, 4, -2, 3, 5, 2, B.plank);
  shelfRow(s, -3, 3, 2, 2, -1, 1, 77);
  shelfRow(s, -3, 3, 5, 3, -1, 1, 91);
  return finish(s);
}

/** Land as a few round patches on the sphere: a direction from its centre, and how wide an angle each covers. */
const LANDS: readonly (readonly [number, number, number, number])[] = [
  [-0.5, 0.45, 0.74, 0.68], [0.75, -0.35, 0.56, 0.55], [0, 0.2, -1, 0.8],
];

export function globe(): VoxelGrid {
  const s = sculpt("globe", 0.0625, 8, 19, 4);
  disc(s, 0, 0, 4, 4, 0, 1, B.darkwood, 3);
  box(s, -1, 1, -1, 1, 6, 1, B.darkwood);
  const cy = 12, r = 4.2;
  for (let y = cy - 5; y < cy + 5; y++)
    for (let z = -4; z < 4; z++)
      for (let x = -5; x < 5; x++) {
        const dx = x + 0.5, dy = y + 0.5 - cy, dz = z + 0.5;
        const d = Math.hypot(dx, dy, dz);
        if (d > r) continue;
        const land = LANDS.some(([ax, ay, az, angle]) => (dx * ax + dy * ay + dz * az) / (d * Math.hypot(ax, ay, az)) > Math.cos(angle));
        put(s, x, y, z, land ? B.sandstone : B.tile);
      }
  // Half a meridian from pole to pole, leaning with the axis it carries.
  const tilt = 0.41;
  const at = (angle: number, radius: number): [number, number] => [Math.floor(Math.sin(angle) * radius), Math.floor(cy + Math.cos(angle) * radius)];
  for (let i = 0; i <= 40; i++) {
    const [x, y] = at(tilt + Math.PI + (i / 40) * Math.PI, 5.8);
    box(s, x, y, -1, x + 1, y + 1, 1, B.timber);
  }
  for (const pole of [tilt, tilt + Math.PI]) {
    for (const radius of [4.5, 5.2]) {
      const [x, y] = at(pole, radius);
      box(s, x, y, -1, x + 1, y + 1, 1, B.slate);
    }
  }
  // The stem meets the ring at its lowest point.
  box(s, -1, 5, -1, 1, 7, 1, B.darkwood);
  return finish(s);
}
