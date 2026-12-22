/**
 * The architecture of the world: stone footings, timber frames on cream plaster, stepped teal roofs with orange trim.
 * Every building is a box of 0.25 m cells that faces south (+z). Each cell also remembers which stage of the build laid it,
 * which is what the blueprints hand to guided assembly.
 */
import { AIR, B } from "../blocks";
import type { Rot, Vec3, VoxelGrid } from "../contracts";
import { createGrid } from "../voxel/grid";
import { rotateCells } from "../voxel/stamp";
import { hash3 } from "../voxel/noise";

const CELL = 0.25;

export interface Model {
  nx: number;
  ny: number;
  nz: number;
  data: Uint8Array;
  /** For each cell, the index in `steps` of the stage that laid it. */
  step: Uint8Array;
  steps: string[];
  /** Useful spots, in metres from the middle of the footprint at ground level. */
  anchors: Record<string, Vec3>;
}

type Face = "front" | "back" | "left" | "right";

/** Writes cells and remembers the current stage. Coordinates are cells from the box's minimum corner. */
export class Site {
  readonly data: Uint8Array;
  readonly step: Uint8Array;
  readonly steps: string[] = [];
  readonly anchors: Record<string, Vec3> = {};
  private stage = 0;

  constructor(readonly nx: number, readonly ny: number, readonly nz: number) {
    this.data = new Uint8Array(nx * ny * nz);
    this.step = new Uint8Array(nx * ny * nz);
  }

  phase(name: string): void {
    const at = this.steps.indexOf(name);
    this.stage = at >= 0 ? at : this.steps.push(name) - 1;
  }

  set(x: number, y: number, z: number, block: number): void {
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return;
    const i = x + this.nx * (z + this.nz * y);
    this.data[i] = block;
    this.step[i] = block === AIR ? 0 : this.stage;
  }

  /** An inclusive box of cells. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: number): void {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, block);
  }

  anchor(name: string, x: number, y: number, z: number): void {
    this.anchors[name] = { x: (x - this.nx / 2) * CELL, y: y * CELL, z: (z - this.nz / 2) * CELL };
  }

  model(): Model {
    return { nx: this.nx, ny: this.ny, nz: this.nz, data: this.data, step: this.step, steps: this.steps, anchors: this.anchors };
  }
}

/** Puts a building on the ground with the middle of its footprint at (x, z). */
export function placeModel(id: string, model: Model, x: number, y: number, z: number, rot: Rot): VoxelGrid {
  const turned = rotateCells(model.nx, model.ny, model.nz, model.data, rot);
  const snap = (v: number) => Math.round(v / CELL) * CELL;
  const origin = { x: snap(x - (turned.nx * CELL) / 2), y, z: snap(z - (turned.nz * CELL) / 2) };
  return createGrid(id, CELL, origin, turned.nx, model.ny, turned.nz, turned.data);
}

/** Where one of a placed building's anchors ends up in the world. */
export function anchorAt(model: Model, name: string, x: number, y: number, z: number, rot: Rot): Vec3 {
  const local = model.anchors[name];
  const dx = rot === 0 ? local.x : rot === 1 ? local.z : rot === 2 ? -local.x : -local.z;
  const dz = rot === 0 ? local.z : rot === 1 ? -local.x : rot === 2 ? -local.z : local.x;
  return { x: x + dx, y: y + local.y, z: z + dz };
}

/* ── Parts ─────────────────────────────────────────────────────────────── */

interface Rect { x0: number; z0: number; x1: number; z1: number }

/** A slab of cells laid against one face of a rectangle: u runs along the face, `out` grows away from the building. */
function onFace(s: Site, r: Rect, face: Face, u0: number, u1: number, y0: number, y1: number, out0: number, out1: number, block: number): void {
  if (face === "front") s.box(u0, y0, r.z1 + out0, u1, y1, r.z1 + out1, block);
  else if (face === "back") s.box(u0, y0, r.z0 - out1, u1, y1, r.z0 - out0, block);
  else if (face === "right") s.box(r.x1 + out0, y0, u0, r.x1 + out1, y1, u1, block);
  else s.box(r.x0 - out1, y0, u0, r.x0 - out0, y1, u1, block);
}

/** Big dressed stones: courses two cells high, each stone a few cells long. */
function masonry(x: number, y: number, z: number): number {
  const course = Math.floor(y / 2);
  const roll = hash3(Math.floor((x + course * 2) / 4), course, Math.floor((z + course * 2) / 4), 31);
  return roll < 0.5 ? B.stone : roll < 0.78 ? B.cobble : B.rock;
}

function stonework(s: Site, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) s.set(x, y, z, masonry(x, y, z));
}

/** A stone base one cell proud of the walls, with a plank floor in it. People stand at `height` cells. */
function footing(s: Site, r: Rect, height: number): void {
  s.phase("Footing");
  stonework(s, r.x0 - 1, 0, r.z0 - 1, r.x1 + 1, height - 1, r.z1 + 1);
  s.phase("Floor");
  s.box(r.x0, height - 1, r.z0, r.x1, height - 1, r.z1, B.plank);
}

