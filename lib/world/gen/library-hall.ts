/**
 * The Library: the old two storey reading house, grown to 34 by 26 metres. A hipped roof wraps the whole body, the hall
 * rises through it under a great hip and gable roof, and a balcony runs the length of the front.
 * Built in 0.25 m cells with the front door on +z. The island turns it to face north.
 */
import { AIR, B } from "../blocks";
import type { PropKind, Rot } from "../contracts";
import { hash3 } from "../voxel/noise";
import { doorAt, hipRoof, railing, Site, stoneLantern, stonework, stoneSteps, windowAt, type Model, type Rect } from "./buildings";

/** The whole building, the hall's raised storey, and the middle of the door. */
const BODY: Rect = { x0: 8, z0: 8, x1: 143, z1: 111 };
const UPPER: Rect = { x0: 35, z0: 32, x1: 116, z1: 87 };
const MID = 76;
const WEST = UPPER.x0, EAST = UPPER.x1;
/** The top floor cells of the ground floor and of the gallery. */
const GROUND = 2, GALLERY = 20;
/** The tops of the outer walls and of the raised storey, and the front of the veranda. */
const EAVES = 32, PLATE = 52, DECK = 123;
/** The lower roof: how far it reaches past the walls, the row it starts on and how much it climbs. */
const EAVE = 8, SKIRT = 31, RISE = 9;
/** The eave lifts steeply at first, so its tiles show from the path, then eases up to the hall. */
const LIP = 8, LIP_RISE = 5;
/** Cells mirrored across the building's middle. */
const flip = (x: number) => 2 * MID - 1 - x;

/** The boards indoors: a quiet dark brown, with every third one only a shade warmer. */
const board = (z: number) => (Math.floor(z / 4) % 3 ? B.darkwood : B.soilDark);

type Face = "front" | "back" | "left" | "right";

/** A block on one face of a rectangle, `out` cells proud of it. u runs along the face. */
function pin(s: Site, r: Rect, face: Face, u: number, y: number, out: number, block: number): void {
  if (face === "front") s.set(u, y, r.z1 + out, block);
  else if (face === "back") s.set(u, y, r.z0 - out, block);
  else if (face === "right") s.set(r.x1 + out, y, u, block);
  else s.set(r.x0 - out, y, u, block);
}

/**
 * One storey of one face: plaster between two beams, a proud post at each of `posts` and the old amber window at each of
 * `windows` (its left cell).
 */
function storey(s: Site, r: Rect, face: Face, y0: number, y1: number, posts: readonly number[], windows: readonly number[], sill: number, h: number): void {
  const [from, to] = face === "front" || face === "back" ? [r.x0, r.x1] : [r.z0, r.z1];
  s.phase("Walls");
  for (let u = from; u <= to; u++) for (let y = y0; y <= y1; y++) pin(s, r, face, u, y, 0, B.plaster);
  s.phase("Frame");
  for (let u = from; u <= to; u++)
    for (const y of [y0, sill - 2, Math.min(y1, sill + h + 1), y1]) for (const out of [0, 1]) pin(s, r, face, u, y, out, B.timber);
  for (const p of posts) for (let y = y0; y <= y1; y++) for (const u of [p, p + 1]) for (const out of [0, 1]) pin(s, r, face, u, y, out, B.timber);
  for (const u of windows) windowAt(s, r, face, u, sill, 4, h);
}

/** Posts on the front, set out from the middle: nine or ten cells apart, with a wider bay at the door. */
const FRONT_POSTS = [8, 17, 26, 35, 44, 53, 63].flatMap((x) => [x, flip(x + 1)]);
const BAY_WINDOWS = [12, 20, 29, 38, 47, 57].flatMap((x) => [x, flip(x + 3)]);
/** Down the sides: posts under the arcade's, and a pair of windows between each two. */
const SIDE_POSTS = [8, 27, 43, 59, 75, 91, 110];
const pairs = (centres: readonly number[]) => centres.flatMap((c) => [c - 5, c + 2]);
const SIDE_WINDOWS = pairs([18, 35, 51, 67, 83, 100]);

