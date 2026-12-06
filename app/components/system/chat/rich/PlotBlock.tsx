"use client";

// An interactive graph of y = f(x) from a checked ```plot payload, in the spirit of a graphing calculator: drag to move, pinch or Ctrl/⌘ +
// scroll (or the buttons, or + and −) to zoom, point at the graph to trace every curve, and move or play each slider to see its letter change
// the curves. The formulas were read into trees by `parseFormula` and are worked out by `evaluateFormula`; nothing the model wrote is ever
// run. The view, the trace and the sliders live only on screen.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { LocateFixed, Pause, Play, Spline, ZoomIn, ZoomOut } from "lucide-react";
import type { PlotPayload } from "@/lib/ai/sylvie/rich/payloads";
import { formatParam, sample, visibleSegments } from "@/lib/ai/sylvie/rich/plot-scale";
import { formatCoordinate, initialView, panView, traceAt, viewTicks, zoomView, type PlotView } from "@/lib/ai/sylvie/rich/plot-view";
import { formatValue } from "@/lib/ai/sylvie/rich/chart-scale";
import { SERIES_COLORS, useWidth } from "./useWidth";
import styles from "./Rich.module.css";

const PAD = { top: 10, right: 12, bottom: 24, left: 44 };
/** A slider playing sweeps its whole range in this long, then turns back. */
const SWEEP_MS = 4000;

const sameView = (a: PlotView, b: PlotView) => a.x0 === b.x0 && a.x1 === b.x1 && a.y0 === b.y0 && a.y1 === b.y1;