/** Plaster walls in a timber frame: posts standing proud, a sill, a top plate and a rail at waist height. */
function walls(s: Site, r: Rect, y0: number, y1: number, style: { fill?: number; post?: number; rail?: number; braces?: boolean } = {}): void {
  const fill = style.fill ?? B.plaster;
  const post = style.post ?? B.timber;
  s.phase("Walls");
  s.box(r.x0, y0, r.z0, r.x1, y1, r.z0, fill);
  s.box(r.x0, y0, r.z1, r.x1, y1, r.z1, fill);
  s.box(r.x0, y0, r.z0, r.x0, y1, r.z1, fill);
  s.box(r.x1, y0, r.z0, r.x1, y1, r.z1, fill);
  s.phase("Frame");
  for (const face of ["front", "back", "left", "right"] as const) {
    const side = face === "left" || face === "right";
    const from = side ? r.z0 : r.x0;
    const to = side ? r.z1 : r.x1;
    const bays = Math.max(1, Math.round((to - from) / 12));
    onFace(s, r, face, from, to, y0, y0, 0, 1, post);
    onFace(s, r, face, from, to, y1, y1, 0, 1, post);
    if (style.rail !== undefined) onFace(s, r, face, from, to, y0 + style.rail, y0 + style.rail, 0, 1, post);
    for (let n = 0; n <= bays; n++) {
      const u = Math.round(from + ((to - 1 - from) * n) / bays);
      onFace(s, r, face, u, u + 1, y0, y1, 0, 1, post);
    }
    if (!style.braces) continue;
    // Short braces under the top plate, leaning into the corner posts.
    for (let n = 0; n < 4; n++) {
      onFace(s, r, face, from + 2 + n, from + 2 + n, y1 - 4 + n, y1 - 4 + n, 1, 1, post);
      onFace(s, r, face, to - 2 - n, to - 2 - n, y1 - 4 + n, y1 - 4 + n, 1, 1, post);
    }
  }
}

/** A paper window with a proud frame and sill. */
function windowAt(s: Site, r: Rect, face: Face, u: number, y: number, w = 4, h = 5): void {
  s.phase("Windows");
  onFace(s, r, face, u - 1, u + w, y - 1, y + h, 0, 0, B.darkwood);
  onFace(s, r, face, u - 1, u + w, y + h, y + h, 1, 1, B.darkwood);
  onFace(s, r, face, u - 1, u + w, y - 1, y - 1, 1, 2, B.timber);
  onFace(s, r, face, u - 1, u - 1, y, y + h - 1, 1, 1, B.darkwood);
  onFace(s, r, face, u + w, u + w, y, y + h - 1, 1, 1, B.darkwood);
  onFace(s, r, face, u, u + w - 1, y, y + h - 1, 0, 0, B.window);
  onFace(s, r, face, u, u + w - 1, y, y + h - 1, 1, 1, AIR);
  if (w >= 4) onFace(s, r, face, u, u + w - 1, y + Math.floor(h / 2), y + Math.floor(h / 2), 1, 1, B.darkwood);
}

/** An open doorway `w` by `h` cells with posts and a lintel. */
function doorAt(s: Site, r: Rect, face: Face, u: number, y: number, w: number, h: number, frame: number = B.darkwood): void {
  s.phase("Frame");
  onFace(s, r, face, u - 2, u - 1, y, y + h - 1, 0, 1, frame);
  onFace(s, r, face, u + w, u + w + 1, y, y + h - 1, 0, 1, frame);
  onFace(s, r, face, u - 2, u + w + 1, y + h, y + h, 0, 1, frame);
  onFace(s, r, face, u, u + w - 1, y, y + h - 1, -1, 2, AIR);
}

/** Stone steps of 0.25 m rising to a floor `height` cells up, running out from `z` towards `dir`. */
function stoneSteps(s: Site, x0: number, x1: number, z: number, height: number, dir: 1 | -1 = 1): void {
  s.phase("Footing");
  for (let n = 0; n < (height - 1) * 2; n++) stonework(s, x0, 0, z + n * dir, x1, height - 2 - Math.floor(n / 2), z + n * dir);
}

/** A waist-high rail along one straight run, with posts every few cells. */
function railing(s: Site, x0: number, z0: number, x1: number, z1: number, y: number, wood: number = B.timber): void {
  s.phase("Finishing");
  const run = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0));
  const posts = Math.max(1, Math.round(run / 5));
  s.box(Math.min(x0, x1), y + 3, Math.min(z0, z1), Math.max(x0, x1), y + 3, Math.max(z0, z1), wood);
  s.box(Math.min(x0, x1), y + 1, Math.min(z0, z1), Math.max(x0, x1), y + 1, Math.max(z0, z1), B.darkwood);
  for (let n = 0; n <= posts; n++) {
    const x = Math.round(x0 + ((x1 - x0) * n) / posts);
    const z = Math.round(z0 + ((z1 - z0) * n) / posts);
    s.box(x, y, z, x, y + 3, z, wood);
  }
}

interface Gable {
  /** The walls it covers. */
  r: Rect;
  /** Which way the ridge runs. */
  axis: "x" | "z";
  /** The top row of the walls. */
  plate: number;
  /** Overhang past the side walls and past the gable ends. */
  eave: number;
  verge: number;
  /** Plaster and timber in the triangles under the ends. */
  ends?: boolean;
}

