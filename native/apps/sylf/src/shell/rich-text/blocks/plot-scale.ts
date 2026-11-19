// The arithmetic behind a ```plot graph, kept apart from drawing so it is tested without a renderer: rounded axis limits, the curves as
// segments inside the visible range (a curve leaving the graph is cut at its edge, and a jump such as tan's asymptote breaks the line), and a
// y range chosen from the curves when Sylvie gave none.
import { evaluateFormula, type Formula } from "../formula";

/** Rounded limits around `low`..`high` and the step between gridlines, about `count` steps. */
export function niceAxis(low: number, high: number, count = 5): { low: number; high: number; step: number } {
  if (!(high > low)) { const middle = Number.isFinite(low) ? low : 0; low = middle - 1; high = middle + 1; }
  const rough = (high - low) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((multiple) => multiple * power >= rough) ?? 10) * power;
  return { low: Math.floor(low / step + 1e-9) * step, high: Math.ceil(high / step - 1e-9) * step, step };
}

/** The gridline values from `low` to `high` by `step`, without float noise. */
export function axisTicks({ low, high, step }: { low: number; high: number; step: number }): number[] {
  const ticks: number[] = [];
  for (let index = 0, value = low; value <= high + step / 2 && index < 40; index++, value = low + index * step) ticks.push(+value.toFixed(10));
  return ticks;
}

export type Point = [number, number];

/** Values of one formula at `count` evenly spaced x across the range; a value that is not a finite number is NaN. */
export function sample(formula: Formula, x: readonly [number, number], scope: Readonly<Record<string, number>>, count: number): Point[] {
  const points: Point[] = [];
  const steps = Math.max(2, Math.floor(count));
  for (let index = 0; index <= steps; index++) {
    const at = x[0] + ((x[1] - x[0]) * index) / steps;
    const value = evaluateFormula(formula, { ...scope, x: at });
    points.push([at, Number.isFinite(value) ? value : Number.NaN]);
  }
  return points;
}

/** A y range that shows the curves: the middle of their values (a few extremes, like 1/x near 0, are left out), padded, with the points. */
export function autoRange(curves: readonly Point[][], extra: readonly number[] = []): [number, number] {
  const values = [...curves.flatMap((curve) => curve.map(([, y]) => y)), ...extra].filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return [-1, 1];
  const at = (share: number) => values[Math.min(values.length - 1, Math.max(0, Math.round(share * (values.length - 1))))]!;
  let low = values.length > 20 ? at(0.03) : values[0]!;
  let high = values.length > 20 ? at(0.97) : values[values.length - 1]!;
  for (const value of extra) { low = Math.min(low, value); high = Math.max(high, value); }
  const pad = (high - low || Math.abs(high) || 1) * 0.08;
  return [low - pad, high + pad];
}

/**
 * The parts of a sampled curve that lie inside `low`..`high`: a part leaving the range ends at its edge, a gap (NaN) ends a part, and so
 * does a jump bigger than the whole range in one sample, which is an asymptote rather than a steep curve.
 */
export function visibleSegments(points: readonly Point[], low: number, high: number): Point[][] {
  const span = high - low;
  const inside = (y: number) => y >= low && y <= high;
  const edge = (a: Point, b: Point, y: number): Point => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  const parts: Point[][] = [];
  let current: Point[] = [];
  const close = () => { if (current.length > 1) parts.push(current); current = []; };
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!;
    const before = index ? points[index - 1]! : null;
    if (!Number.isFinite(point[1])) { close(); continue; }
    if (before && Number.isFinite(before[1]) && Math.abs(point[1] - before[1]) > span) { close(); }
    else if (before && Number.isFinite(before[1])) {
      const was = inside(before[1]);
      const is = inside(point[1]);
      if (was && !is) { current.push(edge(before, point, point[1] > high ? high : low)); close(); continue; }
      if (!was && is) { current = [edge(before, point, before[1] > high ? high : low)]; }
      if (!was && !is) {
        // Crossing the whole graph between two samples: the part inside is kept.
        if ((before[1] > high && point[1] < low) || (before[1] < low && point[1] > high)) {
          parts.push([edge(before, point, before[1] > high ? high : low), edge(before, point, point[1] > high ? high : low)]);
        }
        continue;
      }
    }
    if (inside(point[1])) current.push(point);
  }
  close();
  return parts;
}

/** A slider's value as written beside it: no more decimals than its step needs. */
export function formatParam(value: number, step: number): string {
  const decimals = Math.min(4, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
  return value.toFixed(decimals).replace(/^-(0\.?0*)$/, "$1");
}