export function PlotBlock({ plot }: { plot: PlotPayload }) {
  const clipId = `plot-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const frame = useRef<HTMLDivElement>(null);
  const width = useWidth(frame);
  const height = Math.round(Math.min(340, Math.max(230, width * 0.62)));
  const start = useMemo(() => initialView(plot), [plot]);
  const [view, setView] = useState<PlotView>(start);
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(plot.params.map(param => [param.name, param.value])));
  const [playing, setPlaying] = useState<Record<string, boolean>>({});
  const [traceX, setTraceX] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const area = { width: Math.max(1, width - PAD.left - PAD.right), height: Math.max(1, height - PAD.top - PAD.bottom) };
  const spanX = view.x1 - view.x0, spanY = view.y1 - view.y0;
  const toX = (x: number) => PAD.left + (area.width * (x - view.x0)) / spanX;
  const toY = (y: number) => PAD.top + area.height * (1 - (y - view.y0) / spanY);
  const planeX = (px: number) => view.x0 + ((px - PAD.left) / area.width) * spanX;
  const planeY = (py: number) => view.y0 + (1 - (py - PAD.top) / area.height) * spanY;

  const samples = Math.min(520, Math.max(140, Math.round(area.width / 1.5)));
  const curves = useMemo(() => plot.functions.map(graph => visibleSegments(sample(graph.formula, [view.x0, view.x1], values, samples), view.y0, view.y1)),
    [plot.functions, view, values, samples]);
  const xTicks = viewTicks(view.x0, view.x1, Math.max(3, Math.round(area.width / 90)));
  const yTicks = viewTicks(view.y0, view.y1, Math.max(3, Math.round(area.height / 55)));
  const zeroX = view.x0 <= 0 && view.x1 >= 0 ? toX(0) : null;
  const zeroY = view.y0 <= 0 && view.y1 >= 0 ? toY(0) : null;
  const traced = traceX === null ? [] : traceAt(plot.functions, traceX, values);

  // ── Sliders that play: each sweeps its range and turns back at the ends. ──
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

  // ── Zoom with Ctrl/⌘ + scroll or a trackpad pinch (which browsers report as a wheel with Ctrl); a plain scroll still scrolls the chat. ──
  const viewRef = useRef(view);
  const geometry = useRef({ planeX, planeY });
  useLayoutEffect(() => { viewRef.current = view; geometry.current = { planeX, planeY }; });
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const anchor = { x: geometry.current.planeX(event.clientX - box.left), y: geometry.current.planeY(event.clientY - box.top) };
      setView(zoomView(viewRef.current, Math.exp(Math.max(-1, Math.min(1, event.deltaY / 120)) * 0.25), anchor));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  // ── Dragging moves the view; two fingers pinch to zoom; a tap or a hover traces. ──
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "drag" | "pinch"; view: PlotView; x: number; y: number; distance: number; moved: boolean } | null>(null);
  const local = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  const startGesture = () => {
    const points = [...pointers.current.values()];
    if (points.length >= 2) {
      const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }];
      gesture.current = { kind: "pinch", view: viewRef.current, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, moved: true };
    } else if (points.length === 1) gesture.current = { kind: "drag", view: viewRef.current, x: points[0]!.x, y: points[0]!.y, distance: 0, moved: false };
    else gesture.current = null;
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, local(event));
    startGesture();
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const point = local(event);
    const current = gesture.current;
    if (!pointers.current.has(event.pointerId) || !current) {
      if (event.pointerType === "mouse") setTraceX(point.x >= PAD.left && point.x <= PAD.left + area.width ? planeX(point.x) : null);
      return;
    }
    pointers.current.set(event.pointerId, point);
    if (current.kind === "pinch") {
      const points = [...pointers.current.values()];
      if (points.length < 2) return;
      const [a, b] = points as [{ x: number; y: number }, { x: number; y: number }];
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const base = current.view;
      const anchor = { x: base.x0 + ((current.x - PAD.left) / area.width) * (base.x1 - base.x0), y: base.y0 + (1 - (current.y - PAD.top) / area.height) * (base.y1 - base.y0) };
      setView(zoomView(base, current.distance / distance, anchor));
      return;
    }
    const dx = point.x - current.x, dy = point.y - current.y;
    if (!current.moved && Math.hypot(dx, dy) < 4) return;
    if (!current.moved) { current.moved = true; setDragging(true); setTraceX(null); }
    const base = current.view;
    setView(panView(base, (-dx / area.width) * (base.x1 - base.x0), (dy / area.height) * (base.y1 - base.y0)));
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (current?.kind === "drag" && !current.moved && event.type === "pointerup") {
      const point = local(event);
      setTraceX(point.x >= PAD.left && point.x <= PAD.left + area.width ? planeX(point.x) : null);
    }
    pointers.current.delete(event.pointerId);
    setDragging(false);
    startGesture();
    // A pinch that ends with one finger down continues as a drag from where it is now, not from where it began.
    if (gesture.current) gesture.current.moved = true;
    if (!pointers.current.size) gesture.current = null;
  };

  const zoomBy = useCallback((factor: number) => setView(now => zoomView(now, factor)), []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const stepX = spanX / 10, stepY = spanY / 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-stepX, 0], ArrowRight: [stepX, 0], ArrowUp: [0, stepY], ArrowDown: [0, -stepY] };
    if (moves[event.key]) { event.preventDefault(); setView(now => panView(now, ...moves[event.key]!)); }
    else if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomBy(0.8); }
    else if (event.key === "-" || event.key === "_") { event.preventDefault(); zoomBy(1.25); }
    else if (event.key === "0") { event.preventDefault(); setView(start); }
  };

  const summary = `Graph${plot.title ? `, ${plot.title}` : ""}: ${[...plot.functions.map(graph => `${graph.label ? `${graph.label}, ` : ""}y = ${graph.expr}`), ...plot.points.map(point => `${point.label ?? "point"} at (${point.x}, ${point.y})`)].join("; ")}. Showing x from ${formatValue(view.x0)} to ${formatValue(view.x1)}.`;
  const legend = plot.functions.length > 1 || plot.functions.some(graph => graph.label);
  const tooltipY = traced.map(value => (value === null ? null : toY(value))).find(value => value !== null && value >= PAD.top && value <= PAD.top + area.height);

  return <figure className={styles.block} style={{ margin: 0 }}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><Spline size={13} aria-hidden="true" />Graph</span>
      {plot.title ? <figcaption className={styles.blockTitle}>{plot.title}</figcaption> : <span className={styles.spacer} />}
      <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoomBy(0.8)}><ZoomIn size={15} /></button>
      <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Zoom out" title="Zoom out (−)" onClick={() => zoomBy(1.25)}><ZoomOut size={15} /></button>
      <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Reset the view" title="Reset view (0)" disabled={sameView(view, start)} onClick={() => setView(start)}><LocateFixed size={15} /></button>
    </div>
    <div ref={frame} className={`${styles.canvas} ${styles.plotArea} ${dragging ? styles.dragging : ""}`} style={{ height }} tabIndex={0}
      aria-label="Interactive graph. Arrow keys move it, plus and minus zoom, 0 resets the view." aria-describedby={`${clipId}-trace`}
      onKeyDown={onKeyDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
      onPointerLeave={event => { if (event.pointerType === "mouse" && !pointers.current.size) setTraceX(null); }}>
      {width > 0 && <svg width={width} height={height} role="img" aria-label={summary.slice(0, 600)}>
        <defs><clipPath id={clipId}><rect x={PAD.left} y={PAD.top} width={area.width} height={area.height} /></clipPath></defs>
        {xTicks.ticks.map(tick => <line key={`gx${tick}`} x1={toX(tick)} x2={toX(tick)} y1={PAD.top} y2={PAD.top + area.height} className={styles.gridLine} />)}
        {yTicks.ticks.map(tick => <line key={`gy${tick}`} x1={PAD.left} x2={PAD.left + area.width} y1={toY(tick)} y2={toY(tick)} className={styles.gridLine} />)}
        {zeroX !== null && <line x1={zeroX} x2={zeroX} y1={PAD.top} y2={PAD.top + area.height} className={styles.axisLine} strokeWidth={1.5} />}
        {zeroY !== null && <line x1={PAD.left} x2={PAD.left + area.width} y1={zeroY} y2={zeroY} className={styles.axisLine} strokeWidth={1.5} />}
        {xTicks.ticks.map(tick => <text key={`tx${tick}`} x={toX(tick)} y={height - 7} textAnchor="middle" className={styles.axisText}>{formatCoordinate(tick, xTicks.step * 10)}</text>)}
        {yTicks.ticks.map(tick => <text key={`ty${tick}`} x={PAD.left - 6} y={toY(tick) + 4} textAnchor="end" className={styles.axisText}>{formatCoordinate(tick, yTicks.step * 10)}</text>)}
        {plot.xLabel && <text x={PAD.left + area.width - 4} y={(zeroY !== null ? Math.min(Math.max(zeroY, PAD.top + 14), PAD.top + area.height) : PAD.top + area.height) - 6} textAnchor="end" className={styles.axisText} fontStyle="italic">{plot.xLabel}</text>}
        {plot.yLabel && <text x={(zeroX !== null ? Math.min(Math.max(zeroX, PAD.left), PAD.left + area.width - 40) : PAD.left) + 6} y={PAD.top + 12} className={styles.axisText} fontStyle="italic">{plot.yLabel}</text>}
        <g clipPath={`url(#${clipId})`}>
          {curves.map((parts, index) => parts.map((part, partIndex) => <polyline key={`c${index}-${partIndex}`} fill="none" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round"
            style={{ stroke: SERIES_COLORS[index % SERIES_COLORS.length] }} points={part.map(([x, y]) => `${toX(x).toFixed(1)},${toY(y).toFixed(1)}`).join(" ")} />))}
          {plot.points.map((point, index) => <g key={`p${index}`}>
            <circle cx={toX(point.x)} cy={toY(point.y)} r={4.5} style={{ fill: "var(--text-primary)", stroke: "var(--surface-2)" }} strokeWidth={2} />
            {point.label && <text x={toX(point.x) + 8} y={toY(point.y) - 8} className={styles.axisText} style={{ fill: "var(--text-primary)", fontWeight: 600 }}>{point.label}</text>}
          </g>)}
          {traceX !== null && <>
            <line x1={toX(traceX)} x2={toX(traceX)} y1={PAD.top} y2={PAD.top + area.height} className={styles.axisLine} strokeDasharray="3 4" />
            {traced.map((value, index) => value === null ? null : <circle key={`t${index}`} cx={toX(traceX)} cy={toY(value)} r={5} strokeWidth={2}
              style={{ fill: "var(--surface-1)", stroke: SERIES_COLORS[index % SERIES_COLORS.length] }} />)}
          </>}
        </g>
      </svg>}
      {traceX !== null && width > 0 && tooltipY !== undefined && tooltipY !== null && plot.functions.length > 0 && <div className={styles.tooltip} aria-hidden="true"
        style={{ left: Math.min(Math.max(toX(traceX), 80), width - 80), top: Math.max(PAD.top, Math.min(tooltipY + 12, height - PAD.bottom - 48)) }}>
        ({formatCoordinate(traceX, spanX)}, {traced.map(value => formatCoordinate(value ?? Number.NaN, spanY)).join(" · ")})
      </div>}
    </div>
    <div id={`${clipId}-trace`} className={styles.trace}>
      {traceX === null ? <span>Drag to move · pinch or Ctrl/⌘ + scroll to zoom · point at a curve to trace it</span>
        : <><span>x = {formatCoordinate(traceX, spanX)}</span>{traced.map((value, index) => <span key={index} style={{ color: SERIES_COLORS[index % SERIES_COLORS.length] }}>
          {plot.functions[index]!.label ?? `y${plot.functions.length > 1 ? index + 1 : ""}`} = {value === null ? "undefined" : formatCoordinate(value, spanY)}</span>)}</>}
    </div>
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
  </figure>;
}