/** A steep stepped roof: tile courses in two tones, timber eaves and verges, a raised ridge beam. */
function gableRoof(s: Site, g: Gable): void {
  const { r, axis, plate } = g;
  const [a0, a1, b0, b1] = axis === "x" ? [r.x0, r.x1, r.z0, r.z1] : [r.z0, r.z1, r.x0, r.x1];
  const put = (a: number, b: number, y: number, block: number) => (axis === "x" ? s.set(a, y, b, block) : s.set(b, y, a, block));
  const low = b0 - g.eave;
  const high = b1 + g.eave;
  const base = plate - g.eave + 1;
  const rise = (b: number) => Math.min(b - low, high - b);
  const top = rise(Math.floor((low + high) / 2));
  const from = a0 - g.verge;
  const to = a1 + g.verge;

  if (g.ends) {
    for (const [a, out] of [[a0, -1], [a1, 1]] as const) {
      s.phase("Walls");
      for (let b = b0; b <= b1; b++) for (let y = plate + 1; y < base + rise(b); y++) put(a, b, y, B.plaster);
      s.phase("Frame");
      const mid = Math.floor((b0 + b1) / 2);
      for (let y = plate + 1; y < base + top; y++) for (let b = mid; b <= b0 + b1 - mid; b++) put(a + out, b, y, B.timber);
      for (let b = b0; b <= b1; b++) if (base + rise(b) > plate + 1) put(a + out, b, plate + 1, B.timber);
      // Braces climb from the tie beam in towards the king post.
      for (let n = 0; n < (b1 - b0) / 4; n++) {
        put(a + out, b0 + 4 + n, plate + 2 + n, B.timber);
        put(a + out, b1 - 4 - n, plate + 2 + n, B.timber);
      }
    }
  }

  s.phase("Roof");
  for (let b = low; b <= high; b++) {
    const i = rise(b);
    const tile = i === 0 ? B.timber : i % 2 ? B.tile : B.tileDark;
    for (let a = from; a <= to; a++) {
      const verge = a === from || a === to;
      put(a, b, base + i, verge ? B.timber : tile);
      put(a, b, base + i + 1, verge ? B.timber : tile);
    }
  }
  for (let b = low; b <= high; b++) {
    if (rise(b) < top - 1) continue;
    for (let a = from - 1; a <= to + 1; a++) {
      put(a, b, base + top + 2, B.timber);
      if (a <= from || a >= to) put(a, b, base + top + 3, B.timber);
    }
  }
}

interface Hip {
  r: Rect;
  plate: number;
  eave: number;
  /** Cells of run for each cell of rise: 1 is steep, 2 is wide and calm. */
  run?: number;
  /** Turn the corners of the eaves up. */
  upturn?: boolean;
  /** Finish with a small gable once the roof has narrowed to this many cells. */
  gable?: number;
}

/** A hipped roof in stepped rings, optionally crowned with a gable. Returns the height of its highest tile. */
function hipRoof(s: Site, h: Hip): number {
  const run = h.run ?? 1;
  const base = h.plate - Math.ceil(h.eave / run) + 1;
  const outer: Rect = { x0: h.r.x0 - h.eave, z0: h.r.z0 - h.eave, x1: h.r.x1 + h.eave, z1: h.r.z1 + h.eave };
  s.phase("Roof");
  let y = base;
  let ring = 0;
  for (; ; ring++, y++) {
    const x0 = outer.x0 + ring * run;
    const z0 = outer.z0 + ring * run;
    const x1 = outer.x1 - ring * run;
    const z1 = outer.z1 - ring * run;
    const narrow = Math.min(x1 - x0, z1 - z0) + 1;
    if (narrow <= (h.gable ?? 0) || narrow <= run * 2) {
      if (h.gable) {
        const axis = x1 - x0 >= z1 - z0 ? "x" : "z";
        gableRoof(s, { r: { x0, z0, x1, z1 }, axis, plate: y - 1, eave: 1, verge: 0, ends: true });
      } else {
        s.box(x0, y, z0, x1, y + 1, z1, B.timber);
      }
      break;
    }
    const tile = ring === 0 ? B.timber : ring % 2 ? B.tile : B.tileDark;
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const depth = Math.min(x - x0, x1 - x, z - z0, z1 - z);
        if (depth > run) continue;
        const hipLine = Math.abs(Math.min(x - x0, x1 - x) - Math.min(z - z0, z1 - z)) < 1;
        s.set(x, y, z, hipLine ? B.timber : tile);
        s.set(x, y + 1, z, hipLine ? B.timber : tile);
      }
  }
  if (h.upturn) {
    for (const [cx, dx] of [[outer.x0, 1], [outer.x1, -1]] as const)
      for (const [cz, dz] of [[outer.z0, 1], [outer.z1, -1]] as const) {
        for (let n = 0; n < 5; n++) {
          s.set(cx + n * dx, base + 2, cz, n < 3 ? B.tile : B.tileDark);
          s.set(cx, base + 2, cz + n * dz, n < 3 ? B.tile : B.tileDark);
        }
        for (let n = 0; n < 2; n++) {
          s.set(cx + n * dx, base + 3, cz, B.tile);
          s.set(cx, base + 3, cz + n * dz, B.tile);
        }
        s.box(Math.min(cx, cx - dx), base + 2, Math.min(cz, cz - dz), Math.max(cx, cx - dx), base + 4, Math.max(cz, cz - dz), B.timber);
      }
  }
  return y;
}

/** A shallow plank awning falling away from the front wall, with its posts. */
function awning(s: Site, x0: number, x1: number, wall: number, depth: number, y: number, floor: number): void {
  s.phase("Roof");
  for (let n = 1; n <= depth + 1; n++) {
    const drop = y - Math.floor((n - 1) / 3);
    for (let x = x0 - 1; x <= x1 + 1; x++) s.set(x, drop, wall + n, x === x0 - 1 || x === x1 + 1 || n === depth + 1 ? B.darkwood : Math.floor(x / 2) % 2 ? B.plank : B.timber);
    s.set(x0 - 1, drop - 1, wall + n, B.darkwood);
    s.set(x1 + 1, drop - 1, wall + n, B.darkwood);
  }
  s.phase("Frame");
  const posts = y - Math.floor((depth - 1) / 3) - 1;
  for (const x of [x0, x1 - 1]) {
    s.box(x, floor, wall + depth - 1, x + 1, posts, wall + depth, B.timber);
    s.box(x, floor, wall + depth - 1, x + 1, floor, wall + depth, B.stone);
  }
}

