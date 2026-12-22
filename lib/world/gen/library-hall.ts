/**
 * The Library: the old two storey reading house, grown to 34 by 26 metres. A hipped roof wraps the whole body, the hall
 * rises through it under a great hip and gable roof, and a balcony runs the length of the front.
 * Built in 0.25 m cells with the front door on +z. The island turns it to face north.
 */
import { AIR, B } from "../blocks";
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
    for (let x = r.x0; x <= r.x1; x++) s.set(x, GROUND, z, Math.floor(z / 4) % 2 ? B.timber : B.plank);

  for (const [y0, y1, sill, h] of [[GROUND + 1, GALLERY - 1, 7, 8], [GALLERY, EAVES, 24, 6]] as const) {
    storey(s, r, "front", y0, y1, FRONT_POSTS, BAY_WINDOWS, sill, h);
    const low = y0 < GALLERY;
    const back = low ? BAY_WINDOWS : [...BAY_WINDOWS, ...pairs([MID])];
    storey(s, r, "back", y0, y1, [...FRONT_POSTS, MID - 1], back, sill, h);
    storey(s, r, "right", y0, y1, SIDE_POSTS, SIDE_WINDOWS, sill, h);
    // The garden door takes the place of one pair downstairs.
    storey(s, r, "left", y0, y1, SIDE_POSTS, low ? SIDE_WINDOWS.filter((z) => z < 58 || z > 72) : SIDE_WINDOWS, sill, h);
  }

  // The gallery floor along both wings and across the back.
  s.phase("Floor");
  s.box(r.x0 + 1, GALLERY, r.z0 + 1, WEST, GALLERY, r.z1 - 1, B.plank);
  s.box(EAST, GALLERY, r.z0 + 1, r.x1 - 1, GALLERY, r.z1 - 1, B.plank);
  s.box(WEST + 1, GALLERY, r.z0 + 1, EAST - 1, GALLERY, 28, B.plank);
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
  // A plain open book hanging over the steps.
  s.phase("Finishing");
  s.box(71, 14, DECK, 80, 18, DECK, B.darkwood);
  for (const [x0, x1] of [[72, 74], [77, 79]] as const) {
    s.box(x0, 15, DECK + 1, x1, 17, DECK + 1, B.plaster);
    s.box(x0, 16, DECK + 1, x1, 16, DECK + 1, B.sandstone);
  }
  s.box(75, 14, DECK + 1, 76, 16, DECK + 1, B.vermilion);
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
}

export function libraryHall(): Model {
  const s = new Site(152, 92, 132);
  shell(s);
  doors(s);
  stairs(s);
  veranda(s);
  roofs(s);
  s.anchor("door", MID, GROUND + 1, BODY.z1);
  s.anchor("inside", MID, GROUND + 1, BODY.z1 - 14);
  s.anchor("porch", MID, GROUND + 1, DECK - 4);
  s.anchor("desk-a", 56, GROUND + 1, 74);
  s.anchor("desk-b", 96, GROUND + 1, 74);
  s.anchor("desk-c", 56, GROUND + 1, 44);
  s.anchor("desk-d", 96, GROUND + 1, 44);
  s.anchor("desk-loft", 20, GALLERY + 1, 62);
  return s.model();
}
