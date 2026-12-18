"use client";

// An interactive graph of y = f(x) from a checked ```plot payload, in the spirit of a graphing calculator:
//
// - drag to move; pinch, Ctrl/⌘ + scroll, double-click or double-tap, the buttons, or + and − to zoom; arrow keys to move; 0 to reset;
// - point at the graph (or tap it) to trace: the nearest curve is highlighted, its key points (x- and y-intercepts, turning points, where
//   curves meet) are marked, and the trace snaps to them and to her labelled points;
// - move or play each slider to see its letter change the curves; Expand shows it large.
//
// The formulas were read into trees by `parseFormula` and are worked out by `evaluateFormula`; nothing the model wrote is ever run. The view,
// the trace and the sliders live only on screen.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type KeyboardEvent, type PointerEvent, type SetStateAction } from "react";
import { LocateFixed, Maximize2, Pause, Play, Spline, ZoomIn, ZoomOut } from "lucide-react";
import type { PlotPayload } from "@/lib/ai/sylvie/rich/payloads";
import { formatParam, visibleSegments } from "@/lib/ai/sylvie/rich/plot-scale";
import { KEY_POINT_WORDS, fitTicks, formatCoordinate, initialView, keyPoints, panView, sampleAdaptive, traceAt, zoomView, type PlotView } from "@/lib/ai/sylvie/rich/plot-view";
import { formatValue } from "@/lib/ai/sylvie/rich/chart-scale";
import { RichDialog } from "./RichDialog";
import { useWidth } from "./useWidth";
import styles from "./Rich.module.css";

/** A calm series set: the accent, then muted tones blended toward the text colour so they sit well on any background. */
const SERIES_COLORS = ["var(--accent-primary)", "color-mix(in srgb, var(--status-green) 75%, var(--text-muted))", "color-mix(in srgb, var(--status-gold) 75%, var(--text-muted))", "color-mix(in srgb, var(--status-red) 70%, var(--text-muted))"] as const;
/** A slider playing sweeps its whole range in this long, then turns back. */
const SWEEP_MS = 4000;
/** How close (in pixels) the pointer must be to a key point or one of her points for the trace to snap to it. */
const SNAP_PX = 10;
/** Tick labels are 11px; this is close to their width per character in the UI font, with room to spare. */
const labelWidth = (label: string) => label.length * 6.6 + 2;
const tickLabel = (value: number, step: number) => formatCoordinate(value, step * 10);
const sameView = (a: PlotView, b: PlotView) => a.x0 === b.x0 && a.x1 === b.x1 && a.y0 === b.y0 && a.y1 === b.y1;

type SetView = Dispatch<SetStateAction<PlotView>>;
interface Trace { x: number; py: number; snapped?: string }