function shell(s: Site): void {
  const r = BODY;
  s.phase("Footing");
  stonework(s, r.x0 - 1, 0, r.z0 - 1, r.x1 + 1, GROUND, r.z1 + 1);
  stonework(s, r.x0 - 1, 0, r.z1 + 2, r.x1 + 1, GROUND, DECK);
  s.phase("Floor");
  for (let z = r.z0 + 1; z <= DECK; z++)
    for (let x = r.x0; x <= r.x1; x++) s.set(x, GROUND, z, z < r.z1 ? board(z) : Math.floor(z / 4) % 2 ? B.timber : B.plank);

  for (const [y0, y1, sill, h] of [[GROUND + 1, GALLERY - 1, 7, 8], [GALLERY, EAVES, 24, 6]] as const) {
    storey(s, r, "front", y0, y1, FRONT_POSTS, BAY_WINDOWS, sill, h);
    const low = y0 < GALLERY;
    const back = low ? BAY_WINDOWS : [...BAY_WINDOWS, ...pairs([MID])];
    storey(s, r, "back", y0, y1, [...FRONT_POSTS, 67, flip(68)], back, sill, h);
    storey(s, r, "right", y0, y1, SIDE_POSTS, SIDE_WINDOWS, sill, h);
    // The garden door takes the place of one pair downstairs.
    storey(s, r, "left", y0, y1, SIDE_POSTS, low ? SIDE_WINDOWS.filter((z) => z < 58 || z > 72) : SIDE_WINDOWS, sill, h);
  }

  // The gallery floor along both wings and across the back.
  s.phase("Floor");
  for (let z = r.z0 + 1; z < r.z1; z++) {
    s.box(r.x0 + 1, GALLERY, z, WEST, GALLERY, z, board(z));
    s.box(EAST, GALLERY, z, r.x1 - 1, GALLERY, z, board(z));
    if (z <= 28) s.box(WEST + 1, GALLERY, z, EAST - 1, GALLERY, z, board(z));
    // Warm planks underneath, so the dark boards do not make a dark ceiling.
    s.box(r.x0 + 1, GALLERY - 1, z, WEST - 2, GALLERY - 1, z, B.plank);
    s.box(EAST + 2, GALLERY - 1, z, r.x1 - 1, GALLERY - 1, z, B.plank);
    if (z < 27) s.box(WEST - 1, GALLERY - 1, z, EAST + 1, GALLERY - 1, z, B.plank);
  }
  s.phase("Frame");
  for (const x of [WEST - 1, EAST]) {
    for (let z = 27; z <= 91; z += 16) s.box(x, GROUND + 1, z, x + 1, SKIRT + RISE, z + 1, B.timber);
    s.box(x, GALLERY - 1, r.z0 + 1, x + 1, GALLERY - 1, r.z1 - 14, B.darkwood);
  }
  s.box(WEST + 1, GALLERY - 1, 27, EAST - 1, GALLERY - 1, 28, B.darkwood);
  for (const x of [55, flip(56)]) s.box(x, GROUND + 1, 27, x + 1, GALLERY - 2, 28, B.timber);

  // The hall's raised storey, with a band of paired windows all round.
  const y0 = SKIRT + RISE;
  const posts = [35, 49, 63].flatMap((x) => [x, flip(x + 1)]);
  const windows = pairs([43, 57, flip(57), flip(43)]).concat(pairs([MID - 4, MID + 4]));
  const sides = [32, 45, 59, 72, 86];
  for (const face of ["front", "back"] as const) storey(s, UPPER, face, y0, PLATE, posts, windows, y0 + 2, 5);
  for (const face of ["left", "right"] as const) storey(s, UPPER, face, y0, PLATE, sides, pairs([39, 52, 66, 80]), y0 + 2, 5);
}

function doors(s: Site): void {
  const r = BODY;
  doorAt(s, r, "front", MID - 6, GROUND + 1, 12, 14);
  // Above it a closed pair of doors, since the hall is open behind them.
  s.phase("Frame");
  s.box(MID - 5, GALLERY + 1, r.z1 + 1, MID + 4, GALLERY + 10, r.z1 + 1, B.darkwood);
  s.box(MID - 4, GALLERY + 1, r.z1 + 1, MID - 2, GALLERY + 9, r.z1 + 1, B.soilDark);
  s.box(MID + 1, GALLERY + 1, r.z1 + 1, MID + 3, GALLERY + 9, r.z1 + 1, B.soilDark);
  s.set(MID - 1, GALLERY + 5, r.z1 + 2, B.gold);
  s.set(MID, GALLERY + 5, r.z1 + 2, B.gold);
  // The ways on to the balcony, and the door to the reading garden.
  for (const x of [19, flip(24)]) doorAt(s, r, "front", x, GALLERY + 1, 6, 10);
  doorAt(s, r, "left", 63, GROUND + 1, 8, 11);
}

/** Two open flights inside the front wall, climbing outwards from beside the door to the side galleries. */
function stairs(s: Site): void {
  const front = BODY.z1 - 1, inner = BODY.z1 - 12;
  for (let k = 1; k <= 17; k++) {
    const x = MID + 6 + (k - 1) * 2;
    for (const x0 of [x, flip(x + 1)]) {
      s.phase("Floor");
      s.box(x0, GROUND + k, inner, x0 + 1, GROUND + k, front, B.plank);
      s.phase("Frame");
      for (const z of [inner, front]) s.box(x0, GROUND + k - 1, z, x0 + 1, GROUND + k - 1, z, B.darkwood);
      s.phase("Finishing");
      if (k > 1) s.box(x0, GROUND + k + 3, inner, x0 + 1, GROUND + k + 4, inner, B.timber);
      if (k % 4 === 2) s.box(x0, GROUND + k + 1, inner, x0, GROUND + k + 2, inner, B.darkwood);
    }
  }
  railing(s, WEST, 29, WEST, inner - 1, GALLERY + 1);
  railing(s, EAST, 29, EAST, inner - 1, GALLERY + 1);
  railing(s, WEST, 28, EAST, 28, GALLERY + 1);
}

