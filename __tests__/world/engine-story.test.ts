import { beforeEach, describe, expect, it, vi } from "vitest";
import { moodFor } from "@/lib/world/engine/chapter";
import { chimneyOf } from "@/lib/world/engine/chimney";
import { findHanging } from "@/lib/world/engine/lamps";
import { findDesign } from "@/lib/world/build/projects";
import { BLUEPRINTS } from "@/lib/world/gen/blueprints";
import { libraryHall } from "@/lib/world/gen/library-hall";
import { createGrid } from "@/lib/world/voxel/grid";
import { petWear } from "@/lib/world/engine/pet";
import { arrivalScript, closeScript, createMemory, createTeller, openScript, owed, rankScript, waitScript } from "@/lib/world/engine/story";
import { REGIONS, regionOf } from "@/lib/world/render/material";
import { ARRIVAL, CHAPTERS } from "@/lib/world/story/chapters";

const words = () => ({ name: "Ada", pet: "Ember", promise: "a doctor" });
const tellAll = (teller: ReturnType<typeof createTeller>) => {
  const seen: string[] = [];
  for (let scene = teller.scene(); scene; scene = teller.scene()) {
    seen.push(scene.line.text);
    teller.advance(scene.line.replies ? 0 : undefined);
  }
  return seen;
};