function PlotCanvas({ plot, view, setView, start, values, tall, describedBy }: {
  plot: PlotPayload; view: PlotView; setView: SetView; start: PlotView; values: Record<string, number>; tall?: boolean; describedBy: string;
}) {
  const clipId = `plot-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const frame = useRef<HTMLDivElement>(null);
  const width = useWidth(frame);
  const height = tall
    ? Math.round(Math.max(320, Math.min(typeof window === "undefined" ? 560 : window.innerHeight * 0.62, width * 0.7)))
    : Math.round(Math.min(300, Math.max(200, width * 0.56)));
  const spanX = view.x1 - view.x0, spanY = view.y1 - view.y0;

  // ── Ticks that fit, and a left margin as wide as the widest y label. ──
  const yTicks = fitTicks(view.y0, view.y1, Math.max(1, height - 34), () => 14, tickLabel, 60, 8);
  const left = Math.round(Math.min(76, Math.max(30, Math.max(0, ...yTicks.ticks.map(tick => labelWidth(tickLabel(tick, yTicks.step)))) + 12)));
  const pad = { top: 10, right: 12, bottom: 22, left };
  const area = { width: Math.max(1, width - pad.left - pad.right), height: Math.max(1, height - pad.top - pad.bottom) };
  const xTicks = fitTicks(view.x0, view.x1, area.width, labelWidth, tickLabel, 96, 12);
  const toX = (x: number) => pad.left + (area.width * (x - view.x0)) / spanX;
  const toY = (y: number) => pad.top + area.height * (1 - (y - view.y0) / spanY);
  const planeX = (px: number) => view.x0 + ((px - pad.left) / area.width) * spanX;
  const planeY = (py: number) => view.y0 + (1 - (py - pad.top) / area.height) * spanY;

  // ── Curves, sampled more finely where they are steep. ──
  const samples = Math.min(480, Math.max(140, Math.round(area.width / 1.6)));
  const curves = useMemo(() => plot.functions.map(graph => visibleSegments(sampleAdaptive(graph.formula, [view.x0, view.x1], values, samples, view.y1 - view.y0), view.y0, view.y1)),
    [plot.functions, view, values, samples]);
  const zeroX = view.x0 <= 0 && view.x1 >= 0 ? toX(0) : null;
  const zeroY = view.y0 <= 0 && view.y1 >= 0 ? toY(0) : null;

  // ── Tracing: the nearest curve to the pointer, its key points, and a snap to them. ──
  const [trace, setTrace] = useState<Trace | null>(null);
  const tracing = trace !== null;
  // Key points are worked out only while tracing, once per view and slider values.
  const keys = useMemo(() => (tracing ? keyPoints(plot.functions, view, values) : []), [tracing, plot.functions, view, values]);
  const rawTraced = trace ? traceAt(plot.functions, trace.x, values) : [];
  const nearest = trace ? rawTraced.reduce<number | null>((best, value, index) => {
    if (value === null) return best;
    if (best === null) return index;
    return Math.abs(toY(value) - trace.py) < Math.abs(toY(rawTraced[best]!) - trace.py) ? index : best;
  }, null) : null;
  const traceFrom = (px: number, py: number) => {
    if (px < pad.left || px > pad.left + area.width) { setTrace(null); return; }
    let x = planeX(px);
    let snapped: string | undefined;
    const values0 = traceAt(plot.functions, x, values);
    let best: number | null = null;
    values0.forEach((value, index) => { if (value !== null && (best === null || Math.abs(toY(value) - py) < Math.abs(toY(values0[best]!) - py))) best = index; });
    const near = (pointX: number) => Math.abs(toX(pointX) - px) <= SNAP_PX;
    const own = plot.points.find(point => near(point.x) && Math.abs(toY(point.y) - py) <= SNAP_PX * 3);
    if (own) { x = own.x; snapped = own.label ?? "Point"; }
    else {
      const key = keys.find(point => near(point.x) && (best === null || point.curves.includes(best)));
      if (key) { x = key.x; snapped = KEY_POINT_WORDS[key.kind]; }
    }
    setTrace({ x, py, snapped });
  };

  // ── Gestures. The view a gesture works from is kept in a ref updated as it is set, so a pinch that ends in a drag never jumps. ──
  const viewRef = useRef(view);
  const geometry = useRef({ planeX, planeY, area, pad });
  useLayoutEffect(() => { viewRef.current = view; geometry.current = { planeX, planeY, area, pad }; });
  const apply = useCallback((next: PlotView) => { viewRef.current = next; setView(next); }, [setView]);

  // Ctrl/⌘ + scroll or a trackpad pinch (which browsers report as a wheel with Ctrl) zooms at the pointer; a plain scroll still scrolls the chat.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const scaleX = element.clientWidth > 0 && box.width > 0 ? box.width / element.clientWidth : 1;
      const scaleY = element.clientHeight > 0 && box.height > 0 ? box.height / element.clientHeight : scaleX;
      const anchor = { x: geometry.current.planeX((event.clientX - box.left) / scaleX), y: geometry.current.planeY((event.clientY - box.top) / scaleY) };
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      apply(zoomView(viewRef.current, Math.exp(Math.max(-1, Math.min(1, delta / 120)) * 0.25), anchor));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [apply]);

  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "drag" | "pinch"; view: PlotView; x: number; y: number; distance: number; moved: boolean } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastPointer = useRef<string>("mouse");
  const local = (event: PointerEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    const box = element.getBoundingClientRect();
    const scaleX = element.clientWidth > 0 && box.width > 0 ? box.width / element.clientWidth : 1;
    const scaleY = element.clientHeight > 0 && box.height > 0 ? box.height / element.clientHeight : scaleX;
    return { x: (event.clientX - box.left) / scaleX, y: (event.clientY - box.top) / scaleY };
  };
  const startGesture = (moved: boolean) => {
    const points = [...pointers.current.values()];
    if (points.length >= 2) {
      const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }];
      gesture.current = { kind: "pinch", view: viewRef.current, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, moved: true };
    } else if (points.length === 1) gesture.current = { kind: "drag", view: viewRef.current, x: points[0]!.x, y: points[0]!.y, distance: 0, moved };
    else gesture.current = null;
  };
  const zoomAt = (px: number, py: number, factor: number) => apply(zoomView(viewRef.current, factor, { x: planeX(px), y: planeY(py) }));
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    lastPointer.current = event.pointerType;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Not capturable (a synthetic event): the gesture still works inside the graph. */ }
    pointers.current.set(event.pointerId, local(event));
    startGesture(false);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const point = local(event);
    const current = gesture.current;
    if (!pointers.current.has(event.pointerId) || !current) {
      if (event.pointerType === "mouse") traceFrom(point.x, point.y);
      return;
    }
    pointers.current.set(event.pointerId, point);
    const { area: box, pad: margin } = geometry.current;
    if (current.kind === "pinch") {
      const points = [...pointers.current.values()];
      if (points.length < 2) return;
      const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }];
      const base = current.view;
      const anchor = { x: base.x0 + ((current.x - margin.left) / box.width) * (base.x1 - base.x0), y: base.y0 + (1 - (current.y - margin.top) / box.height) * (base.y1 - base.y0) };
      apply(zoomView(base, current.distance / (Math.hypot(a.x - b.x, a.y - b.y) || 1), anchor));
      return;
    }
    const dx = point.x - current.x, dy = point.y - current.y;
    if (!current.moved && Math.hypot(dx, dy) < 4) return;
    if (!current.moved) { current.moved = true; setDragging(true); setTrace(null); }
    const base = current.view;
    apply(panView(base, (-dx / box.width) * (base.x1 - base.x0), (dy / box.height) * (base.y1 - base.y0)));
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!pointers.current.has(event.pointerId)) return;
    const tapped = current?.kind === "drag" && !current.moved && event.type === "pointerup";
    pointers.current.delete(event.pointerId);
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* Already released. */ }
    if (!pointers.current.size) setDragging(false);
    // A pinch that ends with one finger down carries on as a drag from where that finger is now, not from where the pinch began.
    startGesture(true);
    if (!tapped) return;
    const point = local(event);
    if (event.pointerType !== "mouse") {
      const previous = lastTap.current;
      if (previous && event.timeStamp - previous.time < 320 && Math.hypot(point.x - previous.x, point.y - previous.y) < 28) {
        lastTap.current = null;
        zoomAt(point.x, point.y, 0.5);
        return;
      }
      lastTap.current = { time: event.timeStamp, x: point.x, y: point.y };
    }
    traceFrom(point.x, point.y);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const stepX = spanX / 10, stepY = spanY / 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-stepX, 0], ArrowRight: [stepX, 0], ArrowUp: [0, stepY], ArrowDown: [0, -stepY] };
    const move = moves[event.key];
    if (move) { event.preventDefault(); apply(panView(viewRef.current, move[0], move[1])); }
    else if (event.key === "+" || event.key === "=") { event.preventDefault(); apply(zoomView(viewRef.current, 0.8)); }
    else if (event.key === "-" || event.key === "_") { event.preventDefault(); apply(zoomView(viewRef.current, 1.25)); }
    else if (event.key === "0") { event.preventDefault(); apply(start); }
    else if (event.key === "Escape" && trace) { setTrace(null); }
  };

  const summary = `Graph${plot.title ? `, ${plot.title}` : ""}: ${[...plot.functions.map(graph => `${graph.label ? `${graph.label}, ` : ""}y = ${graph.expr}`), ...plot.points.map(point => `${point.label ?? "point"} at (${point.x}, ${point.y})`)].join("; ")}. Showing x from ${formatValue(view.x0)} to ${formatValue(view.x1)}, y from ${formatValue(view.y0)} to ${formatValue(view.y1)}.`;
  const traced = trace ? traceAt(plot.functions, trace.x, values) : [];
  const focusValue = nearest !== null ? traced[nearest] ?? null : null;
  const focusY = focusValue !== null ? toY(focusValue) : null;
  const curveName = (index: number) => plot.functions[index]!.label ?? (plot.functions.length > 1 ? `y${index + 1}` : "y");
  const shownKeys = nearest === null ? [] : keys.filter(point => point.curves.includes(nearest));
  const xLabelY = zeroY !== null ? Math.min(Math.max(zeroY - 6, pad.top + 12), pad.top + area.height - 6) : pad.top + area.height - 6;
  const yLabelX = zeroX !== null ? Math.min(Math.max(zeroX + 6, pad.left + 4), pad.left + area.width - 60) : pad.left + 6;

  return <>
    <div ref={frame} className={`${styles.canvas} ${styles.plotArea} ${dragging ? styles.dragging : ""}`} style={{ height }} tabIndex={0}
      aria-label="Interactive graph. Arrow keys move it, plus and minus zoom, 0 resets the view." aria-describedby={describedBy}
      onKeyDown={onKeyDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
      onDoubleClick={event => {
        if (lastPointer.current !== "mouse") return;
        const element = event.currentTarget;
        const box = element.getBoundingClientRect();
        const scaleX = element.clientWidth > 0 && box.width > 0 ? box.width / element.clientWidth : 1;
        const scaleY = element.clientHeight > 0 && box.height > 0 ? box.height / element.clientHeight : scaleX;
        zoomAt((event.clientX - box.left) / scaleX, (event.clientY - box.top) / scaleY, event.shiftKey ? 2 : 0.5);
      }}
      onPointerLeave={event => { if (event.pointerType === "mouse" && !pointers.current.size) setTrace(null); }}>
      {width > 0 && <svg width={width} height={height} role="img" aria-label={summary.slice(0, 700)}>
        <defs><clipPath id={clipId}><rect x={pad.left} y={pad.top} width={area.width} height={area.height} /></clipPath></defs>
        {xTicks.ticks.map(tick => <line key={`gx${tick}`} x1={toX(tick)} x2={toX(tick)} y1={pad.top} y2={pad.top + area.height} className={styles.gridLine} style={{ opacity: 0.45 }} />)}
        {yTicks.ticks.map(tick => <line key={`gy${tick}`} x1={pad.left} x2={pad.left + area.width} y1={toY(tick)} y2={toY(tick)} className={styles.gridLine} strokeDasharray="2 4" />)}
        {zeroX !== null && <line x1={zeroX} x2={zeroX} y1={pad.top} y2={pad.top + area.height} className={styles.axisLine} strokeWidth={1} />}
        {zeroY !== null && <line x1={pad.left} x2={pad.left + area.width} y1={zeroY} y2={zeroY} className={styles.axisLine} strokeWidth={1} />}
        {xTicks.ticks.map(tick => <text key={`tx${tick}`} x={toX(tick)} y={height - 6} textAnchor="middle" className={styles.axisText}>{tickLabel(tick, xTicks.step)}</text>)}
        {yTicks.ticks.map(tick => <text key={`ty${tick}`} x={pad.left - 7} y={toY(tick) + 3.5} textAnchor="end" className={styles.axisText}>{tickLabel(tick, yTicks.step)}</text>)}
        <g clipPath={`url(#${clipId})`}>
          {plot.xLabel && <text x={pad.left + area.width - 6} y={xLabelY} textAnchor="end" className={styles.axisName}>{plot.xLabel}</text>}
          {plot.yLabel && <text x={yLabelX} y={pad.top + 14} className={styles.axisName}>{plot.yLabel}</text>}
          {curves.map((parts, index) => <g key={`c${index}`} data-curve={index} style={{ stroke: SERIES_COLORS[index % SERIES_COLORS.length], opacity: nearest !== null && nearest !== index ? 0.35 : 1, transition: "opacity .15s" }}>
            {parts.map((part, partIndex) => <polyline key={partIndex} fill="none" strokeWidth={nearest === index ? 2.5 : 2} strokeLinejoin="round" strokeLinecap="round"
              points={part.map(([x, y]) => `${toX(x).toFixed(1)},${toY(y).toFixed(1)}`).join(" ")} />)}
          </g>)}
          {shownKeys.map((point, index) => <circle key={`k${index}`} cx={toX(point.x)} cy={toY(point.y)} r={3} strokeWidth={1.25} style={{ fill: "var(--surface-1)", stroke: "var(--text-muted)" }}>
            <title>{`${KEY_POINT_WORDS[point.kind]} (${formatCoordinate(point.x, spanX)}, ${formatCoordinate(point.y, spanY)})`}</title>
          </circle>)}
          {plot.points.map((point, index) => {
            const px = toX(point.x), py = toY(point.y);
            const flipX = px > pad.left + area.width * 0.68;
            const flipY = py < pad.top + 22;
            return <g key={`p${index}`}>
              <circle cx={px} cy={py} r={3.5} style={{ fill: "var(--text-primary)", stroke: "var(--surface-1)" }} strokeWidth={1.5} />
              {point.label && <text x={flipX ? px - 8 : px + 8} y={flipY ? py + 16 : py - 8} textAnchor={flipX ? "end" : "start"} className={styles.pointLabel}>{point.label}</text>}
            </g>;
          })}
          {trace && <>
            <line x1={toX(trace.x)} x2={toX(trace.x)} y1={pad.top} y2={pad.top + area.height} className={styles.axisLine} strokeDasharray="2 4" style={{ opacity: 0.7 }} />
            {traced.map((value, index) => value === null ? null : <circle key={`t${index}`} cx={toX(trace.x)} cy={toY(value)} r={index === nearest ? 4.5 : 3} strokeWidth={1.75}
              style={{ fill: index === nearest ? SERIES_COLORS[index % SERIES_COLORS.length] : "var(--surface-1)", stroke: SERIES_COLORS[index % SERIES_COLORS.length] }} />)}
          </>}
        </g>
      </svg>}
      {trace && width > 0 && focusY !== null && focusY >= pad.top && focusY <= pad.top + area.height && <div className={styles.tooltip} aria-hidden="true"
        style={{ left: Math.min(Math.max(toX(trace.x), 90), width - 90), top: focusY > pad.top + 56 ? focusY - 44 : Math.min(focusY + 14, height - pad.bottom - 40) }}>
        {trace.snapped && <strong style={{ display: "block" }}>{trace.snapped}</strong>}
        <span style={{ color: SERIES_COLORS[nearest! % SERIES_COLORS.length] }}>●</span> ({formatCoordinate(trace.x, spanX)}, {formatCoordinate(focusValue!, spanY)})
      </div>}
    </div>
    <div id={describedBy} className={styles.trace}>
      {trace === null ? <span>Drag to move · pinch, Ctrl/⌘ + scroll or double-click to zoom · point at a curve to trace it</span>
        : <><span>x = {formatCoordinate(trace.x, spanX)}</span>{traced.map((value, index) => <span key={index} style={{ color: SERIES_COLORS[index % SERIES_COLORS.length], fontWeight: index === nearest ? 700 : 400 }}>
          {curveName(index)} = {value === null ? "undefined" : formatCoordinate(value, spanY)}</span>)}</>}
    </div>
  </>;
}

