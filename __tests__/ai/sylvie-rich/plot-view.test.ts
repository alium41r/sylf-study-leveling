// The interactive graph's view: opening, zooming, panning, gridlines, coordinates and tracing (`lib/ai/sylvie/rich/plot-view.ts`).
import { describe, expect, it } from "vitest";
import { parsePlot } from "@/lib/ai/sylvie/rich/payloads";
import { VIEW_LIMITS, fitTicks, formatCoordinate, initialView, keyPoints, panView, sampleAdaptive, traceAt, viewTicks, zoomView } from "@/lib/ai/sylvie/rich/plot-view";

const plot = parsePlot('{"x":[-4,4],"functions":[{"expr":"a*x^2"},{"expr":"1/x"}],"params":[{"name":"a","min":-2,"max":2,"value":1}]}')!;

describe("plot view", () => {
  it("opens on the payload's x range and a y range that fits the curves", () => {
    const view = initialView(plot);
    expect([view.x0, view.x1]).toEqual([-4, 4]);
    expect(view.y0).toBeLessThan(0);
    expect(view.y1).toBeGreaterThan(10);
    expect(initialView(parsePlot('{"x":[0,1],"y":[-3,3],"functions":["x"]}')!)).toEqual({ x0: 0, x1: 1, y0: -3, y1: 3 });
  });

  it("zooms around a point that stays put, keeping both axes in proportion, within limits", () => {
    const view = { x0: -10, x1: 10, y0: -5, y1: 5 };
    const zoomed = zoomView(view, 0.5, { x: 5, y: 0 });
    expect(zoomed).toEqual({ x0: -2.5, x1: 7.5, y0: -2.5, y1: 2.5 });
    expect((5 - zoomed.x0) / (zoomed.x1 - zoomed.x0)).toBeCloseTo((5 - view.x0) / (view.x1 - view.x0));
    expect(zoomView(view, 1e-12).x1 - zoomView(view, 1e-12).x0).toBeCloseTo(VIEW_LIMITS.minSpan);
    expect(zoomView(view, 1e12).x1 - zoomView(view, 1e12).x0).toBeCloseTo(VIEW_LIMITS.maxSpan);
    for (const bad of [0, -1, Number.NaN, Infinity]) expect(zoomView(view, bad)).toBe(view);
  });

  it("pans by plane units and ignores non-numbers", () => {
    const view = { x0: 0, x1: 1, y0: 0, y1: 1 };
    expect(panView(view, 2, -1)).toEqual({ x0: 2, x1: 3, y0: -1, y1: 0 });
    expect(panView(view, Number.NaN, 0)).toBe(view);
  });

  it("puts gridlines at round numbers without float noise", () => {
    expect(viewTicks(-1, 1, 4)).toEqual({ step: 0.5, ticks: [-1, -0.5, 0, 0.5, 1] });
    expect(viewTicks(0.1, 0.35, 5).ticks).toEqual([0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
    expect(viewTicks(5, 5).ticks).toEqual([]);
    expect(viewTicks(-1e9, 1e9, 6).ticks.length).toBeLessThanOrEqual(60);
  });

  it("writes coordinates with digits enough for the zoom", () => {
    expect(formatCoordinate(1.23456, 20)).toBe("1.23");
    expect(formatCoordinate(1.23456, 0.02)).toBe("1.23456");
    expect(formatCoordinate(-0.0001, 20)).toBe("0");
    expect(formatCoordinate(Number.NaN, 1)).toBe("undefined");
  });

  it("traces every curve at x with the sliders' values, null where undefined", () => {
    expect(traceAt(plot.functions, 2, { a: 0.5 })).toEqual([2, 0.5]);
    expect(traceAt(plot.functions, 0, { a: 1 })).toEqual([0, null]);
  });
});

describe("adaptive sampling", () => {
  it("adds points where a curve is steep, and none where it is gentle", () => {
    const line = parsePlot('{"functions":["2*x+1"]}')!.functions[0]!.formula;
    expect(sampleAdaptive(line, [-1, 1], {}, 20, 20)).toHaveLength(21);
    const steep = parsePlot('{"functions":["tan(x)"]}')!.functions[0]!.formula;
    const points = sampleAdaptive(steep, [-1.5, 1.5], {}, 20, 10);
    expect(points.length).toBeGreaterThan(21);
    expect(points.every((point, index) => index === 0 || point[0] > points[index - 1]![0])).toBe(true);
    expect(sampleAdaptive(steep, [-1.5, 1.5], {}, 20, 10, 30).length).toBeLessThanOrEqual(30);
  });
});

describe("key points", () => {
  const view = { x0: -4, x1: 4, y0: -5, y1: 10 };
  it("finds the x-intercepts, y-intercept and turning point of a parabola", () => {
    const parabola = parsePlot('{"functions":["x^2-4"]}')!.functions;
    const points = keyPoints(parabola, view, {});
    const of = (kind: string) => points.filter((point) => point.kind === kind);
    expect(of("root").map((point) => point.x)).toEqual([expect.closeTo(-2, 6), expect.closeTo(2, 6)]);
    expect(of("minimum")).toEqual([{ x: expect.closeTo(0, 4), y: expect.closeTo(-4, 6), kind: "minimum", curves: [0] }]);
    expect(of("y-intercept")[0]).toMatchObject({ x: 0, y: -4 });
  });

  it("finds where two curves meet, with both curves named", () => {
    const two = parsePlot('{"functions":["x","4-x"]}')!.functions;
    expect(keyPoints(two, view, {}).find((point) => point.kind === "intersection")).toEqual({ x: expect.closeTo(2, 6), y: expect.closeTo(2, 6), kind: "intersection", curves: [0, 1] });
  });

  it("never mistakes an asymptote for a root or a turning point, and reads the sliders", () => {
    const hyperbola = parsePlot('{"functions":["1/x"]}')!.functions;
    expect(keyPoints(hyperbola, view, {})).toEqual([]);
    const scaled = parsePlot('{"functions":["a*x-2"],"params":[{"name":"a","min":0,"max":4,"value":1}]}')!.functions;
    expect(keyPoints(scaled, view, { a: 2 }).find((point) => point.kind === "root")!.x).toBeCloseTo(1, 6);
  });
});

describe("fitTicks", () => {
  it("drops gridlines until every label has room", () => {
    const measure = (label: string) => label.length * 7;
    const wide = fitTicks(0, 1_000_000, 200, measure, (value) => String(value));
    const room = (200 * wide.step) / 1_000_000;
    expect(room).toBeGreaterThanOrEqual(Math.max(...wide.ticks.map((tick) => measure(String(tick)))) + 10);
    expect(fitTicks(0, 10, 600, measure, (value) => String(value)).ticks.length).toBeGreaterThan(5);
  });
});
