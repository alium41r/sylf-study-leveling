import { describe, expect, it } from "vitest";
import { parseFormula } from "@/lib/ai/sylvie/rich/formula";
import { autoRange, axisTicks, formatParam, niceAxis, sample, visibleSegments, type Point } from "@/lib/ai/sylvie/rich/plot-scale";

describe("a graph's axes", () => {
  it("rounds the limits to a step of 1, 2, 2.5 or 5 times a power of ten", () => {
    expect(niceAxis(-5, 5)).toEqual({ low: -6, high: 6, step: 2 });
    expect(niceAxis(0, 0.9)).toEqual({ low: 0, high: 1, step: 0.2 });
    expect(axisTicks(niceAxis(0, 0.9))).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  it("gives an empty or backwards range some room instead of dividing by zero", () => {
    const axis = niceAxis(3, 3);
    expect(axis.high).toBeGreaterThan(axis.low);
    expect(niceAxis(Number.NaN, Number.NaN).high).toBeGreaterThan(niceAxis(Number.NaN, Number.NaN).low);
  });

  it("chooses a y range from the middle of the values, so 1/x near 0 does not flatten the rest", () => {
    const curve = sample(parseFormula("1/x")!, [-5, 5], {}, 200);
    const [low, high] = autoRange([curve]);
    expect(high).toBeLessThan(40);
    expect(low).toBeGreaterThan(-40);
  });

  it("keeps every marked point inside the range", () => {
    const [low, high] = autoRange([sample(parseFormula("x")!, [0, 1], {}, 40)], [25]);
    expect(high).toBeGreaterThanOrEqual(25);
    expect(low).toBeLessThanOrEqual(0);
  });
});

describe("a graph's curves", () => {
  it("samples a formula with the sliders' values", () => {
    expect(sample(parseFormula("a*x", ["x", "a"])!, [0, 2], { a: 3 }, 2)).toEqual([[0, 0], [1, 3], [2, 6]]);
  });

  it("marks undefined values as gaps and breaks the line there", () => {
    const curve = sample(parseFormula("sqrt(x)")!, [-2, 2], {}, 4);
    expect(curve.map(([, y]) => Number.isNaN(y))).toEqual([true, true, false, false, false]);
    expect(visibleSegments(curve, -5, 5)).toHaveLength(1);
  });

  it("cuts a curve where it leaves the graph, at the edge", () => {
    const parts = visibleSegments([[0, 0], [1, 1], [2, 4], [3, 9]] as Point[], -1, 5);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.at(-1)).toEqual([2.2, 5]);
  });

  it("does not join the two sides of an asymptote", () => {
    const parts = visibleSegments(sample(parseFormula("tan(x)")!, [-3, 3], {}, 300), -5, 5);
    expect(parts.length).toBeGreaterThanOrEqual(3);
    for (const part of parts) for (const [, y] of part) { expect(y).toBeGreaterThanOrEqual(-5); expect(y).toBeLessThanOrEqual(5); }
  });

  it("writes a slider's value with the decimals its step needs", () => {
    expect(formatParam(1.234, 0.05)).toBe("1.23");
    expect(formatParam(2, 1)).toBe("2");
    expect(formatParam(-0.0001, 0.1)).toBe("0.0");
  });
});
