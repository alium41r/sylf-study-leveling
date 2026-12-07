// The window onto an interactive ```plot graph on the website: what part of the plane is showing, and how zooming, panning and tracing move
// it. Kept apart from drawing so it is tested without a browser. The curves themselves are sampled with `plot-scale.ts`; nothing the model
// wrote is ever run (`formula.ts`).
import { evaluateFormula, type Formula } from "./formula";
import { autoRange, sample, type Point } from "./plot-scale";
import type { PlotPayload } from "./payloads";

export interface PlotView { x0: number; x1: number; y0: number; y1: number }

/** How far one can zoom, as a span of x: not so close that numbers lose meaning, not so far that the payload's bounds are left behind. */
export const VIEW_LIMITS = { minSpan: 1e-4, maxSpan: 4e6 } as const;

/** The view a graph opens on: its x range, and its y range or one chosen from the curves at the sliders' starting values. */
export function initialView(plot: PlotPayload): PlotView {
  const start = Object.fromEntries(plot.params.map((param) => [param.name, param.value]));
  const y = plot.y ?? autoRange(plot.functions.map((graph) => sample(graph.formula, plot.x, start, 160)), plot.points.map((point) => point.y));
  return { x0: plot.x[0], x1: plot.x[1], y0: y[0], y1: y[1] };
}

const clampSpan = (span: number) => Math.min(VIEW_LIMITS.maxSpan, Math.max(VIEW_LIMITS.minSpan, span));

/**
 * Zooms by `factor` (below 1 zooms in) around a point of the plane, which stays where it is on screen. Both axes keep their proportion; a
 * zoom that would pass the limits stops at them.
 */
export function zoomView(view: PlotView, factor: number, anchor: { x: number; y: number } = { x: (view.x0 + view.x1) / 2, y: (view.y0 + view.y1) / 2 }): PlotView {
  if (!(factor > 0) || !Number.isFinite(factor)) return view;
  const spanX = view.x1 - view.x0;
  const spanY = view.y1 - view.y0;
  const nextX = clampSpan(spanX * factor);
  const applied = nextX / spanX;
  const nextY = spanY * applied;
  const ax = (anchor.x - view.x0) / spanX;
  const ay = (anchor.y - view.y0) / spanY;
  return { x0: anchor.x - ax * nextX, x1: anchor.x + (1 - ax) * nextX, y0: anchor.y - ay * nextY, y1: anchor.y + (1 - ay) * nextY };
}

/** Moves the view by a distance in the plane's own units. */
export function panView(view: PlotView, dx: number, dy: number): PlotView {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return view;
  return { x0: view.x0 + dx, x1: view.x1 + dx, y0: view.y0 + dy, y1: view.y1 + dy };
}

/** Gridlines across `low`..`high`, about `count` of them, at 1, 2, 2.5 or 5 times a power of ten, without float noise. */
export function viewTicks(low: number, high: number, count = 6): { step: number; ticks: number[] } {
  const span = high - low;
  if (!(span > 0) || !Number.isFinite(span)) return { step: 1, ticks: [] };
  const rough = span / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((multiple) => multiple * power >= rough) ?? 10) * power;
  const ticks: number[] = [];
  const decimals = Math.max(0, Math.min(12, -Math.floor(Math.log10(step)) + 2));
  for (let value = Math.ceil(low / step - 1e-9) * step, index = 0; value <= high + step * 1e-9 && index < 60; index++, value += step) {
    ticks.push(Number(value.toFixed(decimals)) || 0);
  }
  return { step, ticks };
}

/** A coordinate as written beside the cursor: enough digits to tell neighbouring points apart at this zoom. */
export function formatCoordinate(value: number, span: number): string {
  if (!Number.isFinite(value)) return "undefined";
  const decimals = Math.min(8, Math.max(0, 2 - Math.floor(Math.log10(Math.max(span, 1e-12) / 10))));
  const text = value.toFixed(decimals);
  return text.includes(".") ? text.replace(/\.?0+$/, "").replace(/^-0$/, "0") : text.replace(/^-0$/, "0");
}