/** The long veranda on its row of posts, with a balcony on top of it and a porch of its own at the door. */
function veranda(s: Site): void {
  const r = BODY;
  s.phase("Floor");
  s.box(r.x0 - 1, GALLERY, r.z1 + 2, r.x1 + 1, GALLERY, DECK, B.plank);
  s.phase("Frame");
  s.box(r.x0 - 1, GALLERY - 1, DECK, r.x1 + 1, GALLERY - 1, DECK, B.timber);
  const entrance = [64, flip(65)];
  for (const x of FRONT_POSTS) {
    const wide = x === 63 || x === flip(64);
    const [x0, x1] = wide ? (x < MID ? [x, x + 2] : [x - 1, x + 1]) : [x, x + 1];
    const z0 = wide ? DECK - 2 : DECK - 1;
    s.box(x0, GROUND + 1, z0, x1, GALLERY - 1, DECK, B.timber);
    s.box(x0, GROUND + 1, z0, x1, GROUND + 2, DECK, B.stone);
    // Brackets under the beam.
    s.box(x0, GALLERY - 3, z0 - 1, x1, GALLERY - 2, z0 - 1, B.timber);
    for (const side of [x0 - 1, x1 + 1]) s.set(side, GALLERY - 2, DECK, B.timber);
    s.box(x0 - 1, GALLERY - 2, DECK, x0 - 1, GALLERY - 2, DECK, B.timber);
  }
  // Rails between the posts, all but the entrance.
  const west = FRONT_POSTS.filter((x) => x < MID).sort((a, b) => a - b);
  for (let n = 0; n < west.length - 1; n++)
    for (const [a, b] of [[west[n] + 2, west[n + 1] - 1], [flip(west[n + 1] - 1), flip(west[n] + 2)]]) railing(s, a, DECK, b, DECK, GROUND + 1);
  railing(s, r.x0 - 1, DECK, r.x1 + 1, DECK, GALLERY + 1);
  for (const x of [r.x0 - 1, r.x1 + 1]) railing(s, x, r.z1 + 2, x, DECK, GALLERY + 1);
  stoneSteps(s, MID - 10, MID + 9, DECK + 1, GROUND + 1);
  for (const x of [MID - 14, MID + 13]) stoneLantern(s, x, 0, DECK + 3);
  // The entrance posts carry on past the balcony to a small upturned roof.
  s.phase("Frame");
  for (const x of entrance) s.box(x - 1, GALLERY + 1, DECK - 2, x, EAVES + 3, DECK - 1, B.timber);
  s.box(entrance[0] - 1, EAVES + 3, DECK - 2, entrance[1], EAVES + 3, DECK - 1, B.timber);
  hipRoof(s, { r: { x0: entrance[0] - 1, z0: r.z1 + 4, x1: entrance[1], z1: DECK - 1 }, plate: EAVES + 4, eave: 4, upturn: true, gable: 12 });
  // A plain open book hanging over the steps: two cream pages either side of a dark spine.
  s.phase("Finishing");
  s.box(71, 15, DECK, 80, 18, DECK, B.darkwood);
  s.box(75, 18, DECK - 1, 76, 18, DECK - 1, B.darkwood);
  for (const x of [72, 77]) s.box(x, 16, DECK + 1, x + 2, 17, DECK + 1, B.plaster);
  for (const x of [22, 40, 58, flip(58), flip(40), flip(22)]) {
    s.box(x, GALLERY - 3, DECK, x, GALLERY - 2, DECK, B.darkwood);
    s.box(x - 1, GALLERY - 6, DECK - 1, x, GALLERY - 4, DECK, B.lantern);
  }
}

/** Turned up eave corners, the same as the other roofs of the world. */
function upturn(s: Site, outer: Rect, base: number): void {
  for (const [cx, dx] of [[outer.x0, 1], [outer.x1, -1]] as const)
    for (const [cz, dz] of [[outer.z0, 1], [outer.z1, -1]] as const) {
      for (let n = 0; n < 7; n++) {
        const tile = n < 4 ? B.tile : B.tileDark;
        s.set(cx + n * dx, base + 2, cz, tile);
        s.set(cx, base + 2, cz + n * dz, tile);
      }
      for (let n = 0; n < 3; n++) {
        s.set(cx + n * dx, base + 3, cz, B.tile);
        s.set(cx, base + 3, cz + n * dz, B.tile);
      }
      s.box(Math.min(cx, cx - dx), base + 2, Math.min(cz, cz - dz), Math.max(cx, cx - dx), base + 5, Math.max(cz, cz - dz), B.timber);
    }
}

