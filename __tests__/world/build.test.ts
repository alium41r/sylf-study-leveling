/** @vitest-environment node */
import { describe, expect, it, vi } from "vitest";
import { AIR, B } from "@/lib/world/blocks";
import { HOME, type Bag, type PlacedProp, type RayHit, type Rot, type VoxelGrid, type WorldDoc } from "@/lib/world/contracts";
import { createJournal, type BuildState } from "@/lib/world/build/journal";
import { createBuildSession, matchShortcut, type SavedIsland } from "@/lib/world/build/session";
import { findDesign, turnDesign } from "@/lib/world/build/projects";
import { isTerrain } from "@/lib/world/build/tools";
import { allowance, balance, bill } from "@/lib/world/economy";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { buildHome } from "@/lib/world/gen/home";
import { defaultDoc, parseWorldDoc } from "@/lib/world/doc";
import { encodeDiff } from "@/lib/world/voxel/codec";
import { createGrid, indexOf } from "@/lib/world/voxel/grid";
import { DOC_LIMITS } from "@/lib/world/doc";

const SIZE = { nx: 128, ny: 96, nz: 128 };
const ORIGIN = { x: -92, y: -12, z: -16 };
/** Ground with its surface at y = 0: grass, soil, then rock. */
const GROUND = 48;

function flatLand(): VoxelGrid {
  const grid = createGrid("home", HOME.cell, ORIGIN, SIZE.nx, SIZE.ny, SIZE.nz);
  for (let y = 16; y < GROUND; y++) {
    const block = y >= GROUND - 2 ? B.grass : y >= GROUND - 10 ? B.soil : B.rock;
    for (let z = 8; z < 120; z++) for (let x = 8; x < 128; x++) grid.data[indexOf(grid, x, y, z)] = block;
  }
  return grid;
}

const rich: Bag = { earth: 1e6, timber: 1e6, stone: 1e6, lumen: 1e6 };

function open(options: { allowance?: Bag; doc?: WorldDoc; scenery?: PlacedProp[] } = {}) {
  const grid = flatLand();
  const base = grid.data.slice();
  const refused: string[] = [];
  const finished: string[] = [];
  const session = createBuildSession({
    grid, base, doc: options.doc ?? defaultDoc("Test"), allowance: options.allowance ?? rich, scenery: options.scenery,
    onCells: () => {}, onProps: () => {}, onDoc: () => {}, onUi: () => {}, onRefuse: (reason) => refused.push(reason),
    onFinished: (design) => finished.push(design),
  });
  return { grid, base, session, refused, finished };
}

const wx = (x: number): number => ORIGIN.x + x * HOME.cell;
const wy = (y: number): number => ORIGIN.y + y * HOME.cell;
const wz = (z: number): number => ORIGIN.z + z * HOME.cell;

/** A hit on the top face of the ground (or of whatever tops the column) at a cell. */
function top(grid: VoxelGrid, x: number, z: number): RayHit {
  let y = grid.ny - 1;
  while (y > 0 && grid.data[indexOf(grid, x, y, z)] === AIR) y--;
  return { grid, x, y, z, block: grid.data[indexOf(grid, x, y, z)], normal: { x: 0, y: 1, z: 0 }, distance: 1, point: { x: grid.origin.x + (x + 0.5) * grid.cell, y: grid.origin.y + (y + 1) * grid.cell, z: grid.origin.z + (z + 0.5) * grid.cell } };
}

function click(session: ReturnType<typeof open>["session"], hit: RayHit): void {
  session.hover(hit);
  session.press(hit);
  session.release();
}