/** Each curve's value at `x` for the sliders' values: a number, or null where it is undefined (a gap, a division by zero). */
export function traceAt(functions: readonly { formula: Formula }[], x: number, scope: Readonly<Record<string, number>>): (number | null)[] {
  return functions.map(({ formula }) => {
    const value = evaluateFormula(formula, { ...scope, x });
    return Number.isFinite(value) ? value : null;
  });
}

/**
 * A curve sampled across `x` for drawing: evenly at `count` points, then refined where it is steep (a step bigger than a fortieth of the
 * visible height) or where it starts or stops being defined, up to four halvings a step and `limit` points in all. Steep parts stay smooth
 * and a gap ends near where it really begins. NaN marks an undefined value, as `sample` does.
 */
export function sampleAdaptive(formula: Formula, x: readonly [number, number], scope: Readonly<Record<string, number>>, count: number, ySpan: number, limit = 2400): Point[] {
  const base = sample(formula, x, scope, count);
  const value = (at: number) => { const result = evaluateFormula(formula, { ...scope, x: at }); return Number.isFinite(result) ? result : Number.NaN; };
  const threshold = Math.abs(ySpan) / 40 || Number.POSITIVE_INFINITY;
  const out: Point[] = [base[0]!];
  let budget = Math.max(0, limit - base.length);
  const refine = (a: Point, b: Point, depth: number) => {
    const finiteA = Number.isFinite(a[1]), finiteB = Number.isFinite(b[1]);
    const steep = finiteA && finiteB && Math.abs(b[1] - a[1]) > threshold;
    const edge = finiteA !== finiteB;
    if (depth >= 4 || budget <= 0 || (!steep && !edge)) { out.push(b); return; }
    budget--;
    const middle: Point = [(a[0] + b[0]) / 2, value((a[0] + b[0]) / 2)];
    refine(a, middle, depth + 1);
    refine(middle, b, depth + 1);
  };
  for (let index = 1; index < base.length; index++) refine(base[index - 1]!, base[index]!, 0);
  return out;
}

export type KeyPointKind = "root" | "y-intercept" | "maximum" | "minimum" | "intersection";
/** A point worth noticing on a curve, as a graphing calculator marks them: where it crosses an axis, turns, or meets another curve. */
export interface KeyPoint { x: number; y: number; kind: KeyPointKind; curves: number[] }
export const KEY_POINT_WORDS: Record<KeyPointKind, string> = { root: "x-intercept", "y-intercept": "y-intercept", maximum: "Maximum", minimum: "Minimum", intersection: "Intersection" };

/**
 * The key points of the curves inside a view, at the sliders' values: x-intercepts, the y-intercept, turning points and where two curves
 * meet. Each is found from a sign change between samples and refined by bisection (or, for a turning point, a narrowing search); a sign
 * change across a gap or an asymptote is not a point (the value there is not near zero). At most `limit` points.
 */