function roofs(s: Site): void {
  const r = BODY;
  s.phase("Roof");
  // The lower roof: hipped all round the body, climbing to meet the hall's raised walls.
  const outer: Rect = { x0: r.x0 - EAVE, z0: r.z0 - EAVE, x1: r.x1 + EAVE, z1: r.z1 + EAVE };
  const climb = (d: number, margin: number) => (d < LIP ? Math.floor((d * LIP_RISE) / LIP) : Math.min(RISE, LIP_RISE + Math.floor(((d - LIP) * (RISE - LIP_RISE)) / (margin - LIP))));
  const marginX = UPPER.x0 - outer.x0, marginZ = UPPER.z0 - outer.z0;
  for (let z = outer.z0; z <= outer.z1; z++)
    for (let x = outer.x0; x <= outer.x1; x++) {
      if (x > UPPER.x0 && x < UPPER.x1 && z > UPPER.z0 && z < UPPER.z1) continue;
      const dx = Math.min(x - outer.x0, outer.x1 - x), dz = Math.min(z - outer.z0, outer.z1 - z);
      const kx = climb(dx, marginX), kz = climb(dz, marginZ);
      const k = Math.min(kx, kz);
      // Timber along the eaves, up the hips and where the roof meets the hall.
      const meets = x >= UPPER.x0 - 2 && x <= UPPER.x1 + 2 && z >= UPPER.z0 - 2 && z <= UPPER.z1 + 2;
      const hip = Math.abs(dx - dz) < 2 && dx < marginZ;
      const tile = Math.min(dx, dz) < 2 || meets || hip ? B.timber : Math.floor(Math.min(dx, dz) / 3) % 2 ? B.tile : B.tileDark;
      s.set(x, SKIRT + k, z, tile);
      s.set(x, SKIRT + k + 1, z, tile);
    }
  upturn(s, outer, SKIRT);
  // A skirt of tiles between the storeys, round the sides and back.
  for (let n = 1; n <= 5; n++) {
    const y = n <= 2 ? GALLERY : n <= 4 ? GALLERY - 1 : GALLERY - 2;
    const up = n === 3 || n === 5 ? y + 1 : y;
    const tile = n === 5 ? B.timber : n % 2 ? B.tile : B.tileDark;
    s.box(r.x0 - 1 - n, y, r.z0 - 1 - n, r.x1 + 1 + n, up, r.z0 - 1 - n, tile);
    s.box(r.x0 - 1 - n, y, r.z0 - 1 - n, r.x0 - 1 - n, up, r.z1, tile);
    s.box(r.x1 + 1 + n, y, r.z0 - 1 - n, r.x1 + 1 + n, up, r.z1, tile);
  }
  // The great roof, its ridge running across the front.
  hipRoof(s, { r: UPPER, plate: PLATE, eave: 5, upturn: true, gable: 40 });
  // The hearth's chimney stands against the back wall and clears the lower roof.
  s.phase("Finishing");
  stonework(s, MID - 6, 0, r.z0 - 5, MID + 5, SKIRT + 12, r.z0 - 1);
  s.box(MID - 7, SKIRT + 13, r.z0 - 6, MID + 6, SKIRT + 13, r.z0, B.slate);
  for (const x of [MID - 5, MID + 3]) s.box(x, SKIRT + 14, r.z0 - 4, x + 1, SKIRT + 15, r.z0 - 3, B.stone);
  s.box(MID - 6, SKIRT + 16, r.z0 - 5, MID + 5, SKIRT + 16, r.z0 - 2, B.tileDark);
}

/* ── Inside: the structure ─────────────────────────────────────────────── */

const SPINES = [B.clothRose, B.tileDark, B.sandstone, B.moss, B.tile, B.brick, B.plaster, B.clothLilac, B.soilDark, B.vermilion, B.clothMint] as const;

/** The standing height on the ground floor and on the gallery, and the height of the hall's beams. */
const FLOOR = GROUND + 1, LOFT = GALLERY + 1, BEAM = 32;
/** Where the booths stand along the west wing, and the gallery's window bays. */
const BOOTHS = [51, 67, 83, 99];
const BAYS = [15, 31, 47, 63, 79, 95];
/** Table centres, in cells. */
const LONG = [41, 61, 81];
const ROUND = [40, 62, 84];

/** Colours a patch of floor without raising it. */
function carpet(s: Site, x0: number, z0: number, x1: number, z1: number, y: number, edge: number, field: number): void {
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) s.set(x, y, z, x === x0 || x === x1 || z === z0 || z === z1 ? edge : field);
}

function roundRug(s: Site, cx: number, cz: number, radius: number, edge: number, field: number): void {
  for (let z = cz - radius; z < cz + radius; z++)
    for (let x = cx - radius; x < cx + radius; x++) {
      const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz);
      if (d <= radius) s.set(x, GROUND, z, d > radius - 1.3 ? edge : field);
    }
}

/** A hanging lamp whose glass starts `bottom` cells up, on a cord from `top`. */
function lamp(s: Site, x: number, z: number, bottom: number, top: number): void {
  s.box(x, bottom + 3, z, x, top, z, B.darkwood);
  s.box(x - 1, bottom + 2, z - 1, x + 2, bottom + 2, z + 2, B.slate);
  s.box(x - 1, bottom, z - 1, x + 2, bottom + 1, z + 2, B.lantern);
}

function plant(s: Site, x: number, y: number, z: number): void {
  s.box(x, y, z, x + 1, y + 1, z + 1, B.brick);
  s.box(x, y + 2, z, x + 1, y + 2, z + 1, B.leaf);
  s.box(x + 1, y + 3, z, x + 1, y + 4, z, B.leafDark);
  s.set(x, y + 3, z + 1, B.leaf);
}

/** A paper screen in a dark frame. */
function screen(s: Site, x0: number, z0: number, x1: number, z1: number): void {
  s.phase("Walls");
  for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++) {
      const u = x0 === x1 ? z - z0 : x - x0;
      const end = x0 === x1 ? z === z1 : x === x1;
      for (let y = FLOOR; y <= FLOOR + 9; y++) s.set(x, y, z, end || u % 5 === 0 || y === FLOOR || y === FLOOR + 4 || y === FLOOR + 9 ? B.darkwood : B.plaster);
    }
}

/** A ladder leaning on a run of books, from the floor to its top shelf. */
function ladder(s: Site, x: number): void {
  s.phase("Finishing");
  const top = FLOOR + 13;
  for (let y = FLOOR; y <= top; y++) {
    const z = 13 - Math.floor((y - FLOOR) / 5);
    for (const at of [x, x + 3]) {
      s.set(at, y, z, B.timber);
      // Overlap where it steps back, so the rails stay one piece.
      if ((y - FLOOR) % 5 === 4 && y < top) s.set(at, y, z - 1, B.timber);
    }
    if ((y - FLOOR) % 2 === 1) s.box(x + 1, y, z, x + 2, y, z, B.goldwood);
  }
}