/** A stone lantern, waist to shoulder high. */
function stoneLantern(s: Site, x: number, y: number, z: number): void {
  s.phase("Finishing");
  s.box(x - 1, y, z - 1, x + 1, y, z + 1, B.stone);
  s.box(x, y + 1, z, x, y + 3, z, B.stone);
  s.box(x - 1, y + 4, z - 1, x + 1, y + 4, z + 1, B.stone);
  s.set(x, y + 5, z, B.lantern);
  s.box(x - 1, y + 6, z - 1, x + 1, y + 6, z + 1, B.slate);
  s.set(x, y + 7, z, B.slate);
}

/* ── Buildings ─────────────────────────────────────────────────────────── */

/** The starter home: a steep gable facing front, a plank porch, one dormer and a stone chimney. */
export function cottage(): Model {
  const s = new Site(40, 40, 48);
  const r: Rect = { x0: 6, z0: 5, x1: 33, z1: 32 };
  footing(s, r, 2);
  s.phase("Footing");
  stonework(s, r.x0 - 1, 0, r.z1 + 2, r.x1 + 1, 0, r.z1 + 9);
  s.phase("Floor");
  s.box(r.x0 - 1, 1, r.z1 + 1, r.x1 + 1, 1, r.z1 + 9, B.plank);
  walls(s, r, 2, 15, { rail: 3, braces: true });
  gableRoof(s, { r, axis: "z", plate: 15, eave: 3, verge: 3, ends: true });
  doorAt(s, r, "front", 17, 2, 6, 10);
  windowAt(s, r, "front", 9, 6);
  windowAt(s, r, "front", 27, 6);
  windowAt(s, r, "front", 18, 20, 4, 4);
  for (const face of ["left", "right"] as const) {
    windowAt(s, r, face, 11, 6);
    windowAt(s, r, face, 23, 6);
  }
  windowAt(s, r, "back", 18, 6);
  awning(s, r.x0, r.x1, r.z1, 8, 15, 2);
  railing(s, r.x0, r.z1 + 9, 14, r.z1 + 9, 2);
  railing(s, 25, r.z1 + 9, r.x1, r.z1 + 9, 2);
  railing(s, r.x0 - 1, r.z1 + 3, r.x0 - 1, r.z1 + 9, 2);
  railing(s, r.x1 + 1, r.z1 + 3, r.x1 + 1, r.z1 + 9, 2);
  stoneSteps(s, 16, 23, r.z1 + 10, 2);

  // The dormer breaks the eastern slope.
  s.phase("Walls");
  s.box(32, 19, 14, 34, 24, 21, B.plaster);
  s.box(32, 19, 15, 33, 23, 20, AIR);
  s.phase("Frame");
  for (const z of [14, 21]) s.box(35, 19, z, 35, 24, z, B.timber);
  s.phase("Windows");
  s.box(34, 20, 16, 34, 23, 19, B.window);
  s.box(35, 19, 15, 35, 19, 20, B.timber);
  gableRoof(s, { r: { x0: 29, z0: 14, x1: 34, z1: 21 }, axis: "x", plate: 24, eave: 2, verge: 2 });

  // The chimney climbs the western wall, clear of the eaves.
  s.phase("Finishing");
  stonework(s, 2, 0, 9, 5, 9, 16);
  stonework(s, 3, 10, 10, 5, 28, 14);
  s.box(2, 29, 9, 6, 29, 15, B.stone);
  s.box(3, 30, 10, 5, 31, 14, B.cobble);
  s.box(4, 30, 11, 4, 31, 13, AIR);
  s.set(24, 8, r.z1 + 2, B.lantern);
  s.set(24, 9, r.z1 + 2, B.darkwood);
  s.set(24, 7, r.z1 + 2, B.darkwood);
  s.anchor("door", 20, 2, r.z1);
  s.anchor("inside", 20, 2, 19);
  s.anchor("porch", 11, 2, r.z1 + 5);
  s.anchor("bed", 11, 2, 10);
  s.anchor("table", 27, 2, 11);
  s.anchor("shelf", 20, 2, 7);
  return s.model();
}