export function keyPoints(functions: readonly { formula: Formula }[], view: PlotView, scope: Readonly<Record<string, number>>, samples = 320, limit = 60): KeyPoint[] {
  const spanX = view.x1 - view.x0, spanY = view.y1 - view.y0;
  if (!(spanX > 0) || !(spanY > 0)) return [];
  const at = (index: number, x: number) => { const value = evaluateFormula(functions[index]!.formula, { ...scope, x }); return Number.isFinite(value) ? value : Number.NaN; };
  const xs = Array.from({ length: samples + 1 }, (_, index) => view.x0 + (spanX * index) / samples);
  const values = functions.map((_, index) => xs.map((x) => at(index, x)));
  const found: KeyPoint[] = [];
  const tolerance = spanY * 1e-6;
  const visible = (y: number) => y >= view.y0 - spanY * 0.01 && y <= view.y1 + spanY * 0.01;
  const add = (point: KeyPoint) => {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !visible(point.y)) return;
    const same = found.find((known) => Math.abs(known.x - point.x) < spanX * 1e-4 && Math.abs(known.y - point.y) < spanY * 1e-4 && known.kind === point.kind);
    if (same) { for (const curve of point.curves) if (!same.curves.includes(curve)) same.curves.push(curve); return; }
    found.push(point);
  };
  const bisect = (g: (x: number) => number, low: number, high: number) => {
    let a = low, b = high, ga = g(a);
    for (let step = 0; step < 60; step++) {
      const middle = (a + b) / 2, gm = g(middle);
      if (!Number.isFinite(gm)) return Number.NaN;
      if (gm === 0) return middle;
      if (Math.sign(gm) === Math.sign(ga)) { a = middle; ga = gm; } else b = middle;
    }
    return (a + b) / 2;
  };
  const crossings = (g: (x: number) => number, list: readonly number[], kind: "root" | "intersection", curves: number[], y: (x: number) => number) => {
    for (let index = 1; index < list.length; index++) {
      const a = list[index - 1]!, b = list[index]!;
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      if (a === 0) { add({ x: xs[index - 1]!, y: y(xs[index - 1]!), kind, curves: [...curves] }); continue; }
      if (Math.sign(a) === Math.sign(b) || b === 0) continue;
      const x = bisect(g, xs[index - 1]!, xs[index]!);
      if (Number.isFinite(x) && Math.abs(g(x)) <= tolerance * 10) add({ x, y: y(x), kind, curves: [...curves] });
    }
  };
  functions.forEach((_, curve) => {
    const list = values[curve]!;
    const f = (x: number) => at(curve, x);
    crossings(f, list, "root", [curve], () => 0);
    if (view.x0 <= 0 && view.x1 >= 0) { const y = f(0); if (Number.isFinite(y)) add({ x: 0, y, kind: "y-intercept", curves: [curve] }); }
    for (let index = 1; index < list.length - 1; index++) {
      const a = list[index - 1]!, b = list[index]!, c = list[index + 1]!;
      if (![a, b, c].every(Number.isFinite)) continue;
      const rising = b - a, falling = c - b;
      const kind = rising > 0 && falling < 0 ? "maximum" : rising < 0 && falling > 0 ? "minimum" : null;
      if (!kind) continue;
      // A sharp corner across an asymptote is not a turning point: the curve must stay inside a few heights of the view there.
      if (Math.abs(rising) > spanY * 2 || Math.abs(falling) > spanY * 2) continue;
      let low = xs[index - 1]!, high = xs[index + 1]!;
      for (let step = 0; step < 50; step++) {
        const m1 = low + (high - low) / 3, m2 = high - (high - low) / 3;
        const better = kind === "maximum" ? f(m1) < f(m2) : f(m1) > f(m2);
        if (better) low = m1; else high = m2;
      }
      const x = (low + high) / 2;
      add({ x, y: f(x), kind, curves: [curve] });
    }
  });
  for (let i = 0; i < functions.length; i++) {
    for (let j = i + 1; j < functions.length; j++) {
      const difference = values[i]!.map((value, index) => value - values[j]![index]!);
      crossings((x) => at(i, x) - at(j, x), difference, "intersection", [i, j], (x) => at(i, x));
    }
  }
  return found.sort((a, b) => a.x - b.x).slice(0, limit);
}

/**
 * Gridlines whose labels fit: starting from about one every `spacing` pixels, fewer until every label (as wide as `measure` says) has `gap`
 * pixels of room on either side. Used for both axes (for y, `measure` is the label's height).
 */
export function fitTicks(low: number, high: number, pixels: number, measure: (label: string) => number, format: (value: number, step: number) => string, spacing = 64, gap = 10): { step: number; ticks: number[] } {
  let count = Math.max(2, Math.round(pixels / spacing));
  for (;;) {
    const result = viewTicks(low, high, count);
    if (!result.ticks.length || count <= 2) return result;
    const room = (pixels * result.step) / (high - low);
    const widest = Math.max(...result.ticks.map((tick) => measure(format(tick, result.step))));
    if (room >= widest + gap) return result;
    count--;
  }
}
