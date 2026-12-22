/**
 * The Library: a tall reading hall between two lower wings, with a gallery round three sides and a long veranda.
 * Built in 0.25 m cells with the front door on +z. The island turns it to face north.
 */
import { AIR, B } from "../blocks";
import { doorAt, hipRoof, railing, Site, stoneLantern, stonework, stoneSteps, walls, type Model, type Rect } from "./buildings";

/** The whole building, then the middle of the two arcades and of the door. */
const BODY: Rect = { x0: 8, z0: 8, x1: 143, z1: 111 };
const MID = 76;
const WEST = 35, EAST = 116;
/** The top floor cells of the ground floor and of the gallery. */
const GROUND = 2, GALLERY = 20;
const EAVES = 33, PLATE = 46, DECK = 123;
/** Cells mirrored across the building's middle. */
const flip = (x: number) => 2 * MID - 1 - x;

/** Height of the underside of the wing roofs and of the hall roof above a column of cells. */
const wingRoof = (x: number) => EAVES + 1 + Math.floor((Math.min(x, flip(x)) - BODY.x0) / 6);
const hallRoof = (x: number) => PLATE + Math.floor(Math.min(x - (WEST - 6), EAST + 6 - x) / 4);

/** A real opening with slim bars, too close together to climb through. `along` says which way the wall runs. */
function opening(s: Site, along: "x" | "z", wall: number, u: number, y: number, w: number, h: number): void {
  s.phase("Windows");
  const out = wall < (along === "x" ? s.nz : s.nx) / 2 ? -1 : 1;
  const put = (a: number, b: number, depth: number, block: number) => (along === "x" ? s.set(a, b, depth, block) : s.set(depth, b, a, block));
  for (let a = u - 1; a <= u + w; a++)
    for (let b = y - 1; b <= y + h; b++) {
      const frame = a < u || a >= u + w || b < y || b >= y + h;
      // One or two slim bars: gaps stay too low to walk or jump through.
      const bar = (a - u) % 5 === 4 || (b - y) % 7 === 6;
      put(a, b, wall, frame || bar ? B.darkwood : AIR);
      put(a, b, wall + out, frame && b === y - 1 ? B.timber : AIR);
    }
}

function shell(s: Site): void {
  const r = BODY;
  s.phase("Footing");
  stonework(s, r.x0 - 1, 0, r.z0 - 1, r.x1 + 1, GROUND, r.z1 + 1);
  stonework(s, r.x0 - 1, 0, r.z1 + 2, r.x1 + 1, GROUND, DECK);
  s.phase("Floor");
  for (let z = r.z0 + 1; z <= DECK; z++)
    for (let x = r.x0; x <= r.x1; x++) s.set(x, GROUND, z, Math.floor(z / 4) % 2 ? B.timber : B.plank);
  walls(s, r, GROUND + 1, EAVES, { rail: GALLERY - GROUND - 1 });

  // The ends of the hall rise past the wings into gables.
  for (const z of [r.z0, r.z1]) {
    const out = z === r.z0 ? -1 : 1;
    s.phase("Walls");
    for (let x = r.x0; x <= r.x1; x++) {
      const top = x >= WEST && x <= EAST ? hallRoof(x) : wingRoof(x);
      for (let y = EAVES + 1; y < top; y++) s.set(x, y, z, B.plaster);
    }
    s.phase("Frame");
    s.box(WEST, PLATE - 1, z + out, EAST, PLATE - 1, z + out, B.timber);
    for (const x of [WEST, WEST + 20, flip(WEST + 21), flip(WEST + 1)]) s.box(x, EAVES, z + out, x + 1, hallRoof(x) - 1, z + out, B.timber);
  }

  // The gallery floor along both wings and across the back.
  s.phase("Floor");
  s.box(r.x0 + 1, GALLERY, r.z0 + 1, WEST, GALLERY, r.z1 - 1, B.plank);
  s.box(EAST, GALLERY, r.z0 + 1, r.x1 - 1, GALLERY, r.z1 - 1, B.plank);
  s.box(WEST + 1, GALLERY, r.z0 + 1, EAST - 1, GALLERY, 28, B.plank);
  s.phase("Frame");
  for (const x of [WEST - 1, EAST]) {
    for (let z = 27; z <= 91; z += 16) s.box(x, GROUND + 1, z, x + 1, PLATE - 1, z + 1, B.timber);
    s.box(x, GALLERY - 1, r.z0 + 1, x + 1, GALLERY - 1, r.z1 - 14, B.darkwood);
  }
  s.box(WEST + 1, GALLERY - 1, 27, EAST - 1, GALLERY - 1, 28, B.darkwood);
  for (const x of [55, flip(56)]) s.box(x, GROUND + 1, 27, x + 1, GALLERY - 2, 28, B.timber);

  // High walls over the arcades, pierced by the clerestory.
  for (const x of [WEST, EAST]) {
    s.phase("Walls");
    s.box(x, wingRoof(x), r.z0, x, PLATE, r.z1, B.plaster);
    for (let z = 14; z <= 98; z += 14) opening(s, "z", x, z, 40, 8, 5);
    s.phase("Frame");
    s.box(x, PLATE, r.z0, x, PLATE, r.z1, B.timber);
    s.box(x, 38, r.z0, x, 38, r.z1, B.timber);
  }
}