/** A small shrine: vermilion posts on a high stone base, a veranda and wide upturned eaves. */
export function shrine(): Model {
  const s = new Site(44, 48, 54);
  const r: Rect = { x0: 13, z0: 11, x1: 30, z1: 25 };
  const deck: Rect = { x0: 8, z0: 6, x1: 35, z1: 33 };
  s.phase("Footing");
  stonework(s, deck.x0 - 1, 0, deck.z0 - 1, deck.x1 + 1, 1, deck.z1 + 1);
  stonework(s, deck.x0, 2, deck.z0, deck.x1, 4, deck.z1);
  s.phase("Floor");
  s.box(deck.x0 + 1, 4, deck.z0 + 1, deck.x1 - 1, 4, deck.z1 - 1, B.plank);
  walls(s, r, 5, 19, { post: B.vermilion, rail: 4 });
  doorAt(s, r, "front", 19, 5, 6, 10, B.vermilion);
  windowAt(s, r, "left", 16, 10, 4, 4);
  windowAt(s, r, "right", 16, 10, 4, 4);
  s.phase("Frame");
  // Free-standing posts carry the front eaves.
  for (const x of [11, 17, 25, 31]) {
    s.box(x, 5, 30, x + 1, 19, 31, B.vermilion);
    s.box(x, 5, 30, x + 1, 5, 31, B.slate);
  }
  s.box(11, 18, 30, 32, 19, 31, B.vermilion);
  s.box(11, 19, 25, 12, 19, 30, B.vermilion);
  s.box(31, 19, 25, 32, 19, 30, B.vermilion);
  const roof: Rect = { x0: 11, z0: 10, x1: 32, z1: 31 };
  hipRoof(s, { r: roof, plate: 19, eave: 5, upturn: true, gable: 16 });
  // Each end of the ridge carries a small forked finial, rooted in the ridge beam.
  s.phase("Roof");
  const middle = Math.floor((roof.z0 + roof.z1) / 2);
  let ridge = s.ny - 1;
  const bare = (x: number) => s.data[x + s.nx * (middle + s.nz * ridge)] === AIR;
  while (ridge > 0 && Array.from({ length: s.nx }, (_, x) => x).every(bare)) ridge--;
  let west = 0;
  let east = s.nx - 1;
  while (bare(west)) west++;
  while (bare(east)) east--;
  for (const x of [west, east]) {
    for (let n = 0; n < 3; n++) {
      s.box(x, ridge + n, middle - n, x, ridge + n + 1, middle - n, B.timber);
      s.box(x, ridge + n, middle + 1 + n, x, ridge + n + 1, middle + 1 + n, B.timber);
    }
    s.box(x, ridge, middle, x, ridge, middle + 1, B.timber);
  }
  railing(s, deck.x0, deck.z0, deck.x1, deck.z0, 5, B.vermilion);
  railing(s, deck.x0, deck.z0, deck.x0, deck.z1, 5, B.vermilion);
  railing(s, deck.x1, deck.z0, deck.x1, deck.z1, 5, B.vermilion);
  railing(s, deck.x0, deck.z1, 14, deck.z1, 5, B.vermilion);
  railing(s, 29, deck.z1, deck.x1, deck.z1, 5, B.vermilion);
  stoneSteps(s, 16, 27, deck.z1 + 2, 5);
  s.phase("Footing");
  stonework(s, 16, 0, deck.z1 + 1, 27, 3, deck.z1 + 1);
  s.box(16, 4, deck.z1, 27, 4, deck.z1 + 1, B.stone);
  stoneLantern(s, 13, 2, deck.z1 + 3);
  stoneLantern(s, 30, 2, deck.z1 + 3);
  s.phase("Footing");
  stonework(s, 12, 0, deck.z1 + 2, 14, 1, deck.z1 + 4);
  stonework(s, 29, 0, deck.z1 + 2, 31, 1, deck.z1 + 4);
  s.phase("Finishing");
  s.box(20, 5, 13, 23, 7, 14, B.darkwood);
  s.box(21, 8, 13, 22, 8, 14, B.lantern);
  s.anchor("door", 22, 5, r.z1);
  s.anchor("inside", 22, 5, 20);
  s.anchor("front", 22, 0, deck.z1 + 11);
  return s.model();
}