const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.from(a).equals(Buffer.from(b));
const byId = (props: Iterable<PlacedProp>): PlacedProp[] => [...props].sort((a, b) => a.id.localeCompare(b.id));
const count = (data: Uint8Array, block: number): number => data.reduce((n, b) => n + (b === block ? 1 : 0), 0);

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("journal", () => {
  it("replays exactly through any mix of edits, undo and redo", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const random = rng(seed);
      const grid = createGrid("g", 0.25, { x: 0, y: 0, z: 0 }, 8, 8, 8);
      const state: BuildState = { grid, props: new Map(), cleared: new Set(), projects: [] };
      const journal = createJournal(state);
      // The straight-line history: a picture of the state after each entry.
      const picture = () => ({ data: grid.data.slice(), props: byId(state.props.values()) });
      let history = [picture()];
      let at = 0;
      for (let turn = 0; turn < 300; turn++) {
        const roll = random();
        if (roll < 0.2) {
          if (journal.undo()) at--;
        } else if (roll < 0.35) {
          if (journal.redo()) at++;
        } else {
          journal.begin("edit");
          for (let n = 0; n < 1 + Math.floor(random() * 3); n++) {
            const cells = Array.from({ length: 6 }, () => ({ i: Math.floor(random() * 512), from: 0, to: Math.floor(random() * 3) }));
            const id = `p${Math.floor(random() * 5)}`;
            const standing = state.props.get(id);
            const prop: PlacedProp = { id, kind: "bench", x: Math.floor(random() * 9), y: 0, z: 0, rot: 0 };
            journal.record({ cells, ...(standing ? { remove: [standing], ...(random() < 0.5 ? { add: [prop] } : {}) } : { add: [prop] }) });
          }
          if (journal.commit()) {
            history = history.slice(0, at + 1);
            history.push(picture());
            at++;
          }
        }
        expect(picture()).toEqual(history[at]);
      }
    }
  });

  it("forgets old entries at capacity but keeps a draft rewindable", () => {
    const grid = createGrid("g", 0.25, { x: 0, y: 0, z: 0 }, 8, 8, 8);
    const journal = createJournal({ grid, props: new Map(), cleared: new Set(), projects: [] }, () => {}, { entries: 3, changes: 100 });
    const put = (i: number) => {
      journal.begin("put");
      journal.record({ cells: [{ i, from: 0, to: 1 }] });
      journal.commit();
    };
    for (let i = 0; i < 6; i++) put(i);
    let undone = 0;
    while (journal.undo()) undone++;
    expect(undone).toBe(3);
    while (journal.redo());
    journal.startDraft();
    for (let i = 6; i < 16; i++) put(i);
    journal.discardDraft();
    expect(count(grid.data, 1)).toBe(6);
  });
});

describe("conservation", () => {
  it("never mints materials across place, remove, undo and redo", () => {
    const { grid, base, session } = open({ allowance: allowance({ level: 1, echoes: [] }) });
    const random = rng(7);
    const spend = () => balance(allowance({ level: 1, echoes: [] }), session.bill());
    session.setBuild({ snap: 0.5 });
    for (let turn = 0; turn < 250; turn++) {
      const roll = random();
      const x = 20 + Math.floor(random() * 60);
      const z = 20 + Math.floor(random() * 60);
      if (roll < 0.15) session.undo();
      else if (roll < 0.25) session.redo();
      else {
        const category = roll < 0.55 ? "build" : roll < 0.7 ? "terrain" : "build";
        session.setBuild({ category, action: roll > 0.85 ? "remove" : "place", piece: roll < 0.4 ? "block" : "wall", terrain: random() < 0.5 ? "raise" : "lower", brush: 1 });
        click(session, top(grid, x, z));
      }
      for (const left of Object.values(spend())) expect(left).toBeGreaterThanOrEqual(0);
      const doc = session.toDoc();
      expect(session.bill()).toEqual(bill({ edits: doc.edits, props: doc.props }));
    }
    while (session.ui.canUndo) session.undo();
    // Only entries within the journal's reach remain, and all of this run fits.
    expect(same(grid.data, base)).toBe(true);
    expect(session.bill()).toEqual({ earth: 0, timber: 0, stone: 0, lumen: 0 });
  });

  it("refuses what cannot be paid for and consumes nothing", () => {
    const { grid, base, session, refused } = open({ allowance: { earth: 0, timber: 1, stone: 0, lumen: 0 } });
    session.setBuild({ category: "build", piece: "wall" });
    session.hover(top(grid, 60, 60));
    expect(session.ui.hover).toMatchObject({ ok: false, reason: "Not enough timber" });
    click(session, top(grid, 60, 60));
    expect(refused).toContain("Not enough timber");
    expect(same(grid.data, base)).toBe(true);
    expect(session.bill().timber).toBe(0);
  });
});

describe("bounds", () => {
  it("keeps the arrival anchor and the island edge", () => {
    const { grid, base, session, refused } = open();
    const anchor = top(grid, Math.round((-62 - ORIGIN.x) / 0.25), Math.round((0 - ORIGIN.z) / 0.25));
    for (const piece of ["block", "wall"] as const) {
      session.setBuild({ category: "build", piece });
      click(session, anchor);
    }
    session.setBuild({ category: "objects", prop: "bench" });
    click(session, anchor);
    session.setBuild({ category: "terrain", terrain: "raise", brush: 1 });
    click(session, anchor);
    session.setBuild({ category: "blueprints", blueprint: BLUEPRINTS[0].id });
    click(session, anchor);
    expect(refused.every((reason) => reason === "The arrival stone needs this space")).toBe(true);
    expect(refused.length).toBe(5);
    expect(same(grid.data, base)).toBe(true);

    session.setBuild({ category: "build", piece: "wall" });
    click(session, top(grid, 0, 0));
    session.hover({ ...top(grid, 60, 60), point: { x: wx(SIZE.nx - 0.1), y: 0, z: wz(60) } });
    session.setBuild({ rot: 0, size: { w: 12, h: 6, d: 1 } });
    expect(session.ui.hover?.reason).toBe("Outside your island");
  });
});