function openings(s: Site): void {
  const r = BODY;
  // Tall windows down both long sides, one to a bay, on both floors.
  for (const x of [r.x0, r.x1])
    for (let z = 15; z <= 95; z += 16) {
      opening(s, "z", x, z, 7, 8, 10);
      opening(s, "z", x, z, 24, 8, 8);
    }
  for (const x of [16, 24, 46, 58]) {
    opening(s, "x", r.z0, x, 7, 6, 10);
    opening(s, "x", r.z0, flip(x + 5), 7, 6, 10);
  }
  for (const x of [16, 46, 58]) {
    opening(s, "x", r.z0, x, 24, 6, 14);
    opening(s, "x", r.z0, flip(x + 5), 24, 6, 14);
  }
  // The front: great windows over the veranda and a tall one over the door.
  for (const x of [44, 56]) {
    opening(s, "x", r.z1, x, 25, 8, 17);
    opening(s, "x", r.z1, flip(x + 7), 25, 8, 17);
  }
  opening(s, "x", r.z1, MID - 7, 26, 14, 21);
  for (const x of [46, 58]) {
    opening(s, "x", r.z1, x, 7, 6, 9);
    opening(s, "x", r.z1, flip(x + 5), 7, 6, 9);
  }
  doorAt(s, r, "front", MID - 6, GROUND + 1, 12, 14);
  for (const x of [17, flip(25)]) doorAt(s, r, "front", x, GALLERY + 1, 9, 11);
  // The door to the reading garden.
  doorAt(s, r, "left", 62, GROUND + 1, 8, 11);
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

/** The long veranda, with a balcony on top of it at the gallery's height. */
function veranda(s: Site): void {
  const r = BODY;
  s.phase("Floor");
  s.box(r.x0, GALLERY, r.z1 + 1, r.x1, GALLERY, DECK, B.plank);
  s.phase("Frame");
  s.box(r.x0, GALLERY - 1, DECK - 1, r.x1, GALLERY - 1, DECK - 1, B.timber);
  for (const x of [8, 26, 44, 62, 88, 106, 124, 142]) {
    s.box(x, GROUND + 1, DECK - 1, x + 1, GALLERY - 2, DECK, B.timber);
    s.box(x, GROUND + 1, DECK - 1, x + 1, GROUND + 2, DECK, B.stone);
  }
  s.phase("Roof");
  for (let x = r.x0 - 2; x <= r.x1 + 2; x++) {
    const tile = Math.floor(x / 3) % 2 ? B.tile : B.tileDark;
    s.box(x, GALLERY - 1, DECK, x, GALLERY - 1, DECK + 1, tile);
    s.set(x, GALLERY, DECK + 1, B.vermilion);
  }
  railing(s, r.x0, DECK, r.x1, DECK, GALLERY + 1, B.vermilion);
  for (const x of [r.x0, r.x1]) railing(s, x, r.z1 + 2, x, DECK, GALLERY + 1, B.vermilion);
  stoneSteps(s, MID - 14, MID + 13, DECK + 1, GROUND + 1);
  for (const x of [MID - 18, MID + 17]) stoneLantern(s, x, 0, DECK + 3);
  s.phase("Finishing");
  for (const x of [17, 35, 53, 97, 115, 133]) {
    s.box(x, GALLERY - 3, DECK - 1, x, GALLERY - 2, DECK - 1, B.darkwood);
    s.box(x - 1, GALLERY - 6, DECK - 2, x, GALLERY - 4, DECK - 1, B.lantern);
  }
}

function roofs(s: Site): void {
  const r = BODY;
  s.phase("Roof");
  const from = r.z0 - 5, to = r.z1 + 5;
  const lay = (x: number, y: number, edge: boolean, course: number) => {
    for (let z = from; z <= to; z++) {
      const tile = edge || z === from || z === to ? B.timber : course % 2 ? B.tile : B.tileDark;
      s.set(x, y, z, tile);
      s.set(x, y + 1, z, tile);
    }
  };
  // Wing roofs lean against the hall; its own roof is a long steeper gable.
  for (let x = r.x0 - 6; x < WEST; x++)
    for (const at of [x, flip(x)]) lay(at, wingRoof(at), x === r.x0 - 6, Math.floor((x - r.x0 + 12) / 3));
  for (let x = WEST - 6; x <= EAST + 6; x++) lay(x, hallRoof(x), x === WEST - 6 || x === EAST + 6, Math.floor(Math.min(x, flip(x)) / 4));
  const ridge = hallRoof(MID) + 2;
  s.box(MID - 2, ridge, from, MID + 1, ridge, to, B.timber);
  for (const z of [from - 1, to + 1]) s.box(MID - 3, ridge, z, MID + 2, ridge + 1, z, B.timber);

  // The lantern tower over the middle of the hall.
  const top: Rect = { x0: MID - 8, z0: 50, x1: MID + 7, z1: 65 };
  s.phase("Walls");
  for (let y = ridge - 4; y <= ridge + 8; y++)
    for (let z = top.z0; z <= top.z1; z++)
      for (let x = top.x0; x <= top.x1; x++) {
        const ex = x === top.x0 || x === top.x1, ez = z === top.z0 || z === top.z1;
        if (!(ex || ez) || y < hallRoof(x)) continue;
        const pane = y > ridge + 1 && y < ridge + 7 && ((ex && (z - top.z0) % 5 !== 0) || (ez && (x - top.x0) % 5 !== 0));
        s.set(x, y, z, pane ? B.window : B.timber);
      }
  hipRoof(s, { r: top, plate: ridge + 8, eave: 4, upturn: true });
  // A stone chimney behind the hearth.
  s.phase("Finishing");
  stonework(s, MID - 6, 0, r.z0 - 5, MID + 5, hallRoof(MID) + 4, r.z0 - 2);
  s.box(MID - 7, hallRoof(MID) + 5, r.z0 - 6, MID + 6, hallRoof(MID) + 5, r.z0 - 1, B.slate);
}

export function libraryHall(): Model {
  const s = new Site(152, 76, 132);
  shell(s);
  openings(s);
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