/** The library: two tall storeys, a veranda under a long balcony, and a hipped roof with a quiet gable. */
export function libraryHall(): Model {
  const s = new Site(64, 58, 66);
  const r: Rect = { x0: 8, z0: 8, x1: 55, z1: 41 };
  const porch = r.z1 + 9;
  footing(s, r, 3);
  s.phase("Footing");
  stonework(s, r.x0 - 1, 0, r.z1 + 2, r.x1 + 1, 2, porch);
  s.phase("Floor");
  s.box(r.x0, 2, r.z1 + 1, r.x1, 2, porch - 1, B.plank);
  walls(s, r, 3, 16, { rail: 3 });
  // Upper floor and balcony, one deck.
  s.phase("Floor");
  s.box(r.x0 + 1, 17, r.z0 + 1, r.x1 - 1, 17, r.z1 - 1, B.plank);
  s.box(r.x0 - 1, 17, r.z1 - 1, r.x1 + 1, 17, porch, B.plank);
  s.phase("Frame");
  s.box(r.x0 - 1, 16, porch, r.x1 + 1, 16, porch, B.timber);
  for (const x of [8, 18, 26, 36, 44, 54]) {
    s.box(x, 3, porch - 1, x + 1, 16, porch, B.timber);
    s.box(x, 3, porch - 1, x + 1, 3, porch, B.stone);
    s.box(x, 15, porch - 2, x + 1, 15, porch - 2, B.timber);
    s.box(x === 8 ? x + 2 : x - 1, 15, porch - 1, x === 54 ? x - 1 : x + 2, 15, porch, B.timber);
  }
  walls(s, r, 18, 33, { rail: 3 });
  doorAt(s, r, "front", 27, 3, 10, 11);
  doorAt(s, r, "front", 29, 18, 6, 10);
  for (const x of [12, 19, 41, 48]) windowAt(s, r, "front", x, 7, 4, 6);
  for (const x of [12, 19, 41, 48]) windowAt(s, r, "front", x, 22, 4, 7);
  for (const z of [13, 23, 33]) {
    windowAt(s, r, "left", z, 7, 4, 6);
    windowAt(s, r, "right", z, 7, 4, 6);
    windowAt(s, r, "left", z, 22, 4, 6);
    windowAt(s, r, "right", z, 22, 4, 6);
  }
  for (const x of [14, 30, 46]) windowAt(s, r, "back", x, 22, 4, 6);
  // A skirt of tiles between the storeys, round the back and sides.
  s.phase("Roof");
  for (let n = 1; n <= 4; n++) {
    const y = n <= 2 ? 17 : 16;
    const tile = n === 4 ? B.timber : n % 2 ? B.tile : B.tileDark;
    // The row where the skirt drops is two cells deep, so it stays joined to the row above.
    const up = n === 3 ? y + 1 : y;
    s.box(r.x0 - 1 - n, y, r.z0 - 1 - n, r.x1 + 1 + n, up, r.z0 - 1 - n, tile);
    s.box(r.x0 - 1 - n, y, r.z0 - 1 - n, r.x0 - 1 - n, up, r.z1, tile);
    s.box(r.x1 + 1 + n, y, r.z0 - 1 - n, r.x1 + 1 + n, up, r.z1, tile);
  }
  hipRoof(s, { r, plate: 33, eave: 5, upturn: true, gable: 26 });
  railing(s, r.x0 - 1, porch, r.x1 + 1, porch, 18);
  railing(s, r.x0 - 1, r.z1 + 2, r.x0 - 1, porch, 18);
  railing(s, r.x1 + 1, r.z1 + 2, r.x1 + 1, porch, 18);
  railing(s, r.x0, porch, 24, porch, 3);
  railing(s, 39, porch, r.x1, porch, 3);
  stoneSteps(s, 26, 37, porch + 1, 3);
  stoneLantern(s, 23, 0, porch + 4);
  stoneLantern(s, 40, 0, porch + 4);

  // The indoor stair climbs the back wall: fifteen quarter metre steps to the reading loft.
  s.phase("Floor");
  const start = 16;
  for (let k = 1; k <= 15; k++) {
    const x = start + (k - 1) * 2;
    s.box(x, 3, r.z0 + 1, x + 1, 2 + k, r.z0 + 6, B.darkwood);
    s.box(x, 2 + k, r.z0 + 1, x + 1, 2 + k, r.z0 + 6, B.plank);
  }
  s.box(start + 8, 17, r.z0 + 1, start + 27, 17, r.z0 + 6, AIR);
  railing(s, start + 8, r.z0 + 7, start + 29, r.z0 + 7, 18);
  s.phase("Finishing");
  for (const x of [18, 32, 46]) {
    s.box(x, 15, 26, x, 16, 26, B.darkwood);
    s.box(x - 1, 14, 25, x + 1, 14, 27, B.lantern);
  }
  s.anchor("door", 32, 3, r.z1);
  s.anchor("inside", 32, 3, 34);
  s.anchor("desk-a", 17, 3, 34);
  s.anchor("desk-b", 47, 3, 34);
  s.anchor("desk-c", 19, 3, 23);
  s.anchor("desk-d", 45, 3, 23);
  s.anchor("desk-loft", 22, 18, 34);
  s.anchor("shelf-w1", 10, 3, 19);
  s.anchor("shelf-w2", 10, 3, 30);
  s.anchor("shelf-e1", 54, 3, 19);
  s.anchor("shelf-e2", 54, 3, 30);
  s.anchor("shelf-n1", 12, 3, 10);
  s.anchor("shelf-n2", 51, 3, 10);
  s.anchor("loft-shelf-a", 13, 18, 10);
  s.anchor("loft-shelf-b", 54, 18, 24);
  s.anchor("centre", 32, 3, 24);
  s.anchor("porch", 14, 3, porch - 4);
  return s.model();
}

/** The merchant's house: tall walls, a ridge along the street, a shop counter and a plank awning over a deck. */
export function merchantHouse(): Model {
  const s = new Site(44, 46, 46);
  const r: Rect = { x0: 6, z0: 6, x1: 37, z1: 29 };
  footing(s, r, 2);
  s.phase("Floor");
  stonework(s, r.x0 - 1, 0, r.z1 + 2, r.x1 + 1, 0, r.z1 + 10);
  s.box(r.x0 - 1, 1, r.z1 + 1, r.x1 + 1, 1, r.z1 + 10, B.plank);
  walls(s, r, 2, 19, { rail: 3, braces: true });
  gableRoof(s, { r, axis: "x", plate: 19, eave: 3, verge: 3, ends: true });
  doorAt(s, r, "front", 10, 2, 6, 10);
  // The shop window stays open over a counter.
  doorAt(s, r, "front", 22, 6, 12, 6);
  s.phase("Finishing");
  s.box(21, 5, r.z1, 34, 5, r.z1 + 3, B.plank);
  s.box(21, 2, r.z1 + 2, 34, 4, r.z1 + 2, B.darkwood);
  s.box(24, 6, r.z1 + 1, 25, 6, r.z1 + 2, B.flowerRed);
  s.box(29, 6, r.z1 + 1, 31, 6, r.z1 + 2, B.flowerYellow);
  awning(s, r.x0, r.x1, r.z1, 8, 16, 2);
  windowAt(s, r, "left", 11, 6);
  windowAt(s, r, "left", 20, 6);
  windowAt(s, r, "right", 15, 6);
  windowAt(s, r, "back", 12, 8);
  windowAt(s, r, "back", 28, 8);
  windowAt(s, { ...r }, "left", 16, 22, 4, 4);
  windowAt(s, { ...r }, "right", 16, 22, 4, 4);
  // A dormer over the shop.
  s.phase("Walls");
  s.box(17, 23, 25, 26, 28, 30, B.plaster);
  s.box(18, 23, 25, 25, 27, 29, AIR);
  s.phase("Frame");
  for (const x of [17, 26]) s.box(x, 23, 31, x, 28, 31, B.timber);
  s.phase("Windows");
  s.box(20, 24, 30, 23, 27, 30, B.window);
  s.box(18, 23, 31, 25, 23, 31, B.timber);
  gableRoof(s, { r: { x0: 17, z0: 22, x1: 26, z1: 30 }, axis: "z", plate: 28, eave: 2, verge: 2 });
  railing(s, r.x0 - 1, r.z1 + 3, r.x0 - 1, r.z1 + 10, 2);
  stoneSteps(s, 9, 16, r.z1 + 11, 2);
  s.anchor("door", 13, 2, r.z1);
  s.anchor("counter", 28, 2, r.z1 + 7);
  s.anchor("inside", 20, 2, 18);
  s.anchor("shelf", 28, 2, 8);
  s.anchor("stores", 34, 2, 10);
  s.anchor("sacks", 9, 2, 10);
  s.anchor("deck", 40, 0, r.z1 + 6);
  return s.model();
}

