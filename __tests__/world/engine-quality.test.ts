// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createQualityGovernor, type Level } from "@/lib/world/engine/quality";

type Governor = ReturnType<typeof createQualityGovernor>;
const run = (governor: Governor, ms: number, seconds: number): Level[] => {
  const changes: Level[] = [];
  for (let t = 0; t < seconds; t += ms / 1000) {
    const next = governor.frame(ms / 1000);
    if (next !== null) changes.push(next);
  }
  return changes;
};

describe("quality governor", () => {
  it("steps down when frames stay slow", () => {
    const governor = createQualityGovernor("auto");
    expect(run(governor, 33, 20)).toEqual([0]);
  });

  it("steps up only after a long smooth spell", () => {
    const governor = createQualityGovernor("auto");
    expect(run(governor, 16.6, 10)).toEqual([]);
    expect(run(governor, 16.6, 15)).toEqual([2]);
  });

  it("does not climb back to a level that proved too slow", () => {
    const governor = createQualityGovernor("auto");
    run(governor, 16.6, 20);
    expect(run(governor, 33, 12)[0]).toBe(1);
    expect(run(governor, 16.6, 120)).toEqual([]);
  });

  it("leaves a chosen level alone and ignores long hitches", () => {
    expect(run(createQualityGovernor("high"), 50, 30)).toEqual([]);
    expect(run(createQualityGovernor("auto"), 400, 30)).toEqual([]);
  });
});