describe("terrain", () => {
  const surface = (grid: VoxelGrid, x: number, z: number): number => top(grid, x, z).y + 1;

  it("raises, lowers back for free, and never touches a building", () => {
    const { grid, base, session } = open();
    session.setBuild({ category: "build", piece: "wall" });
    click(session, top(grid, 60, 60));
    const walls = () => Array.from(grid.data.keys()).filter((i) => grid.data[i] !== AIR && !isTerrain(grid.data[i])).map((i) => `${i}:${grid.data[i]}`);
    const before = walls();
    const paid = session.bill();
    expect(before.length).toBeGreaterThan(0);
    for (const terrain of ["raise", "raise", "lower", "lower", "lower", "flatten", "terrace", "remove", "add", "paint"] as const) {
      session.setBuild({ category: "terrain", terrain, brush: 3, terrainBlock: B.sand });
      click(session, top(grid, 60, 74));
      expect(walls()).toEqual(before);
    }
    while (session.ui.canUndo) session.undo();
    expect(same(grid.data, base)).toBe(true);
    expect(paid.timber).toBeGreaterThan(0);

    session.setBuild({ category: "terrain", terrain: "raise", brush: 2, terrainBlock: B.grass });
    click(session, top(grid, 40, 40));
    expect(surface(grid, 40, 40)).toBe(GROUND + 2);
    session.setBuild({ terrain: "lower" });
    click(session, top(grid, 40, 40));
    expect(same(grid.data, base)).toBe(true);
    expect(session.bill()).toEqual({ earth: 0, timber: 0, stone: 0, lumen: 0 });
  });

  it("flattens to where the stroke began", () => {
    const { grid, session } = open();
    session.setBuild({ category: "terrain", terrain: "raise", brush: 2 });
    for (let n = 0; n < 3; n++) click(session, top(grid, 60, 60));
    expect(surface(grid, 60, 60)).toBe(GROUND + 6);
    session.setBuild({ terrain: "flatten" });
    session.press(top(grid, 40, 60));
    for (let x = 41; x <= 70; x++) session.drag(top(grid, x, 60));
    session.release();
    for (let x = 40; x <= 68; x++) expect(surface(grid, x, 60)).toBe(GROUND);
    session.undo();
    expect(surface(grid, 60, 60)).toBe(GROUND + 6);
  });

  it("cuts terraces in one metre steps", () => {
    const { grid, session } = open();
    session.setBuild({ category: "terrain", terrain: "terrace", brush: 2 });
    click(session, top(grid, 60, 60));
    expect(surface(grid, 60, 60)).toBe(GROUND + 4);
    click(session, top(grid, 60, 60));
    expect(surface(grid, 60, 60)).toBe(GROUND + 8);
    expect(grid.data[indexOf(grid, 60, GROUND + 7, 60)]).toBe(B.grass);
    expect(grid.data[indexOf(grid, 60, GROUND + 3, 60)]).toBe(B.soil);
  });

  it("raises each column once per stroke and cancels as a whole", () => {
    const { grid, base, session } = open();
    session.setBuild({ category: "terrain", terrain: "raise", brush: 2 });
    session.press(top(grid, 60, 60));
    for (let n = 0; n < 5; n++) session.drag(top(grid, 60, 60));
    expect(surface(grid, 60, 60)).toBe(GROUND + 2);
    session.cancel();
    expect(same(grid.data, base)).toBe(true);
    expect(session.ui.canUndo).toBe(false);
  });

  it("stamps an islet only in free air", () => {
    const { grid, session, refused } = open();
    session.setBuild({ category: "terrain", terrain: "islet", brush: 1.5 });
    click(session, top(grid, 60, 60));
    expect(refused).toContain("Something is already here");
    const sky = { ...top(grid, 60, 60), point: { x: wx(100), y: wy(80), z: wz(100) } };
    click(session, sky);
    expect(surface(grid, 100, 100)).toBe(80);
    expect(session.bill().stone).toBeGreaterThan(0);
    expect(session.bill().earth).toBeGreaterThan(0);
  });
});

