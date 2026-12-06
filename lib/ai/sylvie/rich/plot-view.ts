// The window onto an interactive ```plot graph on the website: what part of the plane is showing, and how zooming, panning and tracing move
// it. Kept apart from drawing so it is tested without a browser. The curves themselves are sampled with `plot-scale.ts`; nothing the model
// wrote is ever run (`formula.ts`).
import { evaluateFormula, type Formula } from "./formula";
import { autoRange, sample } from "./plot-scale";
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