/** A booth for four against the west wall: two padded benches with high backs, a table by the window and a low roof. */
function booth(s: Site, z: number, cloth: number): void {
  const z0 = z - 6, z1 = z + 6, mouth = 134;
  s.phase("Finishing");
  for (const [back, seat0, seat1] of [[z0, z0 + 1, z0 + 3], [z1, z1 - 3, z1 - 1]] as const) {
    s.box(mouth, FLOOR, back, BODY.x1 - 1, FLOOR + 5, back, B.darkwood);
    s.box(mouth, FLOOR + 6, back, BODY.x1 - 1, FLOOR + 6, back, B.timber);
    s.box(mouth, FLOOR + 7, back, mouth, FLOOR + 10, back, B.darkwood);
    s.box(mouth, FLOOR, seat0, BODY.x1 - 1, FLOOR, seat1, B.darkwood);
    s.box(mouth, FLOOR + 1, seat0, BODY.x1 - 1, FLOOR + 1, seat1, cloth);
  }
  s.box(141, FLOOR, z, 141, FLOOR + 1, z, B.darkwood);
  s.box(140, FLOOR + 2, z - 1, BODY.x1 - 1, FLOOR + 2, z + 1, B.timber);
  s.box(140, FLOOR + 3, z - 1, 141, FLOOR + 3, z, B.plaster);
  s.set(142, FLOOR + 3, z + 1, cloth);
  s.phase("Roof");
  s.box(mouth, FLOOR + 11, z0, BODY.x1 - 1, FLOOR + 11, z1, B.timber);
  s.box(mouth, FLOOR + 11, z0, mouth, FLOOR + 11, z1, B.darkwood);
  s.phase("Finishing");
  s.box(140, FLOOR + 10, z, 140, FLOOR + 10, z, B.darkwood);
  s.box(139, FLOOR + 8, z - 1, 141, FLOOR + 9, z + 1, B.lantern);
}

function hearth(s: Site): void {
  s.phase("Walls");
  stonework(s, 66, FLOOR, 9, 85, LOFT - 2, 11);
  s.box(71, FLOOR, 9, 80, FLOOR + 5, 11, AIR);
  s.box(71, FLOOR, 9, 80, FLOOR + 5, 9, B.soilDark);
  // Two ranks of flames, the tall ones behind, over crossed logs.
  [2, 4, 5, 6, 5, 6, 4, 2].forEach((height, n) => s.box(72 + n, FLOOR, 9, 72 + n, FLOOR + height - 1, 9, height > 3 ? B.lantern : B.vermilion));
  [1, 3, 2, 4, 4, 2, 3, 1].forEach((height, n) => s.box(72 + n, FLOOR, 10, 72 + n, FLOOR + height - 1, 10, height > 2 ? B.lantern : B.vermilion));
  s.box(72, FLOOR, 11, 79, FLOOR, 11, B.darkwood);
  for (const x of [73, 77]) s.box(x, FLOOR + 1, 11, x + 1, FLOOR + 1, 11, B.soilDark);
  s.phase("Finishing");
  s.box(65, FLOOR + 7, 9, 86, FLOOR + 7, 12, B.darkwood);
  // An open book carved over the mantel.
  s.box(70, FLOOR + 9, 12, 81, FLOOR + 13, 12, B.darkwood);
  s.box(71, FLOOR + 10, 13, 80, FLOOR + 12, 13, B.plaster);
  s.box(75, FLOOR + 10, 13, 76, FLOOR + 11, 13, B.sandstone);
  s.box(75, FLOOR + 12, 13, 76, FLOOR + 12, 13, AIR);
  s.box(71, FLOOR + 9, 13, 80, FLOOR + 9, 13, B.goldwood);
  s.box(66, GROUND, 12, 85, GROUND, 14, B.slate);
}

/** Books from the tops of the tall cases up to the gallery, either side of the hearth. */
function topShelves(s: Site): void {
  s.phase("Finishing");
  for (const [x0, x1] of [[36, 65], [86, 115]] as const)
    for (let x = x0; x <= x1; x++)
      for (let z = 9; z <= 10; z++) {
        s.set(x, FLOOR + 14, z, B.timber);
        for (let y = FLOOR + 15; y < GALLERY; y++) s.set(x, y, z, (x - x0) % 8 === 0 ? B.timber : SPINES[Math.floor(hash3(x, y >> 2, 3, 91) * SPINES.length)]);
      }
}

/** Tie beams on the posts and three long beams to hang the lamps from, with a beam under each raised wall. */
function timbers(s: Site): void {
  s.phase("Frame");
  for (const x of [52, 75, 98]) s.box(x, BEAM, BODY.z0 + 1, x + 1, BEAM, BODY.z1 - 1, B.darkwood);
  for (let z = 27; z <= 91; z += 16) s.box(WEST + 1, BEAM, z, EAST - 1, BEAM, z + 1, B.darkwood);
  const high = SKIRT + RISE;
  for (const z of [UPPER.z0, UPPER.z1]) s.box(WEST + 1, high - 1, z, EAST - 1, high - 1, z, B.darkwood);
  // Joists under the gallery.
  for (let z = 17; z <= 97; z += 16) {
    s.box(BODY.x0 + 1, GALLERY - 1, z, WEST - 2, GALLERY - 1, z, B.darkwood);
    s.box(EAST + 2, GALLERY - 1, z, BODY.x1 - 1, GALLERY - 1, z, B.darkwood);
  }
  s.box(WEST + 1, GALLERY - 1, 18, EAST - 1, GALLERY - 1, 18, B.darkwood);
}