describe("draft", () => {
  it("discards back to where it began and keeps only what can be paid for", () => {
    const { grid, base, session, refused } = open({ allowance: { earth: 100, timber: 30, stone: 100, lumen: 10 } });
    session.setBuild({ category: "build", piece: "block", block: B.plank, snap: 1 });
    click(session, top(grid, 30, 30));
    const kept = grid.data.slice();
    session.setBuild({ draft: true, piece: "wall", block: B.plank, size: { w: 8, h: 6, d: 1 } });
    click(session, top(grid, 60, 60));
    click(session, top(grid, 60, 80));
    expect(session.ui.pending).toMatchObject({ affordable: false });
    expect(session.bill().timber).toBeGreaterThan(30);
    // The draft is not saved, and leaving or keeping it is refused.
    expect(bill(session.toDoc()).timber).toBe(8);
    expect(session.exit()).toBe(false);
    expect(session.op("keep-draft")).toBe(false);
    expect(refused).toContain("Not enough timber");
    session.undo();
    session.undo();
    expect(session.ui.canUndo).toBe(false);
    session.redo();
    expect(session.exit("discard")).toBe(true);
    expect(same(grid.data, kept)).toBe(true);
    expect(same(grid.data, base)).toBe(false);

    session.setBuild({ draft: true, size: { w: 1, h: 1, d: 1 } });
    click(session, top(grid, 60, 60));
    click(session, top(grid, 80, 80));
    expect(session.op("keep-draft")).toBe(true);
    expect(session.ui.draft).toBe(false);
    session.undo();
    expect(same(grid.data, kept)).toBe(true);
  });
});

describe("blueprints", () => {
  it("builds every design step by step into the same cells in all four turns", () => {
    for (const { id } of BLUEPRINTS) {
      const design = getBlueprint(id)!;
      for (const rot of [0, 1, 2, 3] as Rot[]) {
        const { grid, base, session, refused, finished } = open();
        session.setBuild({ category: "blueprints", blueprint: id, rot, snap: 0.25 });
        click(session, top(grid, 60, 60));
        expect(refused).toEqual([]);
        const project = session.ui.project!;
        expect(project.percent).toBeLessThan(10);
        let steps = 0;
        expect(finished).toEqual([]);
        while (session.ui.project && steps++ < 20) expect(session.op("next-step")).toBe(true);
        expect(session.ui.project).toBeNull();
        // The story counts this, so it is told once, at the last step.
        expect(finished).toEqual([id]);
        const turned = turnDesign(findDesign(id, [])!, rot);
        expect([turned.nx, turned.nz]).toEqual(rot % 2 ? [design.nz, design.nx] : [design.nx, design.nz]);
        const cx = Math.round(60.5 - turned.nx / 2);
        const cz = Math.round(60.5 - turned.nz / 2);
        let wrong = 0;
        for (let y = 0; y < turned.ny; y++)
          for (let z = 0; z < turned.nz; z++)
            for (let x = 0; x < turned.nx; x++) {
              const want = turned.data[x + turned.nx * (z + turned.nz * y)];
              const i = indexOf(grid, cx + x, GROUND + y, cz + z);
              if (grid.data[i] !== (want || base[i])) wrong++;
            }
        expect(wrong).toBe(0);
        expect(session.props().length).toBe(design.props.length);
      }
    }
  }, 60_000);

  it("keeps partial progress, shows what is needed and leaves built parts on cancel", () => {
    const id = BLUEPRINTS[0].id;
    const { grid, base, session } = open({ allowance: { earth: 0, timber: 0, stone: 0, lumen: 0 } });
    session.setBuild({ category: "blueprints", blueprint: id });
    click(session, top(grid, 60, 60));
    expect(session.ui.project).toMatchObject({ canBuild: false });
    expect(session.ui.project!.needs.length).toBeGreaterThan(0);
    expect(session.op("build-all")).toBe(false);
    expect(same(grid.data, base)).toBe(true);
    session.setAllowance(rich);
    expect(session.op("next-step")).toBe(true);
    expect(session.ui.project!.percent).toBeGreaterThan(0);
    expect(session.toDoc().projects[0].done.length).toBeGreaterThan(0);
    const built = grid.data.slice();
    expect(session.op("cancel-project")).toBe(true);
    expect(session.ui.project).toBeNull();
    expect(same(grid.data, built)).toBe(true);
  });
});

