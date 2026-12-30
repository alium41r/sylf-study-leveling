/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import type { WorldDoc, WorldProgress } from "@/lib/world/contracts";
import { defaultDoc, GUIDE_STEPS, parseWorldDoc } from "@/lib/world/doc";
import { allowance, STARTER } from "@/lib/world/economy";
import { BLUEPRINTS, getBlueprint } from "@/lib/world/gen/blueprints";
import { isOwned, itemOf, MARKET, REWARD_PROPS, WEARABLES } from "@/lib/world/market/catalog";
import { PROP_DEFS } from "@/lib/world/props";
import { CHAPTERS, LETTER_LIMIT, PROMISE_LIMIT } from "@/lib/world/story/chapters";
import { JOBS } from "@/lib/world/story/jobs";
import { DEEDS, fill, liveTasks, tasksOf } from "@/lib/world/story/progress";
import { SIDE_QUESTS } from "@/lib/world/story/sidequests";

const rewards = [...CHAPTERS, ...SIDE_QUESTS, ...JOBS].flatMap((entry) => entry.reward.items ?? []);
const wearIds = new Set(WEARABLES.map((wear) => wear.id));

describe("catalogue", () => {
  it("lists each thing once, at a real price and level", () => {
    expect(new Set(MARKET.map((item) => item.sku)).size).toBe(MARKET.length);
    for (const item of MARKET) {
      expect(Number.isInteger(item.price) && item.price > 0, item.sku).toBe(true);
      expect(item.level).toBeGreaterThanOrEqual(1);
      expect(item.name && item.about).toBeTruthy();
    }
    for (const entry of [...SIDE_QUESTS, ...JOBS]) for (const amount of [entry.reward.xp, entry.reward.sylph]) expect(amount).toBeGreaterThanOrEqual(0);
  });

  it("knows every id the story rewards", () => {
    for (const sku of rewards) expect(wearIds.has(sku) || REWARD_PROPS.includes(sku), sku).toBe(true);
    for (const sku of rewards) expect(itemOf(sku), `${sku} is never sold`).toBeNull();
    for (const wear of WEARABLES) expect(!!itemOf(wear.id) !== rewards.includes(wear.id), wear.id).toBe(true);
  });

  it("leaves no design or object that costs materials out of reach", () => {
    for (const { id } of BLUEPRINTS) expect(isOwned([], `design:${id}`) || !!itemOf(`design:${id}`), id).toBe(true);
    for (const def of Object.values(PROP_DEFS)) {
      const sku = `prop:${def.kind}`;
      if (def.cost) expect(isOwned([], sku) || !!itemOf(sku) || rewards.includes(sku), sku).toBe(true);
    }
  });

  it("gives away every object the designs are furnished with", () => {
    for (const { id } of BLUEPRINTS) for (const prop of getBlueprint(id)!.props) expect(isOwned([], `prop:${prop.kind}`), `${id} ${prop.kind}`).toBe(true);
  });

  it("knows what is free", () => {
    for (const sku of ["design:cozy-cottage", "design:stone-well-garden", "design:garden-gazebo", "prop:bench", "prop:flowers"]) expect(isOwned([], sku)).toBe(true);
    for (const sku of ["design:forest-shrine", "prop:sofa", "prop:pet-bed", "wear:hat-wool", "pet:bell"]) expect(isOwned([], sku)).toBe(false);
    expect(isOwned(["wear:hat-wool"], "wear:hat-wool")).toBe(true);
  });
});