function Controls({ zoom, reset, canReset, onExpand }: { zoom: (factor: number) => void; reset: () => void; canReset: boolean; onExpand?: () => void }) {
  return <>
    <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoom(0.8)}><ZoomIn size={15} /></button>
    <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoom(1.25)}><ZoomOut size={15} /></button>
    <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Reset the view" title="Reset view (0)" disabled={!canReset} onClick={reset}><LocateFixed size={15} /></button>
    {onExpand && <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Expand the graph" title="Expand" onClick={onExpand}><Maximize2 size={15} /></button>}
  </>;
}

export function PlotBlock({ plot }: { plot: PlotPayload }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const start = useMemo(() => initialView(plot), [plot]);
  const [view, setView] = useState<PlotView>(start);
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(plot.params.map(param => [param.name, param.value])));
  const [playing, setPlaying] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  // ── Sliders that play: each sweeps its range and turns back at the ends. Only ever started by the student. ──
  const direction = useRef<Record<string, 1 | -1>>({});
  const anyPlaying = Object.values(playing).some(Boolean);
  useEffect(() => {
    if (!anyPlaying) return;
    let frameId = 0, last = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(64, now - last); last = now;
      setValues(current => {
        const next = { ...current };
        for (const param of plot.params) {
          if (!playing[param.name]) continue;
          const span = param.max - param.min;
          let sign = direction.current[param.name] ?? 1;
          let value = (current[param.name] ?? param.value) + sign * span * (elapsed / SWEEP_MS);
          if (value >= param.max) { value = param.max; sign = -1; }
          if (value <= param.min) { value = param.min; sign = 1; }
          direction.current[param.name] = sign;
          next[param.name] = value;
        }
        return next;
      });
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [anyPlaying, playing, plot.params]);

  const zoom = useCallback((factor: number) => setView(now => zoomView(now, factor)), []);
  const reset = useCallback(() => setView(start), [start]);
  const legend = plot.functions.length > 1 || plot.functions.some(graph => graph.label);
  const extras = <>
    {legend && <div className={styles.legend}>{plot.functions.map((graph, index) => <span key={index}><i className={styles.swatch} style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }} />{graph.label ? `${graph.label}: ` : ""}y = {graph.expr}</span>)}</div>}
    {plot.params.map(param => {
      const value = values[param.name] ?? param.value;
      const on = !!playing[param.name];
      return <div key={param.name} className={styles.slider}>
        <button type="button" className={`${styles.iconBtn} ${styles.ghost} ${on ? styles.playing : ""}`} aria-pressed={on} aria-label={on ? `Stop ${param.name}` : `Play ${param.name}`}
          onClick={() => setPlaying(now => ({ ...now, [param.name]: !now[param.name] }))}>{on ? <Pause size={14} /> : <Play size={14} />}</button>
        <input type="range" min={param.min} max={param.max} step={param.step} value={value} aria-label={`Slider ${param.name}`} aria-valuetext={`${param.name} = ${formatParam(value, param.step)}`}
          onChange={event => { const next = Number(event.target.value); setPlaying(now => ({ ...now, [param.name]: false })); setValues(now => ({ ...now, [param.name]: next })); }} />
        <span className={styles.sliderValue}>{param.name} = {formatParam(value, param.step)}</span>
      </div>;
    })}
  </>;
  return <figure className={styles.block} style={{ margin: 0 }}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><Spline size={13} aria-hidden="true" />Graph</span>
      {plot.title ? <figcaption className={styles.blockTitle}>{plot.title}</figcaption> : <span className={styles.spacer} />}
      <Controls zoom={zoom} reset={reset} canReset={!sameView(view, start)} onExpand={() => setExpanded(true)} />
    </div>
    {!expanded && <PlotCanvas plot={plot} view={view} setView={setView} start={start} values={values} describedBy={`${id}-trace`} />}
    {expanded && <div className={styles.pending} role="status">Open in the large view.</div>}
    {!expanded && extras}
    {expanded && <RichDialog title={plot.title ? `Graph: ${plot.title}` : "Graph"} onClose={() => setExpanded(false)}>
      <div className={styles.stack}>
        <div className={styles.row} style={{ justifyContent: "flex-end" }}><Controls zoom={zoom} reset={reset} canReset={!sameView(view, start)} /></div>
        <PlotCanvas plot={plot} view={view} setView={setView} start={start} values={values} tall describedBy={`${id}-trace-big`} />
        {extras}
      </div>
    </RichDialog>}
  </figure>;
}