describe("selection", () => {
  function hut() {
    const made = open();
    made.session.setBuild({ category: "build", piece: "wall", block: B.plank, snap: 0.5 });
    click(made.session, top(made.grid, 60, 60));
    made.session.setBuild({ action: "select" });
    const wall = top(made.grid, 60, 60);
    click(made.session, wall);
    return made;
  }

  it("moves a structure over itself without losing a cell", () => {
    const { grid, session, refused } = hut();
    const cells = session.ui.selection!.cells;
    expect(cells).toBe(8 * 12 * 2);
    const at = top(grid, 62, 60);
    session.op("move");
    const ground = { ...at, point: { ...at.point, y: 0 } };
    session.hover(ground);
    session.press(ground);
    session.release();
    expect(refused).toEqual([]);
    expect(count(grid.data, B.plank)).toBe(cells);
    expect(grid.data[indexOf(grid, 56, GROUND, 60)]).toBe(AIR);
    session.undo();
    expect(grid.data[indexOf(grid, 56, GROUND, 60)]).toBe(B.plank);
  });

  it("rotates, duplicates, deletes and saves a design", () => {
    const { session, grid } = hut();
    expect(session.op("rotate")).toBe(true);
    expect(session.op("duplicate")).toBe(true);
    expect(count(grid.data, B.plank)).toBe(2 * 192);
    expect(session.saveBlueprint("My wall")).toBe(true);
    expect(session.toDoc().blueprints[0]).toMatchObject({ name: "My wall", nx: 2, ny: 12, nz: 8 });
    expect(session.op("delete")).toBe(true);
    expect(count(grid.data, B.plank)).toBe(192);
    session.setBuild({ category: "blueprints", blueprint: "my1" });
    click(session, top(grid, 30, 30));
    expect(session.op("build-all")).toBe(true);
    expect(count(grid.data, B.plank)).toBe(2 * 192);
  });
});

describe("doc", () => {
  it("round trips the real home island with objects, scenery and a project", () => {
    const home = buildHome();
    const make = (doc: WorldDoc) => {
      const grid = { ...home.grids[0], data: home.grids[0].data.slice() };
      const session = createBuildSession({ grid, base: home.grids[0].data, doc, allowance: rich, scenery: home.props, onCells: () => {}, onProps: () => {}, onDoc: vi.fn(), onUi: () => {} });
      return { grid, session };
    };
    const first = make(defaultDoc("Test"));
    const { grid, session } = first;
    session.setBuild({ category: "objects", prop: "lantern-post" });
    click(session, top(grid, 100, 96));
    session.setBuild({ category: "build", piece: "window" });
    click(session, top(grid, 90, 100));
    session.setBuild({ category: "blueprints", blueprint: BLUEPRINTS[0].id });
    click(session, top(grid, 80, 70));
    const tree = home.props.find((prop) => prop.kind === "cherry-large")!;
    session.setBuild({ category: "build", action: "remove" });
    session.press(null, { origin: { x: tree.x, y: 40, z: tree.z }, dir: { x: 0, y: -1, z: 0 } });
    session.release();

    const saved = session.toDoc();
    expect(saved.cleared).toContain(tree.id);
    expect(saved.props).toHaveLength(1);
    expect(saved.projects).toHaveLength(1);
    const parsed = parseWorldDoc(JSON.parse(JSON.stringify({ ...defaultDoc("Test"), ...saved })))!;
    expect(parsed.problems).toEqual([]);
    const second = make(parsed.doc);
    expect(same(second.grid.data, grid.data)).toBe(true);
    expect(byId(second.session.props())).toEqual(byId(session.props()));
    expect(second.session.bill()).toEqual(session.bill());
    expect(second.session.bill()).toEqual(bill(parsed.doc));
  });
});

describe("remove", () => {
  it("takes a whole object on a plain click and gives its price back", () => {
    const { grid, session } = open();
    session.setBuild({ category: "objects", prop: "bench" });
    click(session, top(grid, 60, 60));
    expect(session.bill().timber).toBe(6);
    session.setBuild({ category: "build", action: "remove" });
    click(session, { ...top(grid, 60, 60), point: { x: wx(60), y: 0, z: wz(60) } });
    expect(session.props()).toEqual([]);
    expect(session.bill().timber).toBe(0);
  });
});

