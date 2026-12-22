/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { AIR, B } from "@/lib/world/blocks";
import { HOME } from "@/lib/world/contracts";
import { allowance, balance, bill, canAfford, costOfCells, missing, overBudget, STARTER } from "@/lib/world/economy";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { PROP_DEFS } from "@/lib/world/props";
import { encodeDiff } from "@/lib/world/voxel/codec";

const base = new Uint8Array(4096);
base.fill(B.grass, 0, 1024);
const doc = (data: Uint8Array) => ({ edits: encodeDiff(base, data), props: [] });
const nothing = { earth: 0, timber: 0, stone: 0, lumen: 0 };

describe("world economy", () => {
  it("costs nothing for an untouched island and refunds nothing for dug ground", () => {
    expect(bill(doc(base.slice()))).toEqual(nothing);
    const dug = base.slice().fill(AIR, 0, 512);
    expect(bill(doc(dug))).toEqual(nothing);
  });

  it("returns every resource when what was placed is removed or undone, however often", () => {
    const data = base.slice();
    const before = bill(doc(data));
    for (let round = 0; round < 20; round++) {
      data.fill(B.timber, 2000, 2000 + 8 * (round + 1));
      expect(bill(doc(data)).timber).toBe(round + 1);
      data.set(base.subarray(2000, 2000 + 8 * (round + 1)), 2000);
      expect(bill(doc(data))).toEqual(before);
    }
  });

  it("rounds up once per resource, not once per block or run", () => {
    const data = base.slice();
    data[2000] = B.timber;
    data[2100] = B.plank;
    data[2200] = B.darkwood;
    expect(bill(doc(data))).toEqual({ ...nothing, timber: 1 });
    data.fill(B.timber, 3000, 3007);
    expect(bill(doc(data)).timber).toBe(2);
    expect(costOfCells(new Uint8Array([AIR, B.stone, B.lantern]))).toEqual({ ...nothing, stone: 1, lumen: 1 });
  });

  it("adds the price of objects", () => {
    const cost = PROP_DEFS.bench.cost!;
    const spent = bill({ edits: "", props: [1, 2].map((n) => ({ id: `b${n}`, kind: "bench" as const, x: 0, y: 0, z: 0, rot: 0 as const })) });
    for (const [resource, amount] of Object.entries(cost)) expect(spent[resource as keyof typeof spent]).toBe(amount * 2);
  });

  it("starts generous and grows with study, levels and echoes", () => {
    const start = allowance({ studyMinutes: 0, level: 1, echoes: [] });
    expect(start).toEqual(STARTER);
    const later = allowance({ studyMinutes: 60, level: 3, echoes: ["a", "a"] });
    expect(later.earth).toBe(STARTER.earth + 360 + 120);
    expect(later.timber).toBe(STARTER.timber + 300 + 100);
    expect(later.stone).toBe(STARTER.stone + 240 + 80);
    expect(later.lumen).toBe(STARTER.lumen + 2 + 4 + 10);
    expect(allowance({ studyMinutes: -5, level: 0, echoes: [] })).toEqual(STARTER);
  });

  it("covers the starter cottage with room for a garden before any study", () => {
    const cottage = getBlueprint("cozy-cottage")!;
    const spent = costOfCells(cottage.data, cottage.props.map((prop) => prop.kind));
    for (const resource of ["earth", "timber", "stone", "lumen"] as const) expect(spent[resource]).toBeLessThan(STARTER[resource] * 0.8);
  });

  it("only uses objects a player can place in its designs, so a built design can always be saved", () => {
    for (const { id } of BLUEPRINTS) for (const prop of getBlueprint(id)!.props) expect(PROP_DEFS[prop.kind].cost, `${id} ${prop.kind}`).not.toBeNull();
  });

  it("reports what is short", () => {
    const have = balance(STARTER, { ...nothing, stone: STARTER.stone + 5 });
    expect(have.stone).toBe(-5);
    expect(missing(have, { stone: 3, earth: 1 })).toEqual({ stone: 3 });
    expect(canAfford(have, { earth: 1 })).toBe(true);
    expect(canAfford(have, { stone: 1 })).toBe(false);
  });

  it("lets a reset student keep or shrink what they built, but not add to it", () => {
    const allow = allowance({ studyMinutes: 0, level: 1, echoes: [] });
    const built = { ...nothing, stone: allow.stone + 500 };
    expect(overBudget(allow, built, built)).toEqual({});
    expect(overBudget(allow, { ...built, stone: built.stone - 100 }, built)).toEqual({});
    expect(overBudget(allow, { ...built, stone: built.stone + 1 }, built)).toEqual({ stone: 1 });
    expect(overBudget(allow, { ...nothing, earth: allow.earth + 2 })).toEqual({ earth: 2 });
  });

  it("bills a heavily edited home island in a few milliseconds", () => {
    const home = new Uint8Array(HOME.nx * HOME.ny * HOME.nz);
    const data = home.slice();
    for (let i = 0; i < data.length; i += 64) data.fill(B.stone, i, i + 5);
    const edited = { edits: encodeDiff(home, data), props: [] };
    bill(edited);
    const started = performance.now();
    bill(edited);
    // Generous for a loaded machine; the target on an idle one is under 5 ms.
    expect(performance.now() - started).toBeLessThan(60);
  });
});