describe("tasks", () => {
  const facts = { deeds: new Set(["promise"]), echoes: 2, studyMinutes: 400, days: 1, quests: 0, jobs: 0 };

  it("counts each kind and never past what is asked", () => {
    expect(tasksOf(CHAPTERS[0].tasks, facts)).toEqual([
      { id: "promise", need: 1, have: 1 }, { id: "cross-home", need: 1, have: 0 }, { id: "greet-pet", need: 1, have: 0 }, { id: "study", need: 25, have: 25 },
    ]);
  });

  it("adds what the island shows to what the server counted", () => {
    const progress = { chapter: 1, tasks: [{ id: "study", need: 25, have: 9 }, { id: "cross-home", need: 1, have: 1 }] } as WorldProgress;
    const doc: WorldDoc = { ...defaultDoc("Home"), guide: ["greet-pet", "promise"], promise: "A doctor." };
    expect(liveTasks(progress, doc).map((task) => task.have)).toEqual([1, 1, 1, 9]);
    // A deed for the promise counts only once it has been written.
    expect(liveTasks(progress, { ...doc, promise: "" })[0].have).toBe(0);
    expect(liveTasks({ chapter: 8, tasks: [] }, doc)).toEqual([]);
  });

  it("fills in the person's own words, once", () => {
    expect(fill("{name} and {pet}: {promise} {other}", { name: "Ada", pet: "Ember", promise: "{name} $&" })).toBe("Ada and Ember: {name} $& {other}");
  });

  it("ends a promise before the next sentence, unless it ends itself", () => {
    const say = (promise: string) => fill("Written: {promise} They read it.", { name: "", pet: "", promise });
    expect(say("a doctor")).toBe("Written: a doctor. They read it.");
    expect(say("A doctor!")).toBe("Written: A doctor! They read it.");
    expect(fill("{promise}", { name: "", pet: "", promise: "a doctor" })).toBe("a doctor");
  });

  it("knows every deed the story and the first steps use", () => {
    for (const chapter of CHAPTERS) for (const task of chapter.tasks) if (task.kind === "deed") expect(DEEDS.has(task.id), task.id).toBe(true);
    for (const step of GUIDE_STEPS) expect(DEEDS.has(step.id), step.id).toBe(true);
  });
});

describe("saved island", () => {
  it("reads a save from before the story with no problems", () => {
    const old: Partial<WorldDoc> = { ...defaultDoc("Home"), guide: ["greet-dragon", "greet-pet", "open-build", "place-something"], pet: { ...defaultDoc("Home").pet, name: "Pip" } };
    delete old.wear;
    delete old.promise;
    delete old.letter;
    const parsed = parseWorldDoc(old)!;
    expect(parsed.problems).toEqual([]);
    expect(parsed.doc).toMatchObject({ guide: ["greet-pet", "open-build", "place-something"], wear: { head: null, neck: null, back: null }, promise: "", letter: "", pet: { name: "Pip" } });
  });

  it("cleans the promise, the letter and the clothes, and reads them back the same", () => {
    const { doc, problems } = parseWorldDoc({
      ...defaultDoc("Home"),
      promise: `  A doctor, "a good one"!\u202e\n${"x".repeat(400)}`,
      letter: `Dear <you>,\r\n\r\n\r\n\r\nkeep\u0007 going. ${"y".repeat(2000)}`,
      wear: { head: "wear:hat-straw", neck: "wear:hat-wool", back: "wear:none", extra: 1 },
    })!;
    expect(problems).toEqual([]);
    expect(doc.promise.startsWith('A doctor, "a good one"!')).toBe(true);
    expect(doc.promise.length).toBeLessThanOrEqual(PROMISE_LIMIT);
    expect(doc.letter.startsWith("Dear you,\n\nkeep going.")).toBe(true);
    expect(doc.letter.length).toBeLessThanOrEqual(LETTER_LIMIT);
    expect(doc.wear).toEqual({ head: "wear:hat-straw", neck: null, back: null, glider: null, trail: null });
    expect(parseWorldDoc(JSON.parse(JSON.stringify(doc)))!.doc).toEqual(doc);
  });
});

describe("allowance", () => {
  it("comes from the start, levels, echoes and receipts, never from study minutes", () => {
    expect(allowance({ level: 1, echoes: [] })).toEqual(STARTER);
    expect(allowance({ level: 2, echoes: ["a"], bought: { earth: 120, lumen: 5 } })).toEqual({
      earth: STARTER.earth + 60 + 120, timber: STARTER.timber + 50, stone: STARTER.stone + 40, lumen: STARTER.lumen + 2 + 10 + 5,
    });
  });
});