/** Lines the underside of both roofs with planks and rafters, so nobody looks up at the backs of tiles. */
function ceiling(s: Site): void {
  s.phase("Roof");
  const at = (x: number, y: number, z: number) => s.data[x + s.nx * (z + s.nz * y)];
  for (let z = BODY.z0 + 1; z < BODY.z1; z++)
    for (let x = BODY.x0 + 1; x < BODY.x1; x++) {
      if (((x === UPPER.x0 || x === UPPER.x1) && z >= UPPER.z0 && z <= UPPER.z1) || ((z === UPPER.z0 || z === UPPER.z1) && x >= UPPER.x0 && x <= UPPER.x1)) continue;
      let y = SKIRT;
      while (y < s.ny - 1 && ![B.tile, B.tileDark, B.timber].some((tile) => at(x, y, z) === tile)) y++;
      if (y >= s.ny - 1 || at(x, y - 1, z) !== AIR) continue;
      s.set(x, y - 1, z, x % 8 === 4 ? B.darkwood : B.plank);
    }
}

function inside(s: Site): void {
  s.phase("Floor");
  // One long runner, a rug for every round table and a deep one before the hearth.
  carpet(s, 68, 31, 83, 91, GROUND, B.tileDark, B.clothRose);
  carpet(s, 71, 34, 80, 88, GROUND, B.sandstone, B.clothRose);
  for (const [n, z] of ROUND.entries()) {
    roundRug(s, 53, z, 8, B.darkwood, [B.clothMint, B.clothLilac, B.clothMint][n]);
    roundRug(s, 99, z, 8, B.darkwood, [B.clothLilac, B.clothMint, B.clothLilac][n]);
  }
  carpet(s, 61, 13, 90, 29, GROUND, B.vermilion, B.clothRose);
  carpet(s, 65, 15, 86, 27, GROUND, B.sandstone, B.clothRose);
  carpet(s, 70, 98, 81, 109, GROUND, B.tileDark, B.sandstone);
  for (const [x0, x1] of [[11, 31], [120, 140]] as const) carpet(s, x0, 14, x1, 28, GROUND, B.tileDark, B.clothMint);

  carpet(s, 126, 46, 131, 104, GROUND, B.tileDark, B.sandstone);

  // Runners along the quiet walks of the gallery.
  carpet(s, 13, 14, 16, 104, GALLERY, B.tileDark, B.clothRose);
  carpet(s, 132, 30, 135, 94, GALLERY, B.tileDark, B.clothMint);

  hearth(s);
  topShelves(s);
  timbers(s);
  for (const x of [41, 107]) ladder(s, x);
  // One lamp to a table, hung a little higher, so the fire shows from the door.
  for (const z of LONG) lamp(s, 75, z - 1, FLOOR + 14, BEAM - 1);
  for (const z of ROUND) for (const x of [52, 98]) lamp(s, x, z - 1, FLOOR + 13, BEAM - 1);

  // Two group rooms in the back corners, behind paper screens with a wide way in.
  screen(s, 34, 9, 34, 34);
  screen(s, 117, 9, 117, 34);
  for (const [x0, x1, gap] of [[9, 33, 18], [118, 142, 126]] as const) {
    screen(s, x0, 34, gap - 1, 34);
    screen(s, gap + 8, 34, x1, 34);
    s.phase("Finishing");
    s.box(x0 + 2, FLOOR + 5, 33, x0 + 6, FLOOR + 8, 33, B.goldwood);
    s.box(x0 + 3, FLOOR + 6, 33, x0 + 4, FLOOR + 7, 33, B.plaster);
    lamp(s, (x0 + x1) >> 1, 20, FLOOR + 11, GALLERY - 1);
  }
  for (const [n, z] of BOOTHS.entries()) booth(s, z, [B.clothRose, B.tile, B.clothLilac, B.moss][n]);

  // The librarian's counter, with the card catalogue against the front wall.
  s.phase("Finishing");
  s.box(88, FLOOR, 93, 101, FLOOR + 2, 95, B.darkwood);
  s.box(88, FLOOR + 3, 93, 101, FLOOR + 3, 95, B.plank);
  s.box(90, FLOOR + 4, 94, 91, FLOOR + 4, 94, B.plaster);
  s.box(98, FLOOR + 4, 94, 98, FLOOR + 5, 94, B.lantern);
  for (let x = 100; x <= 112; x++)
    for (let y = FLOOR; y <= FLOOR + 2; y++) s.box(x, y, 109, x, y, 110, x % 3 === 0 ? B.darkwood : y === FLOOR + 1 && x % 3 === 2 ? B.gold : B.goldwood);

  // A rug under each reading spot on the gallery.
  carpet(s, 17, 74, 29, 92, GALLERY, B.tileDark, B.clothLilac);
  carpet(s, 122, 89, 139, 100, GALLERY, B.tileDark, B.clothRose);

  // Window seats down the east gallery.
  for (const [n, z] of BAYS.entries()) {
    s.box(9, LOFT, z, 11, LOFT, z + 7, B.darkwood);
    s.box(9, LOFT + 1, z, 11, LOFT + 1, z + 7, [B.clothRose, B.clothMint, B.clothLilac][n % 3]);
  }
  // The cushion platform over the hearth: one step up, shoes off.
  carpet(s, 44, 9, 71, 21, LOFT, B.timber, B.sandstone);
  s.box(57, LOFT, 9, 58, LOFT, 21, B.goldwood);

  for (const [x, y, z] of [[9, FLOOR, 9], [141, FLOOR, 9], [31, FLOOR, 107], [119, FLOOR, 107], [141, FLOOR, 36], [119, FLOOR, 36], [9, LOFT, 107], [141, LOFT, 107], [9, LOFT, 9], [141, LOFT, 9], [68, FLOOR, 107], [83, FLOOR, 107],
    // By the posts, and three along each gallery.
    [34, FLOOR, 25], [116, FLOOR, 25], [34, FLOOR, 92], [116, FLOOR, 92],
    [9, LOFT, 40], [9, LOFT, 72], [30, LOFT, 94], [141, LOFT, 100], [141, LOFT, 88], [141, LOFT, 29]] as const) plant(s, x, y, z);
  // Pots on the window sills down both long sides.
  for (const [x, z] of [[9, 18], [9, 99], [141, 18], [141, 35], [141, 108]] as const) {
    s.box(x, FLOOR + 2, z - 1, x + 1, FLOOR + 2, z + 2, B.timber);
    plant(s, x, FLOOR + 3, z);
  }
}