/** A lookout: battered stone base, a stair wrapping two sides, and a roofed platform on timber legs. */
export function lookoutTower(): Model {
  const s = new Site(30, 48, 30);
  s.phase("Footing");
  stonework(s, 7, 0, 7, 19, 4, 19);
  stonework(s, 8, 5, 8, 19, 10, 19);
  stonework(s, 9, 11, 9, 18, 15, 18);
  // Sixteen steps of 0.25 m: eight along the front, then up the eastern side.
  for (let k = 1; k <= 17; k++) {
    if (k <= 8) stonework(s, 8 + (k - 1) * 2, 0, 20, 9 + (k - 1) * 2, k - 1, 23);
    else stonework(s, 20, 0, 18 - (k - 9) * 2, 23, k - 1, 19 - (k - 9) * 2);
  }
  s.box(20, 0, 20, 23, 7, 23, B.stone);
  s.phase("Frame");
  for (const x of [6, 12, 18]) {
    s.phase("Footing");
    stonework(s, x - 1, 0, 1, x + 2, 3, 4);
    s.phase("Frame");
    s.box(x, 4, 2, x + 1, 15, 3, B.timber);
    for (let n = 0; n < 4; n++) s.box(x, 11 + n, 7 - n, x + 1, 12 + n, 7 - n, B.timber);
  }
  s.box(6, 9, 3, 19, 9, 3, B.darkwood);
  s.box(6, 15, 2, 19, 15, 19, B.darkwood);
  s.phase("Floor");
  s.box(6, 16, 2, 19, 16, 19, B.plank);
  s.phase("Frame");
  for (const x of [6, 18]) for (const z of [2, 18]) s.box(x, 17, z, x + 1, 29, z + 1, B.timber);
  s.box(6, 29, 2, 19, 29, 3, B.timber);
  s.box(6, 29, 18, 19, 29, 19, B.timber);
  s.box(6, 29, 4, 7, 29, 17, B.timber);
  s.box(18, 29, 4, 19, 29, 17, B.timber);
  hipRoof(s, { r: { x0: 6, z0: 2, x1: 19, z1: 19 }, plate: 30, eave: 4, upturn: true, gable: 10 });
  railing(s, 8, 2, 17, 2, 17);
  railing(s, 6, 4, 6, 17, 17);
  railing(s, 8, 19, 17, 19, 17);
  railing(s, 19, 6, 19, 17, 17);
  s.phase("Finishing");
  s.box(12, 28, 10, 13, 28, 11, B.lantern);
  s.box(12, 29, 10, 13, 36, 11, B.darkwood);
  s.anchor("stair", 6, 0, 22);
  s.anchor("top", 13, 17, 11);
  return s.model();
}

/** Six posts, a low rail and a tiled cap: open on every side. */
export function gazebo(): Model {
  const s = new Site(28, 34, 30);
  s.phase("Footing");
  stonework(s, 6, 0, 6, 21, 0, 21);
  s.phase("Floor");
  s.box(7, 0, 7, 20, 0, 20, B.plank);
  s.phase("Frame");
  for (const x of [7, 19]) for (const z of [7, 19]) {
    s.box(x, 1, z, x + 1, 15, z + 1, B.timber);
    s.box(x, 1, z, x + 1, 1, z + 1, B.stone);
  }
  s.box(7, 15, 7, 20, 15, 8, B.timber);
  s.box(7, 15, 19, 20, 15, 20, B.timber);
  s.box(7, 15, 9, 8, 15, 18, B.timber);
  s.box(19, 15, 9, 20, 15, 18, B.timber);
  hipRoof(s, { r: { x0: 7, z0: 7, x1: 20, z1: 20 }, plate: 16, eave: 3, upturn: true });
  railing(s, 9, 7, 18, 7, 1);
  railing(s, 7, 9, 7, 18, 1);
  railing(s, 20, 9, 20, 18, 1);
  s.phase("Finishing");
  s.box(13, 14, 13, 14, 14, 14, B.lantern);
  s.box(13, 15, 13, 14, 22, 14, B.darkwood);
  stoneSteps(s, 11, 16, 22, 1);
  s.anchor("inside", 14, 1, 14);
  return s.model();
}

/** An arched timber bridge on stone ends, running east to west. Rises a quarter metre at a time. */
export function footbridge(): Model {
  const s = new Site(44, 14, 14);
  const lift = (x: number) => Math.min(5, Math.floor(Math.min(x - 2, 41 - x) / 3));
  for (let x = 2; x <= 41; x++) {
    const h = lift(x);
    s.phase("Floor");
    s.box(x, Math.max(0, h - 1), 2, x, h, 11, x % 8 < 2 ? B.timber : B.plank);
    s.phase("Frame");
    for (const z of [1, 12]) s.box(x, Math.max(0, h - 1), z, x, h, z, B.darkwood);
    s.phase("Finishing");
    for (const z of [1, 12]) {
      s.box(x, h + 3, z, x, h + 4, z, B.vermilion);
      if ((x - 2) % 8 === 4) s.box(x, h + 1, z, x, h + 4, z, B.vermilion);
    }
  }
  // Stone piers hold the four corners.
  s.phase("Footing");
  for (const x of [2, 40]) for (const z of [0, 12]) {
    stonework(s, x, 0, z, x + 1, 5, z + 1);
    s.box(x, 6, z, x + 1, 6, z + 1, B.slate);
  }
  return s.model();
}

