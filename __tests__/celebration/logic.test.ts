import { describe, expect, it } from "vitest";
import { BLOCK, blockCount, buildClouds, RANK_Z } from "@/app/components/celebration/gl/cloud-mesh";
import { fracture } from "@/lib/celebration/fracture";
import { skyStars, speakStudyTime, studySky } from "@/lib/celebration/sky";
import { CELEBRATION_STYLES, DEFAULT_CELEBRATION_STYLE, parseCelebrationStyle, rankTier } from "@/lib/celebration/styles";
import { celebrationTiming, GATE, INHALE, SKYBREAK, STARFALL } from "@/lib/celebration/timing";
import { RANK_LADDER } from "@/lib/game-engine";

const area = (points: readonly { x: number; y: number }[]) => Math.abs(points.reduce((sum, point, i) => {
  const next = points[(i + 1) % points.length];
  return sum + point.x * next.y - next.x * point.y;
}, 0)) / 2;

/** The part of a polygon that is on screen. Shards run past the edge on purpose, so that nothing shows when they shift. */
const onScreen = (points: readonly { x: number; y: number }[], width: number, height: number) => {
  const edges = [[1, 0, 0], [-1, 0, width], [0, 1, 0], [0, -1, height]];
  return edges.reduce<{ x: number; y: number }[]>((shape, [a, b, c]) => shape.flatMap((point, i) => {
    const next = shape[(i + 1) % shape.length];
    const [here, there] = [a * point.x + b * point.y + c, a * next.x + b * next.y + c];
    const cut = here / (here - there);
    const crossing = here < 0 !== there < 0 ? [{ x: point.x + (next.x - point.x) * cut, y: point.y + (next.y - point.y) * cut }] : [];
    return here >= 0 ? [point, ...crossing] : crossing;
  }), [...points]);
};

describe("celebration styles", () => {
  it("keeps a known choice and falls back for anything else", () => {
    for (const { id } of CELEBRATION_STYLES) expect(parseCelebrationStyle(id)).toBe(id);
    for (const raw of [null, undefined, "", "meridian", "STARFALL"]) expect(parseCelebrationStyle(raw)).toBe(DEFAULT_CELEBRATION_STYLE);
  });

  it("places every rank of the ladder, lowest first", () => {
    const tiers = [...RANK_LADDER].sort((a, b) => a.level - b.level).map((rung) => rankTier(rung.display));
    expect(tiers).toEqual(tiers.map((_, i) => i + 1));
    expect(rankTier("nobody")).toBe(1);
  });
});

describe("celebration timing", () => {
  it("runs every sequence's beats in order", () => {
    const increasing = (beats: number[]) => beats.every((beat, i) => i === 0 || beat > beats[i - 1]);
    expect(increasing([STARFALL.gather, STARFALL.impact, STARFALL.number, STARFALL.hang, STARFALL.hung])).toBe(true);
    expect(increasing([GATE.collapse, GATE.seed, GATE.reveal, GATE.lanterns, GATE.lanternsEnd, GATE.seam, GATE.open, GATE.opened, GATE.through, GATE.rank])).toBe(true);
    expect(increasing([INHALE.drift, INHALE.pull, INHALE.gone, INHALE.burst, INHALE.back])).toBe(true);
    expect(increasing([...SKYBREAK.cracks, SKYBREAK.leak, SKYBREAK.shatter, SKYBREAK.rise, SKYBREAK.risen])).toBe(true);
  });

  it("speaks before it settles and settles before it closes", () => {
    for (const { id } of CELEBRATION_STYLES) {
      for (const kind of ["level", "rank"] as const) {
        const { words, settled, end } = celebrationTiming(id, kind);
        expect(words).toBeLessThan(settled);
        expect(end - settled).toBeGreaterThan(2);
      }
    }
  });
});

describe("the broken page", () => {
  it.each([[1280, 800], [375, 812], [2560, 1440]])("covers a %i by %i screen exactly, with no gap and no overlap", (width, height) => {
    const glass = fracture(width, height, { x: width / 2, y: height * 0.44 }, 8, 3);
    const total = glass.shards.reduce((sum, shard) => sum + area(onScreen(shard.points, width, height)), 0);
    expect(total / (width * height)).toBeCloseTo(1, 4);
    // `bounds` decides which parts of the page a shard copies, so it must hold everything the shard can show.
    for (const { points, bounds } of glass.shards) {
      for (const point of onScreen(points, width, height)) {
        expect(point.x).toBeGreaterThanOrEqual(bounds.left - 0.01);
        expect(point.x).toBeLessThanOrEqual(bounds.right + 0.01);
        expect(point.y).toBeGreaterThanOrEqual(bounds.top - 0.01);
        expect(point.y).toBeLessThanOrEqual(bounds.bottom + 0.01);
      }
    }
  });

  it("breaks the same way for the same seed", () => {
    const at = { x: 400, y: 300 };
    expect(fracture(800, 600, at, 8, 5)).toEqual(fracture(800, 600, at, 8, 5));
    expect(fracture(800, 600, at, 8, 5)).not.toEqual(fracture(800, 600, at, 8, 6));
  });
});

describe("the scholar's sky", () => {
  it("adds one star a level and never moves the ones already there", () => {
    const before = skyStars(26);
    const after = skyStars(27);
    expect(after).toHaveLength(before.length + 1);
    expect(after.slice(0, before.length).map(({ x, y }) => [x, y])).toEqual(before.map(({ x, y }) => [x, y]));
  });

  it("makes stars only from real study, and counts only that", () => {
    const sky = studySky([{ durationSeconds: 3600, subjectColor: "#22c55e" }, { durationSeconds: 1800, subjectColor: "not a color" }, { durationSeconds: 0 }, { durationSeconds: -5 }, null, "x"]);
    expect(sky.sessions).toBe(2);
    expect(sky.seconds).toBe(5400);
    expect(studySky(undefined)).toMatchObject({ stars: [], sessions: 0, seconds: 0 });
    expect(studySky("oops").sessions).toBe(0);
  });

  it("says study time the way a person would", () => {
    expect(speakStudyTime(5400)).toMatch(/1\s?h(our)?s?.*30/);
    expect(speakStudyTime(1500)).toMatch(/25/);
  });
});

describe("the block clouds", () => {
  const blocks = (stream: Float32Array) => Array.from({ length: blockCount(stream) }, (_, i) => Array.from(stream.subarray(i * 7, i * 7 + 7)));

  it.each([1, 4, 8])("stay on the grid, within budget, and clear of the rank for tier %i", (tier) => {
    const plan = buildClouds(tier);
    expect(blockCount(plan.near)).toBeGreaterThan(300);
    expect(blockCount(plan.near) + blockCount(plan.far)).toBeLessThan(14_000);
    for (const [x, top, z, height] of [...blocks(plan.near), ...blocks(plan.far)]) {
      expect(Math.abs(x / BLOCK - Math.round(x / BLOCK))).toBeLessThan(1e-3);
      expect(Math.abs(top / BLOCK - Math.round(top / BLOCK))).toBeLessThan(1e-3);
      expect(height).toBeGreaterThan(0);
      if (z > RANK_Z && Math.abs(x) < 5) expect(top).toBeLessThanOrEqual(3.75);
    }
  });

  it("draw the nearest first and are the same every time", () => {
    const { near } = buildClouds(4);
    const depths = blocks(near).map((block) => block[2]);
    expect(depths).toEqual([...depths].sort((a, b) => b - a));
    expect(buildClouds(4).near).toEqual(near);
  });
});