describe("telling a scene", () => {
  it("counts the lines, waits for a reply and answers it", () => {
    const teller = createTeller(words);
    const done = vi.fn();
    teller.play(arrivalScript(), done);
    let asked = false;
    for (let scene = teller.scene(); scene && !asked; scene = teller.scene()) {
      if (scene.line.replies) {
        asked = true;
        teller.advance();
        expect(teller.scene()?.index).toBe(scene.index);
        teller.advance(1);
        expect(teller.scene()?.line.text).toBe(scene.line.replies[1].answer);
        expect(teller.scene()?.count).toBe(scene.count + 1);
      } else teller.advance();
    }
    expect(asked).toBe(true);
    expect(done).not.toHaveBeenCalled();
    let last = teller.scene();
    while (teller.scene()) {
      last = teller.scene();
      teller.advance(last?.line.replies ? 0 : undefined);
    }
    expect(last?.asksPromise).toBe(true);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("fills in the names", () => {
    const teller = createTeller(words);
    teller.play({ kind: "open", chapter: 1, lines: [{ by: "sylvie", text: "{name}, {pet}: {promise}" }] });
    expect(teller.scene()?.line.text).toBe("Ada, Ember: a doctor");
  });

  it("queues a second scene and skip ends both, once each", () => {
    const teller = createTeller(words);
    const order: string[] = [];
    teller.play(closeScript(1)!, () => order.push("close"));
    teller.play(openScript(2, true)!, () => order.push("open"));
    expect(teller.scene()?.kind).toBe("close");
    teller.skip();
    expect(order).toEqual(["close", "open"]);
    expect(teller.scene()).toBeNull();
  });

  it("lets an ending scene start the next even when skipped", () => {
    const teller = createTeller(words);
    teller.play(arrivalScript(), () => teller.play(openScript(1, false)!));
    teller.skip();
    expect(teller.scene()?.kind).toBe("open");
    expect(tellAll(teller).length).toBe(CHAPTERS[0].open.length - 1);
  });

  it("has a script for each chapter, the wait and the ranks", () => {
    expect(ARRIVAL.length).toBeGreaterThan(1);
    for (let n = 1; n <= CHAPTERS.length; n++) {
      expect(openScript(n, true)?.lines.length).toBeGreaterThan(0);
      expect(closeScript(n)?.lines.length).toBeGreaterThan(0);
    }
    expect(openScript(8, true)).toBeNull();
    expect(waitScript(2)?.lines[0].text).toContain("level 3");
    expect(rankScript("S")?.chapter).toBe(8);
    expect(rankScript("E")).toBeNull();
  });
});

describe("what has been heard", () => {
  beforeEach(() => localStorage.clear());

  it("owes a chapter once it is begun and within reach", () => {
    const progress = { chapter: 2, startedAt: "2026-12-31", levelMet: true };
    expect(owed(progress, new Set())).toBe(2);
    expect(owed(progress, new Set(["open:2"]))).toBeNull();
    expect(owed({ ...progress, levelMet: false }, new Set())).toBeNull();
    expect(owed({ ...progress, startedAt: null }, new Set())).toBeNull();
    expect(owed({ ...progress, chapter: 8 }, new Set())).toBeNull();
  });

  it("counts earlier chapters as heard on a new device and remembers the rest", () => {
    expect([...createMemory("u", 3, true).heard]).toEqual(["open:1", "open:2", "open:3"]);
    const fresh = createMemory("v", 1, false);
    expect(fresh.heard.size).toBe(0);
    fresh.tell("open:1");
    expect(createMemory("v", 4, true).heard.has("open:4")).toBe(false);
    expect(createMemory("v", 4, true).heard.has("open:1")).toBe(true);
  });
});

describe("the world by chapter", () => {
  const lit = (chapter: number, region: keyof typeof REGIONS, started = true) => moodFor(chapter, started).lit[REGIONS[region]];

  it("lights more as the story goes on", () => {
    const sum = (chapter: number) => moodFor(chapter, true).lit.reduce((a, b) => a + b, 0);
    expect([1, 2, 3, 4].map(sum)).toEqual([1, 2, 3, 4].map(sum).sort((a, b) => a - b));
    expect(lit(1, "plaza")).toBeLessThan(1);
    expect(lit(2, "plaza")).toBe(1);
    expect(lit(5, "library")).toBeLessThan(0.5);
    expect(lit(5, "plaza")).toBe(0);
    expect(moodFor(1, true).tree.bare).toBeGreaterThan(moodFor(4, true).tree.bare);
    expect(moodFor(8, true).lanterns).toBe(true);
    expect(lit(5, "story")).toBe(1);
    expect(lit(6, "market")).toBe(1);
    expect(moodFor(8, true).petals).toBe(1);
    expect(moodFor(5, true)).toMatchObject({ gloom: 1, petals: 0, smoke: false, tree: { glow: 0 } });
    expect(moodFor(1, false).petals).toBe(0);
  });

  it("sorts points into the parts of the world", () => {
    expect(regionOf(-3, 6, -22)).toBe(REGIONS.story);
    expect(regionOf(0, 2, 0)).toBe(REGIONS.plaza);
    expect(regionOf(54.5, -1, -15)).toBe(REGIONS.far);
    expect(regionOf(-70, 2, 0)).toBe(REGIONS.home);
    expect(regionOf(1, 12, -23)).toBe(REGIONS.tree);
  });

  it("puts each of the pet's things in its place", () => {
    expect(petWear(["pet:bell", "pet:ribbon-pet", "nonsense", "constructor"])).toEqual({ bell: "pet:bell", ribbon: "pet:ribbon-pet" });
  });
});

describe("what the story adds", () => {
  it("finds the chimney of a finished cottage", () => {
    const grid = { origin: { x: 0, y: 0, z: 0 }, cell: 0.25 };
    const project = { id: "p", blueprint: BLUEPRINTS[0].id, cx: 0, cy: 0, cz: 0, rot: 0 as const, done: [] };
    const at = chimneyOf({ projects: [project], blueprints: [] }, grid);
    expect(at?.y).toBeGreaterThan(5);
    expect(at!.x).toBeLessThan((findDesign(project.blueprint, [])!.nx * 0.25) / 2);
    expect(chimneyOf({ projects: [], blueprints: [] }, grid)).toBeNull();
  });

  it("finds the lamps hung in the Library", () => {
    const hall = libraryHall();
    const found = findHanging(createGrid("library-hall", 0.25, { x: 0, y: 0, z: 0 }, hall.nx, hall.ny, hall.nz, hall.data));
    expect(found.length).toBeGreaterThanOrEqual(5);
    expect(found.every((lamp) => lamp.top > lamp.y)).toBe(true);
  });
});