/* ── Inside: furniture and seats ───────────────────────────────────────── */

/** Something to stand in the building. x, y and z are in cells; rot turns it as the building's front faces. */
export interface Furnishing { kind: PropKind; x: number; y: number; z: number; rot: Rot; scale?: number }
/** One person's place, in the same cells. `yaw` is the way they face, as an avatar counts it. */
export interface LibrarySeat { id: string; title: string; study: boolean; x: number; y: number; z: number; yaw: number; pose?: "floor" }

const facing = (rot: Rot): number => ((rot + 2) % 4) * (Math.PI / 2);

export function libraryFurniture(): { props: Furnishing[]; seats: LibrarySeat[] } {
  const props: Furnishing[] = [];
  const seats: LibrarySeat[] = [];
  const put = (kind: PropKind, x: number, z: number, rot: Rot = 0, y: number = FLOOR) => void props.push({ kind, x, y, z, rot });
  const seat = (group: string, title: string, study: boolean, x: number, z: number, yaw: number, y: number = FLOOR, pose?: "floor") => {
    const n = seats.filter((other) => other.id.startsWith(`${group}-`)).length;
    seats.push({ id: `${group}-${String.fromCharCode(97 + n)}`, title, study, x, y, z, yaw, ...(pose ? { pose } : {}) });
  };
  const chair = (group: string, title: string, x: number, z: number, rot: Rot, y: number = FLOOR) => {
    put("chair", x, z, rot, y);
    seat(group, title, true, x, z, facing(rot), y);
  };
  let shelf = 0;
  const tall = (x: number, z: number, rot: Rot, y: number = FLOOR) => {
    // Three arrangements, stepped so that no neighbours match, along a run or back to back.
    const kinds = ["bookcase-tall", "bookcase-tall-b", "bookcase-tall-c"] as const;
    put(kinds[[0, 1, 2, 1, 0, 2][shelf++ % 6]], x, z, rot, y);
  };

  // Long tables down the middle, four chairs a side.
  for (const [n, z] of LONG.entries()) {
    put("table-long", 76, z, 1);
    for (const offset of [-5.4, -1.8, 1.8, 5.4]) {
      chair(`long-${n + 1}`, "Long table", 72.6, z + offset, 1);
      chair(`long-${n + 1}`, "Long table", 79.4, z + offset, 3);
    }
  }
  // Round tables either side, for three or four.
  ROUND.forEach((z, row) => {
    for (const [side, x] of [[0, 53], [1, 99]] as const) {
      put("table-round", x, z);
      const places = [[0, -3.8, 0], [0, 3.8, 2], [-3.8, 0, 1], [3.8, 0, 3]] as const;
      for (const [dx, dz, rot] of places.slice(0, (row + side) % 2 ? 3 : 4)) chair(`round-${row * 2 + side + 1}`, "Round table", x + dx, z + dz, rot);
    }
  });
  // Tables for two under the east windows.
  for (const [n, z] of [40, 50, 75, 85, 95, 105].entries()) {
    put("table-small", 11.4, z);
    chair(`pair-${n + 1}`, "Table for two", 11.4, z - 2.4, 0);
    chair(`pair-${n + 1}`, "Table for two", 11.4, z + 2.4, 2);
  }
  // Booths: the benches and table are part of the building.
  for (const [n, z] of BOOTHS.entries())
    for (const [dz, yaw] of [[-3.1, Math.PI], [4.1, 0]] as const)
      for (const x of [135.5, 138.5]) seat(`booth-${n + 1}`, "Booth", true, x, z + dz, yaw);
  // Group rooms.
  for (const [n, x] of [21.5, 130].entries()) {
    put("table-long", x, 21);
    for (const offset of [-5.4, 0, 5.4]) {
      chair(`room-${n + 1}`, "Group room", x + offset, 17.6, 0);
      chair(`room-${n + 1}`, "Group room", x + offset, 24.4, 2);
    }
  }
  // Around the hearth.
  for (const [x, rot] of [[62.4, 1], [89.6, 3]] as const) {
    put("sofa", x, 18.5, rot);
    for (const dz of [-1.7, 1.7]) seat(`hearth-sofa-${rot}`, "Hearth sofa", false, x + (rot === 1 ? 0.2 : -0.2), 18.5 + dz, facing(rot));
    // Far enough off the cushions to sit down from either side of the walk to the fire.
    put("table-low", rot === 1 ? 70 : 82, 18.5, 1);
  }
  for (const [n, [x, z, rot]] of ([[58, 14, 1], [94, 14, 3], [58, 26.5, 1], [94, 26.5, 3]] as const).entries()) {
    put("armchair", x, z, rot);
    seat(`hearth-chair-${n + 1}`, "Hearth armchair", false, x, z, facing(rot));
  }
  for (const x of [58, 94]) put("floor-lamp", x, 21);
  // Warm pools where the gallery hangs low over the wings. Only the lamps nearest the walker are real lights.
  for (const [x, z] of [[30, 66], [30, 92]] as const) put("floor-lamp", x, z);
  // The fire's own light: a lamp shrunk until it is lost among the logs, so it lights from dusk as the lamps do.
  props.push({ kind: "floor-lamp", x: 76, y: FLOOR, z: 10.5, rot: 0, scale: 0.12 });
  // A reading spot on each long side of the gallery.
  for (const [n, [x, z, rot]] of ([[20, 84, 1], [137, 94.5, 3]] as const).entries()) {
    put("armchair", x, z, rot, LOFT);
    seat(`gallery-${n + 1}`, "Gallery armchair", false, x, z, facing(rot), LOFT);
    // A side table and lamp, leaving the way along the gallery open.
    put("table-low", x, z + 4.5, 0, LOFT);
    put("floor-lamp", x, z - 4.5, 0, LOFT);
  }
  for (const [x, z] of [[14, 75], [133, 24]] as const) put("floor-lamp", x, z, 0, LOFT);
  // Window seats along the east gallery: the first three hold two.
  for (const [n, z] of BAYS.entries())
    for (const at of n < 3 ? [z + 2, z + 6] : [z + 4]) seat(`window-${n + 1}`, "Window seat", false, 10.4, at, -Math.PI / 2, LOFT);
  // Carrels in two rows along the quiet west gallery.
  for (const [n, z] of [34, 44, 54, 64, 74, 84].entries()) {
    put("carrel", 141.5, z, 3, LOFT);
    chair(`carrel-${2 * n + 1}`, "Study carrel", 139.1, z, 1, LOFT);
    put("carrel", 125, z, 1, LOFT);
    chair(`carrel-${2 * n + 2}`, "Study carrel", 127.4, z, 3, LOFT);
  }
  // Floor cushions round two low tables.
  for (const [n, x] of [51, 65].entries()) {
    const y = LOFT + 1;
    put("table-low", x, 15.5, 0, y);
    for (const [dx, dz] of [[0, -3.6], [0, 3.6], [-4.2, 0], [4.2, 0]] as const) {
      put("floor-cushion", x + dx, 15.5 + dz, 0, y);
      seat(`cushion-${n + 1}`, "Floor cushion", false, x + dx, 15.5 + dz, Math.atan2(dx, dz), y, "floor");
    }
  }

  // Books. Along the hall, back to back, leaving two ways into each wing on each side.
  for (const [hall, wing, out] of [[36, 34, 1], [116, 118, 3]] as const)
    for (const z of [32, 49, 55, 64, 81, 87, 96]) {
      tall(hall, z, out as Rot);
      tall(wing, z, ((out + 2) % 4) as Rot);
    }
  // The back wall, either side of the hearth.
  for (const x of [39, 45, 51, 57, 63]) for (const at of [x, 152 - x]) tall(at, 10, 0);
  // A second run of stacks in the east wing.
  for (const z of [48, 54, 78, 84]) {
    tall(20, z, 3);
    tall(22, z, 1);
  }
  // Group room walls.
  tall(10, 27, 1);
  tall(142, 27, 3);
  // Gallery: the piers between the east windows, and short stacks. The windows along the back stay clear.
  for (const z of [27, 43, 59, 75, 91]) tall(10, z, 1, LOFT);
  for (const z of [35, 67]) for (const x of [20, 26]) {
    tall(x, z - 1, 2, LOFT);
    tall(x, z + 1, 0, LOFT);
  }
  for (const x of [88, 100, 111]) for (const z of [13.5, 19.5]) {
    tall(x - 1, z, 3, LOFT);
    tall(x + 1, z, 1, LOFT);
  }
  // Low cases along the rail where nobody needs the view.
  for (const z of [49, 55, 81, 87]) put("bookcase-low", 33.4, z, 3, LOFT);

  // The way in stays open: the globe stands behind the counter and the carts in the wings.
  put("book-cart", 30, 104, 0);
  put("book-cart", 29, 66, 1);
  put("globe", 106, 95);
  put("book-cart", 106, 30, 0, LOFT);
  return { props, seats };
}

export function libraryHall(): Model {
  const s = new Site(152, 92, 132);
  shell(s);
  doors(s);
  stairs(s);
  inside(s);
  veranda(s);
  roofs(s);
  ceiling(s);
  s.anchor("door", MID, GROUND + 1, BODY.z1);
  s.anchor("inside", MID, GROUND + 1, BODY.z1 - 14);
  s.anchor("porch", MID, GROUND + 1, DECK - 4);
  return s.model();
}