describe("limits", () => {
  const FULL = "Your island is full. Remove something first.";
  // A hit on the ground itself, under the loose cells a nearly full island holds in the air.
  const ground = (grid: VoxelGrid, x: number, z: number): RayHit => ({ ...top(flatLand(), x, z), grid });

  /** A saved island whose edits are just `spare` characters short of the limit: loose cells high in the air. */
  function nearlyFull(spare: number): WorldDoc {
    const base = flatLand().data;
    const data = base.slice();
    const target = DOC_LIMITS.edits - spare;
    let at = indexOf(flatLand(), 0, 64, 0);
    let cells = Math.floor(target / 4) - 2000;
    for (let n = 0; n < cells; n++, at += 2) data[at] = B.plank;
    let edits = encodeDiff(base, data);
    while (edits.length < target - 4) {
      for (cells = Math.ceil((target - edits.length) / 5); cells > 0; cells--, at += 2) data[at] = B.plank;
      edits = encodeDiff(base, data);
    }
    expect(edits.length).toBeLessThanOrEqual(DOC_LIMITS.edits);
    return { ...defaultDoc("Test"), edits };
  }

  it("refuses a change that would pass the edits limit, warning once on the way", () => {
    const { grid, session, refused } = open({ doc: nearlyFull(100) });
    session.setBuild({ category: "build", piece: "block", block: B.plank, snap: 0.25 });
    click(session, ground(grid, 20, 20));
    click(session, ground(grid, 24, 24));
    expect(refused).toEqual(["Your island is nearly full."]);
    session.setBuild({ piece: "wall", size: { w: 12, h: 8, d: 1 } });
    const held = grid.data.slice();
    click(session, ground(grid, 60, 60));
    expect(refused.at(-1)).toBe(FULL);
    expect(same(grid.data, held)).toBe(true);
    expect(session.toDoc().edits.length).toBeLessThanOrEqual(DOC_LIMITS.edits);
  });

  it("will not keep a draft that would pass the limit", () => {
    const { grid, session, refused } = open({ doc: nearlyFull(100) });
    session.setBuild({ draft: true, piece: "wall", block: B.plank, size: { w: 12, h: 8, d: 1 } });
    click(session, ground(grid, 60, 60));
    expect(session.ui.pending).not.toBeNull();
    expect(session.op("keep-draft")).toBe(false);
    expect(refused.at(-1)).toBe(FULL);
    expect(session.toDoc().edits.length).toBeLessThanOrEqual(DOC_LIMITS.edits);
    expect(session.exit("discard")).toBe(true);
  });

  it("holds no more objects or designs than can be saved", () => {
    const props = Array.from({ length: DOC_LIMITS.props }, (_, n): PlacedProp => ({ id: `q${n}`, kind: "flowers", x: -90 + (n % 20), y: 0, z: -14 + Math.floor(n / 20), rot: 0 }));
    const { grid, session, refused } = open({ doc: { ...defaultDoc("Test"), props } });
    session.setBuild({ category: "objects", prop: "bench" });
    click(session, top(grid, 100, 100));
    session.setBuild({ action: "select" });
    click(session, { ...top(grid, 8, 8), point: { x: props[0].x, y: 0, z: props[0].z } });
    expect(session.op("duplicate")).toBe(false);
    expect(refused.filter((reason) => reason === FULL)).toHaveLength(2);
    expect(session.props()).toHaveLength(DOC_LIMITS.props);
  });

  it("waits for the pointer to rest before working out a large islet", () => {
    vi.useFakeTimers();
    const { grid, session } = open();
    session.setBuild({ category: "terrain", terrain: "islet", brush: 4 });
    session.hover({ ...top(grid, 60, 60), point: { x: wx(64), y: wy(80), z: wz(64) } });
    expect(session.view().plan!.changes).toHaveLength(0);
    expect(session.view().brush.length).toBeGreaterThan(0);
    vi.advanceTimersByTime(120);
    expect(session.view().plan!.changes.length).toBeGreaterThan(1000);
    vi.useRealTimers();
  });
});

describe("resuming a draft", () => {
  function begun() {
    const scenery: PlacedProp[] = [{ id: "home-bush", kind: "bush", x: -80, y: 0, z: 6, rot: 0 }];
    const first = open({ scenery });
    first.session.setBuild({ category: "build", piece: "wall", block: B.plank });
    click(first.session, top(first.grid, 30, 30));
    const before = { data: first.grid.data.slice(), props: byId(first.session.props()), doc: first.session.toDoc() };
    expect(first.session.draftDoc()).toBeNull();
    first.session.setBuild({ draft: true });
    click(first.session, top(first.grid, 60, 60));
    first.session.setBuild({ category: "objects", prop: "bench" });
    click(first.session, top(first.grid, 80, 40));
    first.session.setBuild({ category: "build", action: "remove" });
    first.session.press(null, { origin: { x: -80, y: 20, z: 6 }, dir: { x: 0, y: -1, z: 0 } });
    first.session.setBuild({ category: "blueprints", blueprint: BLUEPRINTS[0].id });
    click(first.session, top(first.grid, 70, 90));
    const draft = JSON.parse(JSON.stringify(first.session.draftDoc())) as SavedIsland;
    const second = open({ scenery, doc: { ...defaultDoc("Test"), ...first.session.toDoc() } });
    return { first, second, before, draft };
  }

  it("gives back the same island, and discard returns to where the draft began", () => {
    const { first, second, before, draft } = begun();
    expect(draft.projects).toHaveLength(1);
    expect(draft.props).toHaveLength(1);
    expect(draft.cleared).toContain("home-bush");
    expect(second.session.resumeDraft(draft)).toEqual([]);
    expect(second.session.ui.draft).toBe(true);
    expect(same(second.grid.data, first.grid.data)).toBe(true);
    expect(byId(second.session.props())).toEqual(byId(first.session.props()));
    expect(second.session.draftDoc()).toEqual(draft);
    expect(second.session.toDoc()).toEqual(before.doc);
    expect(second.session.exit("discard")).toBe(true);
    expect(same(second.grid.data, before.data)).toBe(true);
    expect(byId(second.session.props())).toEqual(before.props);
    expect(second.session.toDoc()).toEqual(before.doc);
  });

  it("keeps at the same price as without the interruption", () => {
    const { first, second, draft } = begun();
    second.session.resumeDraft(draft);
    expect(first.session.op("keep-draft")).toBe(true);
    expect(second.session.op("keep-draft")).toBe(true);
    expect(second.session.bill()).toEqual(first.session.bill());
    expect(second.session.toDoc()).toEqual(first.session.toDoc());
  });

  it("applies what it can of a damaged copy and says what it left out", () => {
    const { second, before, draft } = begun();
    const hurt = before.data.slice();
    const at = (x: number, z: number): number => indexOf(second.grid, x, GROUND, z);
    hurt[at(40, 40)] = B.plank;
    // The arrival stone, and a block nobody may place.
    hurt[at(120, 64)] = B.plank;
    hurt[at(42, 40)] = 200;
    const dropped = second.session.resumeDraft({ ...draft, edits: encodeDiff(second.base, hurt), props: [{ id: "x", kind: "bench", x: 999, y: 0, z: 0, rot: 0 }], projects: [{ ...draft.projects[0], cx: -1 }] });
    expect(dropped.length).toBeGreaterThanOrEqual(4);
    expect(second.grid.data[at(40, 40)]).toBe(B.plank);
    expect(second.grid.data[at(120, 64)]).toBe(AIR);
    expect(second.grid.data[at(42, 40)]).toBe(AIR);
    second.session.exit("discard");
    expect(() => second.session.resumeDraft({ ...draft, edits: "not base64!" })).not.toThrow();
  });
});

