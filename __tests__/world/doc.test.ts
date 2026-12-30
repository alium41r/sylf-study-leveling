/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { B } from "@/lib/world/blocks";
import { HOME, type WorldDoc } from "@/lib/world/contracts";
import { defaultDoc, DOC_LIMITS, GUIDE_STEPS, parseWorldDoc } from "@/lib/world/doc";
import { ECHOES } from "@/lib/world/gen/echoes";
import { encodeCells, encodeDiff } from "@/lib/world/voxel/codec";

const base = new Uint8Array(HOME.nx * HOME.ny * HOME.nz);
const cellAt = (x: number, y: number, z: number) => {
  const c = (value: number, origin: number) => Math.floor((value - origin) / HOME.cell);
  return c(x, HOME.origin.x) + HOME.nx * (c(z, HOME.origin.z) + HOME.nz * c(y, HOME.origin.y));
};
const editsAt = (...indexes: number[]) => {
  const data = base.slice();
  for (const i of indexes) data[i] = B.stone;
  return encodeDiff(base, data);
};
const bench = (over: object = {}) => ({ id: "b1", kind: "bench", x: -80, y: 0, z: 0, rot: 1, ...over });
const parse = (over: object) => parseWorldDoc({ ...defaultDoc("Home"), ...over })!;