/** A plank shed with one sloping roof, for tools and seed trays. */
export function gardenShed(): Model {
  const s = new Site(26, 26, 26);
  const r: Rect = { x0: 5, z0: 5, x1: 20, z1: 17 };
  footing(s, r, 1);
  walls(s, r, 1, 12, { fill: B.plank, post: B.darkwood });
  doorAt(s, r, "front", 9, 1, 5, 10);
  windowAt(s, r, "front", 16, 5, 3, 4);
  windowAt(s, r, "left", 9, 5, 3, 4);
  // Side walls rise to meet the slope.
  const roof = (z: number) => 12 + Math.floor((z - (r.z0 - 3)) / 3);
  s.phase("Walls");
  for (let z = r.z0; z <= r.z1; z++) for (let y = 13; y < roof(z); y++) {
    s.set(r.x0, y, z, B.plank);
    s.set(r.x1, y, z, B.plank);
  }
  s.box(r.x0 + 1, 13, r.z1, r.x1 - 1, roof(r.z1) - 1, r.z1, B.plank);
  s.phase("Roof");
  for (let z = r.z0 - 3; z <= r.z1 + 3; z++)
    for (let x = r.x0 - 2; x <= r.x1 + 2; x++) {
      const edge = x === r.x0 - 2 || x === r.x1 + 2 || z === r.z0 - 3 || z === r.z1 + 3;
      const tile = edge ? B.timber : Math.floor(z / 2) % 2 ? B.tile : B.tileDark;
      s.set(x, roof(z), z, tile);
      s.set(x, roof(z) + 1, z, tile);
    }
  s.anchor("door", 11.5, 1, r.z1);
  s.anchor("beside", 23, 0, 12);
  return s.model();
}

/* ── Works between buildings ───────────────────────────────────────────── */

/**
 * A long stair hanging in the sky, running south from (x, z) at `topY` down to `bottomY`, three metres of walkway between
 * stone parapets. Steps are a quarter metre high with treads that alternate timber and stone, broken by two landings.
 */
export function longStairs(id: string, x: number, z: number, topY: number, bottomY: number, length: number): VoxelGrid {
  const risers = Math.round((topY - bottomY) / CELL);
  const cells = Math.round(length / CELL);
  const flat = cells - Math.floor(risers / 2) * 3 - (risers % 2);
  // The height of the walkway, in cells above the bottom, for every cell along the run.
  const profile: number[] = [];
  for (let k = 0; k < risers; k++) {
    const height = risers - 1 - k;
    for (let n = 0; n < (k % 2 ? 2 : 1); n++) profile.push(height);
    const third = Math.floor(risers / 3);
    if (k === third || k === third * 2) for (let n = 0; n < (k === third ? Math.ceil(flat / 2) : Math.floor(flat / 2)); n++) profile.push(height);
  }
  const under = 10;
  const grid = createGrid(id, CELL, { x, y: bottomY - under * CELL, z }, 16, risers + under + 14, cells);
  const s = new Site(grid.nx, grid.ny, grid.nz);
  for (let k = 0; k < cells; k++) {
    const top = under + profile[k];
    const riser = k > 0 && profile[k - 1] !== profile[k];
    const landing = k > 0 && profile[k - 1] === profile[k] && (profile[k - 2] === profile[k] || profile[k + 1] === profile[k]);
    s.box(1, top - 4, k, 14, top - 1, k, B.rock);
    s.box(2, top - 1, k, 13, top - 1, k, riser ? B.stone : landing ? B.sandstone : B.timber);
    // A slim beam hangs under the middle, so the flight reads as built rather than cut.
    s.box(6, top - 6, k, 9, top - 5, k, B.darkwood);
    for (const side of [0, 14]) {
      s.box(side, top - 3, k, side + 1, top + 1, k, B.stone);
      s.box(side, top + 2, k, side + 1, top + 2, k, B.sandstone);
      if (k % 20 < 3) {
        s.box(side, top - 5, k, side + 1, top + 3, k, B.stone);
        s.box(side, top + 4, k, side + 1, top + 4, k, B.slate);
        if (k % 40 === 1) {
          s.box(side, top + 5, k, side + 1, top + 6, k, B.lantern);
          s.box(side, top + 7, k - 1, side + 1, top + 7, k + 1, B.slate);
        }
      }
    }
  }
  grid.data.set(s.data);
  return grid;
}

/** A standing board with a little roof and a few pinned notes, facing +z. */
export function noticeBoard(): Model {
  const s = new Site(14, 14, 6);
  s.phase("Frame");
  for (const x of [1, 11]) s.box(x, 0, 2, x + 1, 10, 3, B.darkwood);
  s.box(3, 3, 2, 10, 9, 2, B.plank);
  s.box(3, 6, 3, 5, 8, 3, B.plaster);
  s.box(7, 5, 3, 9, 8, 3, B.plaster);
  s.box(4, 4, 3, 6, 4, 3, B.sandstone);
  s.set(4, 8, 3, B.flowerRed);
  s.set(8, 8, 3, B.flowerRed);
  s.phase("Roof");
  s.box(0, 11, 1, 13, 11, 4, B.timber);
  s.box(1, 12, 2, 12, 12, 3, B.tile);
  return s.model();
}