describe("view", () => {
  it("gives the boxes of the plan, the selection and the current project", () => {
    const { grid, session } = open();
    session.setBuild({ category: "terrain", brush: 5 });
    session.hover(top(grid, 60, 60));
    expect(session.view().plan).toBeNull();
    expect(session.view().planBox!.x1 - session.view().planBox!.x0).toBeGreaterThan(8);
    session.setBuild({ category: "blueprints", blueprint: BLUEPRINTS[0].id });
    click(session, top(grid, 60, 60));
    expect(session.ui.project).toMatchObject({ blueprint: BLUEPRINTS[0].id });
    expect(session.view().projectBox).not.toBeNull();
    session.setBuild({ category: "build", piece: "wall", action: "place" });
    click(session, top(grid, 30, 30));
    expect(session.view().planBox).not.toBeNull();
    session.setBuild({ action: "select" });
    click(session, top(grid, 30, 30));
    expect(session.view().selection).not.toBeNull();
    expect(session.ui.resumable).toBeNull();
  });
});

describe("shortcuts", () => {
  it("maps keys to commands", () => {
    const key = (name: string, mod = false, shift = false) => matchShortcut({ key: name, ctrlKey: mod, metaKey: false, shiftKey: shift });
    // Digits belong to the interface.
    expect(key("2")).toBeNull();
    expect(key("z", true)).toEqual({ type: "undo" });
    expect(key("Z", true, true)).toEqual({ type: "redo" });
    expect(key("Escape")).toEqual({ type: "cancel" });
    expect(key("r", true)).toBeNull();
  });
});

describe("speed", () => {
  it("keeps a hover and a stroke step with the widest brush quick on the real island", () => {
    const home = buildHome();
    const grid = { ...home.grids[0], data: home.grids[0].data.slice() };
    const session = createBuildSession({ grid, base: home.grids[0].data, doc: defaultDoc("Test"), allowance: rich, scenery: home.props, onCells: () => {}, onProps: () => {}, onDoc: () => {}, onUi: () => {} });
    const average = (run: (n: number) => void, times: number): number => {
      const start = performance.now();
      for (let n = 0; n < times; n++) run(n);
      return (performance.now() - start) / times;
    };
    session.setBuild({ category: "terrain", terrain: "raise", brush: 6 });
    const hover = average((n) => session.hover(top(grid, 80 + n, 96)), 30);
    session.press(top(grid, 60, 80));
    const stroke = average((n) => session.drag(top(grid, 62 + n * 2, 80)), 30);
    session.release();
    // Generous limits: this guards against a slow path, not against a busy machine.
    expect(hover).toBeLessThan(10);
    expect(stroke).toBeLessThan(20);
  });
});