describe("world document", () => {
  it("reads its own default back unchanged with no problems", () => {
    const doc = defaultDoc("Home");
    expect(parseWorldDoc(JSON.parse(JSON.stringify(doc)))).toEqual({ doc, problems: [] });
  });

  it("refuses things that are not a saved island", () => {
    for (const raw of [null, 3, "x", [], {}, { ...defaultDoc("a"), v: 2 }, { ...defaultDoc("a"), generator: 2 }]) expect(parseWorldDoc(raw)).toBeNull();
  });

  it("cleans names", () => {
    const { doc } = parse({ name: `<b>My\u0000\u202e   island</b>${"x".repeat(100)}`, pet: { name: "  \n " }, avatar: { skin: "red" } });
    expect(doc.name).toHaveLength(DOC_LIMITS.islandName);
    expect(doc.name.startsWith("bMy island/bx")).toBe(true);
    expect(doc.pet.name).toBe(defaultDoc("a").pet.name);
    expect(doc.avatar).toEqual(defaultDoc("a").avatar);
  });

  it("snaps and bounds objects, and drops what a player cannot place", () => {
    const { doc, problems } = parse({
      props: [bench({ x: -80.06, y: -0.01, z: 999, rot: 9 }), bench(), bench({ id: "b2", kind: "nope" }), bench({ id: "b3", kind: "__proto__" }), bench({ id: "b4", kind: "arrival-anchor" }), bench({ id: "b5", x: "1" }), bench({ id: "b6", x: -62 }), null],
    });
    expect(doc.props).toEqual([{ id: "b1", kind: "bench", x: -80, y: 0, z: 24, rot: 0 }]);
    expect(Object.is(doc.props[0].y, 0)).toBe(true);
    expect(problems).toEqual(["Some objects could not be kept."]);
  });

  it("protects the arrival anchor, including runs that wrap rows", () => {
    expect(parse({ edits: editsAt(cellAt(-80, 0, 0)) }).problems).toEqual([]);
    for (const at of [cellAt(-63.5, -3, -2), cellAt(-60.1, 3.4, 1.9), cellAt(-62, 0, 0)]) {
      const { doc, problems } = parse({ edits: editsAt(at) });
      expect(problems).toEqual(["The arrival anchor cannot be changed."]);
      expect(doc.edits).toBe("");
    }
    expect(parse({ edits: editsAt(cellAt(-64, 0, 0), cellAt(-70, 0, 2.1)) }).problems).toEqual([]);
    const wide = base.slice();
    const start = cellAt(-70, 0, 0);
    wide.fill(B.stone, start, start + HOME.nx);
    expect(parse({ edits: encodeDiff(base, wide) }).problems).toHaveLength(1);
  });

  it("refuses unreadable, out of range or unknown edits", () => {
    const long = new Uint8Array(base.length + 8);
    const past = long.slice();
    past[base.length + 2] = B.stone;
    const unknown = base.slice();
    unknown[10] = 200;
    for (const edits of ["!!!not base64", encodeDiff(long, past), encodeDiff(base, unknown), "A".repeat(DOC_LIMITS.edits + 4), 7]) {
      const result = parse({ edits });
      expect(result.problems.length).toBeGreaterThan(0);
      expect(result.doc.edits).toBe("");
    }
  });

  it("reads a pet, keeping the name an old save gave the dragon", () => {
    const old: Record<string, unknown> = { ...defaultDoc("Home"), dragon: "Pip" };
    delete old.pet;
    expect(parseWorldDoc(old)).toMatchObject({ problems: [], doc: { pet: { kind: "dragon", name: "Pip", mode: "home", at: null, wear: [] } } });
    expect(parseWorldDoc(old)!.doc).not.toHaveProperty("dragon");
  });

  it("accepts only what a pet can be and wear, and a spot only while it sits", () => {
    const pet = (over: object) => parse({ pet: { ...defaultDoc("a").pet, ...over } }).doc.pet;
    const at = { island: "library", x: 1.5, y: 0, z: -2 };
    expect(pet({ mode: "sit", at })).toMatchObject({ mode: "sit", at });
    for (const bad of [null, { ...at, island: "moon" }, { ...at, island: "toString" }, { ...at, x: "1" }, { ...at, y: Infinity }, { ...at, z: 1e9 }]) {
      expect(pet({ mode: "sit", at: bad })).toMatchObject({ mode: "home", at: null });
    }
    expect(pet({ mode: "follow", at })).toMatchObject({ mode: "follow", at: null });
    expect(pet({ kind: "cat", mode: "fly", name: "<>" })).toMatchObject({ kind: "dragon", mode: "home", name: "Ember" });
    expect(pet({ wear: ["pet:bell", "pet:bell", "wear:hat-wool", "pet:crown", 3] }).wear).toEqual(["pet:bell"]);
  });

  it("limits lists and keeps only known ids", () => {
    const { doc, problems } = parse({
      props: Array.from({ length: DOC_LIMITS.props + 5 }, (_, i) => bench({ id: `p${i}` })),
      echoes: [ECHOES[0].id, ECHOES[0].id, "made-up"],
      guide: [GUIDE_STEPS[0].id, "made-up", 4],
      cleared: ["cherry-1", "cherry-1", "<bad>"],
    });
    expect(doc.props).toHaveLength(DOC_LIMITS.props);
    expect(doc.echoes).toEqual([ECHOES[0].id]);
    expect(doc.guide).toEqual([GUIDE_STEPS[0].id]);
    expect(doc.cleared).toEqual(["cherry-1"]);
    expect(problems).toHaveLength(1);
    expect(GUIDE_STEPS).toHaveLength(9);
  });

  it("checks saved designs and projects", () => {
    const design = (id: string, over: object = {}) => ({ id, name: "Hut", nx: 2, ny: 2, nz: 2, cells: encodeCells(new Uint8Array(8).fill(B.plank)), props: [], ...over });
    const project = (id: string, blueprint: string) => ({ id, blueprint, cx: -5, cy: 70, cz: 3, rot: 2, done: [0, 0, 1, -1, 1.5] });
    const good = parse({ blueprints: [design("mine")], projects: [project("j1", "mine")] });
    expect(good.problems).toEqual([]);
    expect(good.doc.projects[0]).toEqual({ id: "j1", blueprint: "mine", cx: 0, cy: 70, cz: 3, rot: 2, done: [0, 1] });
    const bad = parse({ blueprints: [design("big", { nx: 65 }), design("short", { nx: 1 }), design("junk", { cells: "!!" })], projects: [project("j2", "gone")] });
    expect(bad.doc.blueprints).toEqual([]);
    expect(bad.doc.projects).toEqual([]);
    expect(bad.problems).toHaveLength(2);
    const many = parse({ blueprints: Array.from({ length: DOC_LIMITS.blueprints + 1 }, (_, i) => design(`d${i}`)) });
    expect(many.doc.blueprints).toHaveLength(DOC_LIMITS.blueprints);
  });

  it("flags a document that is too large", () => {
    const cells = encodeCells(Uint8Array.from({ length: 64 * 64 * 24 }, (_, i) => (i % 2 ? B.plank : B.stone)));
    expect(cells.length).toBeLessThanOrEqual(DOC_LIMITS.edits);
    const blueprints = Array.from({ length: 4 }, (_, i) => ({ id: `d${i}`, name: "Big", nx: 64, ny: 24, nz: 64, cells, props: [] }));
    const { problems } = parse({ blueprints } satisfies Partial<Record<keyof WorldDoc, unknown>>);
    expect(problems).toContain("The island is too large to save.");
  });
});