describe("the mirror", () => {
  const across = { mirror: { axis: "x" as const, at: -1 } };

  it("builds both sides, prices both and undoes them together", () => {
    const { grid, base, session } = open();
    session.setBuild({ piece: "block", block: B.stone, snap: 0.5 });
    session.hover(top(grid, 40, 40));
    session.setBuild(across);
    const { at } = session.ui.mirror!;
    session.hover(top(grid, 30, 40));
    const one = session.ui.hover!.cost.stone!;
    click(session, top(grid, 30, 40));
    const placed = [...grid.data.keys()].filter((i) => grid.data[i] !== base[i]);
    expect(placed).toHaveLength(16);
    expect(new Set(placed.map((i) => i % grid.nx)).size).toBe(4);
    for (const i of placed) expect(grid.data[i - (i % grid.nx) + (at - (i % grid.nx))]).toBe(B.stone);
    expect(one).toBe(2);
    session.undo();
    expect(same(grid.data, base)).toBe(true);
  });

  it("does a cell on the line once", () => {
    const { grid, base, session } = open();
    session.setBuild({ piece: "block", block: B.stone, snap: 0.5 });
    session.setBuild({ mirror: { axis: "x", at: 60 } });
    click(session, top(grid, 30, 40));
    // Cells 30 and 31 answer 30 and 29, so the column on the line is shared.
    expect([...grid.data.keys()].filter((i) => grid.data[i] !== base[i])).toHaveLength(12);
  });

  it("removes from both sides and refuses the lot when one side falls outside", () => {
    const { grid, base, session, refused } = open();
    session.setBuild({ piece: "block", block: B.stone, snap: 0.5, mirror: { axis: "x", at: 79 } });
    click(session, top(grid, 30, 40));
    session.setBuild({ action: "remove" });
    click(session, top(grid, 48, 40));
    expect(same(grid.data, base)).toBe(true);
    session.setBuild({ action: "place", mirror: { axis: "x", at: 19 } });
    click(session, top(grid, 40, 40));
    expect(same(grid.data, base)).toBe(true);
    expect(refused.at(-1)).toBe("The other side is outside your island");
  });

  it("sets its line with a click and leaves the ground tools alone", () => {
    const { grid, session } = open();
    session.setBuild(across);
    session.setBuild({ placingMirror: true });
    click(session, top(grid, 40, 40));
    expect(session.ui.placingMirror).toBe(false);
    expect(session.ui.mirror!.at).toBe(79);
    expect(session.view().mirror.length).toBeGreaterThan(0);
    session.setBuild({ category: "terrain" });
    expect(session.view().mirror).toEqual([]);
  });

  it("stands a mirrored object on the ground of its own side, and refuses one over the sky", () => {
    const { grid, session, refused } = open();
    // The twin of column 50 is column 29: two cells lower there, and nothing at all further on.
    for (let z = 40; z < 60; z++) for (let x = 20; x < 36; x++) for (let y = GROUND - 2; y < GROUND; y++) grid.data[indexOf(grid, x, y, z)] = AIR;
    session.setBuild({ category: "objects", prop: "lantern-post", mirror: { axis: "x", at: 79 } });
    click(session, top(grid, 50, 50));
    expect(refused).toEqual([]);
    const [one, other] = session.toDoc().props;
    expect(one.y - other.y).toBeCloseTo(2 * HOME.cell);

    session.setBuild({ mirror: { axis: "x", at: 66 } });
    click(session, top(grid, 62, 80));
    expect(refused).toContain("The other side is outside your island");
    expect(session.toDoc().props).toHaveLength(2);
  });

  it("turns a mirrored object to face the other way", () => {
    const { grid, session } = open();
    session.setBuild({ category: "objects", prop: "bench", rot: 1, mirror: { axis: "x", at: 79 } });
    click(session, top(grid, 20, 40));
    const benches = session.props().filter((prop) => prop.kind === "bench");
    expect(benches.map((prop) => prop.rot).sort()).toEqual([1, 3]);
  });
});

describe("the paint roller", () => {
  it("changes the joined face of one block, showing the cost first", () => {
    const { grid, session } = open();
    session.setBuild({ piece: "block", block: B.stone, snap: 1 });
    for (const x of [30, 34, 38]) click(session, top(grid, x, 40));
    click(session, top(grid, 60, 40));
    session.setBuild({ action: "paint", roller: true, block: B.plank });
    session.hover(top(grid, 30, 40));
    expect(session.ui.hover).toMatchObject({ ok: true });
    expect(session.ui.hover!.cost.timber).toBeGreaterThan(0);
    click(session, top(grid, 30, 40));
    // Three blocks in a row share a top face of 48 cells. The one standing apart keeps its stone.
    expect(count(grid.data, B.plank)).toBe(48);
    expect(grid.data[indexOf(grid, 60, GROUND, 40)]).toBe(B.stone);
  });
});
