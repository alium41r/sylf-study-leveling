"use client";
// Ink over one page, ported from Sylf Native's InkView.web.tsx (the code its desktop app runs): Pointer Events with coalesced samples,
// so every sample the digitizer sends reaches sylf-ink/1, and two canvases, finished strokes redrawn only when the scene changes and
// the live stroke, lasso and eraser ring drawn on their own layer every frame. Each canvas is the size of the view, never the page.
//
// What it adds for Resources: a Read mode in which touch and the mouse move the page while a pen still writes, the pen's eraser
// button honouring `buttonErases`, and the end of a pan reported so the reader can let it glide.
import { useEffect, useLayoutEffect, useRef } from "react";
import { inkOpacity } from "@/lib/notes/ink-geometry";
import type { InkBrush } from "@/lib/notes/ink";
import { brushOf, eraserRadius, liveOutline, shapeSamples, type InkCamera, type InkScene, type InkToolState, type Point, type RenderStroke } from "@/lib/notes/reader";

export type ReaderMode = "read" | "write";
export interface InkCanvasProps {
  scene: InkScene;
  /** The page point at the view's top-left corner, and pixels per page unit. */
  camera: InkCamera;
  width: number;
  height: number;
  tool: InkToolState;
  mode: ReaderMode;
  selection: string[];
  onSelection(ids: string[]): void;
  /** A finger, or in Read mode the mouse: the reader moves the view. */
  onPan?(dx: number, dy: number): void;
  onPanEnd?(): void;
  /** Two fingers: scale since they landed, at a point on the screen, previewed and then laid out once. */
  onPagePinch?(phase: "start" | "move" | "end", scale: number, x: number, y: number): void;
  /** A pen was seen: the reader may make fingers scroll, as tablets expect. */
  onPenSeen?(): void;
  /**
   * Where a pointer is on the page, in page units, when the surface is not a plain box on screen (a PDF page the student rotated).
   * Without it the camera and the canvas's own box place the pointer.
   */
  pagePoint?(clientX: number, clientY: number): Point;
  /** The colour ink is shown in, for a dark page that adapts its ink; the stored colour never changes. */
  displayColor?(color: string): string;
  /** Canvas pixels per CSS pixel; by default the screen's, at most 2. A pinch drops it to 1 while the page is shown scaled. */
  density?: number;
}


type Sample = [number, number, number, number, number, number, number, number];
/** A pointer that was cancelled before this handler ran cannot be captured; the stroke still works without capture. */
const capture = (element: Element, pointer: number) => { try { element.setPointerCapture(pointer); } catch { /* Not capturable. */ } };
const SELECTION_FALLBACK = "#4a6cf7";
/** Split very long continuous strokes so perfect-freehand stays 60fps on the live canvas. */
const LONG_STROKE_SPLIT = 4096;
/** The student's accent, read from the theme: accepts hex, rgb/rgba, oklch, hsl. */
const accentOf = (element: Element | null) => {
  if (!element || typeof getComputedStyle === "undefined") return SELECTION_FALLBACK;
  const style = getComputedStyle(element);
  const value = style.getPropertyValue("--aloft-accent").trim() || style.getPropertyValue("--accent-primary").trim();
  return value || SELECTION_FALLBACK;
};
const isPenEraserButton = (native: PointerEvent) =>
  native.pointerType === "pen" && (native.button === 5 || (native.buttons & 32) !== 0 || native.button === 2 || (native.buttons & 2) !== 0);

export default function InkCanvas(props: InkCanvasProps) {
  const base = useRef<HTMLCanvasElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  // Handlers and drawing read the newest props; this runs before any effect below that draws.
  useLayoutEffect(() => { latest.current = props; });
  const paths = useRef(new Map<string, { version: number; path: Path2D }>());
  const gesture = useRef<{ kind: "draw" | "erase" | "lasso" | "move" | "pan"; pointer: number; started: number; points: Sample[]; path: Point[]; origin?: Point; last?: Point; style?: InkBrush } | null>(null);
  const touches = useRef(new Map<number, Point>());
  const penPointer = useRef<number | null>(null);
  const pagePinch = useRef<{ spread: number; factor: number; center: Point } | null>(null);
  const frame = useRef(0);
  // Where a mouse or a hovering pen is while the eraser is in hand, so its reach shows before it touches anything.
  const hover = useRef<Point | null>(null);
  const dpr = props.density ?? (typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1));
  const accent = useRef<string | null>(null);
  const selectionColor = () => (accent.current ??= accentOf(live.current));

  const pathFor = (stroke: RenderStroke) => {
    const cached = paths.current.get(stroke.id);
    if (cached && cached.version === stroke.version) return cached.path;
    const path = new Path2D(stroke.d);
    paths.current.set(stroke.id, { version: stroke.version, path });
    return path;
  };
  const transform = (ctx: CanvasRenderingContext2D) => {
    const { camera } = latest.current;
    ctx.setTransform(camera.zoom * dpr, 0, 0, camera.zoom * dpr, -camera.x * camera.zoom * dpr, -camera.y * camera.zoom * dpr);
  };
  const drawBase = () => {
    const canvas = base.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { scene, camera, width, height, selection } = latest.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    transform(ctx);
    const view = { x: camera.x, y: camera.y, width: width / camera.zoom, height: height / camera.zoom };
    const drag = gesture.current?.kind === "move" && gesture.current.origin && gesture.current.last ? { dx: gesture.current.last.x - gesture.current.origin.x, dy: gesture.current.last.y - gesture.current.origin.y } : null;
    let strokes: RenderStroke[];
    try { strokes = scene.strokes(); } catch { return; }
    for (const stroke of strokes) {
      const b = stroke.bounds;
      const moving = drag && selection.includes(stroke.id);
      if (!moving && (b.x > view.x + view.width || b.y > view.y + view.height || b.x + b.width < view.x || b.y + b.height < view.y)) continue;
      ctx.globalAlpha = stroke.opacity;
      ctx.fillStyle = latest.current.displayColor ? latest.current.displayColor(stroke.color) : stroke.color;
      if (moving) { ctx.save(); ctx.translate(drag.dx, drag.dy); ctx.fill(pathFor(stroke)); ctx.restore(); } else ctx.fill(pathFor(stroke));
    }
    ctx.globalAlpha = 1;
    const box = selection.length ? scene.boundsOf(selection) : null;
    if (box) {
      ctx.setLineDash([6 / camera.zoom, 4 / camera.zoom]);
      ctx.strokeStyle = selectionColor(); ctx.lineWidth = 1.2 / camera.zoom;
      ctx.strokeRect(box.x - 6 + (drag?.dx ?? 0), box.y - 6 + (drag?.dy ?? 0), box.width + 12, box.height + 12);
      ctx.setLineDash([]);
    }
  };
  const drawLive = () => {
    frame.current = 0;
    const canvas = live.current, ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const g = gesture.current;
    const ring = g?.kind === "erase" ? g.last : !g && latest.current.tool.tool === "eraser" && latest.current.mode === "write" ? hover.current : null;
    if (!g && !ring) return;
    transform(ctx);
    const zoom = latest.current.camera.zoom;
    if (ring) {
      ctx.strokeStyle = "rgba(60,60,70,0.7)"; ctx.lineWidth = 1.2 / zoom;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, eraserRadius(latest.current.tool), 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 0.6 / zoom;
      ctx.beginPath(); ctx.arc(ring.x, ring.y, eraserRadius(latest.current.tool) + 1 / zoom, 0, Math.PI * 2); ctx.stroke();
    }
    if (!g) return;
    if (g.kind === "draw" && g.style) {
      ctx.globalAlpha = inkOpacity(g.style);
      ctx.fillStyle = latest.current.displayColor ? latest.current.displayColor(g.style.color) : g.style.color;
      const d = liveOutline(g.style.shape ? shapeSamples(g.points, g.style.shape) : g.points, g.style);
      if (d) ctx.fill(new Path2D(d));
      ctx.globalAlpha = 1;
    } else if (g.kind === "lasso" && g.path.length > 1) {
      const sel = selectionColor();
      ctx.setLineDash([5 / zoom, 4 / zoom]); ctx.strokeStyle = sel; ctx.lineWidth = 1.4 / zoom; ctx.fillStyle = sel;
      ctx.beginPath(); g.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
      ctx.save(); ctx.globalAlpha = 0.08; ctx.fill(); ctx.restore();
      ctx.stroke(); ctx.setLineDash([]);
    }
  };
  const requestLive = () => { if (!frame.current) frame.current = requestAnimationFrame(drawLive); };

  // Size, camera or selection changes redraw finished strokes.
  useEffect(() => {
    for (const canvas of [base.current, live.current]) {
      if (!canvas) continue;
      const w = Math.max(1, Math.round(props.width * dpr)), h = Math.max(1, Math.round(props.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }
    drawBase();
    requestLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawing reads the latest props through a ref
  }, [props.width, props.height, props.camera.x, props.camera.y, props.camera.zoom, props.selection, props.tool.tool, props.tool.eraserSize, props.mode, props.scene, props.displayColor, dpr]);
  useEffect(() => {
    const scene = props.scene;
    return () => {
      if (gesture.current?.kind === "draw") scene.cancel();
      if (gesture.current?.kind === "erase") scene.endSweep();
    };
  }, [props.scene]);
  useEffect(() => props.scene.subscribe(() => {
    let ids: Set<string>;
    try { ids = new Set(props.scene.strokes().map((s) => s.id)); } catch { return; }
    for (const id of [...paths.current.keys()]) if (!ids.has(id)) paths.current.delete(id);
    drawBase();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawing reads the latest props through a ref
  }), [props.scene]);
  useEffect(() => {
    const baseEl = base.current;
    const liveEl = live.current;
    const onBlur = () => {
      penPointer.current = null;
      touches.current.clear();
      pagePinch.current = null;
    };
    window.addEventListener("blur", onBlur);
    const observer = typeof MutationObserver !== "undefined" ? new MutationObserver(() => {
      accent.current = null;
      if (latest.current.selection.length) drawBase();
    }) : null;
    observer?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-surface-polarity", "style", "class"] });
    return () => {
      window.removeEventListener("blur", onBlur);
      observer?.disconnect();
      if (frame.current) cancelAnimationFrame(frame.current);
      penPointer.current = null;
      for (const canvas of [baseEl, liveEl]) {
        if (canvas) { canvas.width = 0; canvas.height = 0; }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount cleanup & theme observer
  }, []);

  // Read the transform once per event, even when it carries many digitizer samples.
  const pointMapper = () => {
    const custom = latest.current.pagePoint;
    if (custom) return (event: PointerEvent): Point => custom(event.clientX, event.clientY);
    const rect = live.current!.getBoundingClientRect();
    const { camera, width, height } = latest.current;
    const sx = rect.width ? width / rect.width : 1;
    const sy = rect.height ? height / rect.height : 1;
    return (event: PointerEvent): Point => ({
      x: camera.x + (event.clientX - rect.left) * sx / camera.zoom,
      y: camera.y + (event.clientY - rect.top) * sy / camera.zoom,
    });
  };
  const sample = (event: PointerEvent, p: Point, started: number): Sample => [
    p.x, p.y,
    event.pointerType === "pen" ? Math.max(0, Math.min(1, event.pressure)) : 0.5,
    Math.max(0, Math.min(86400000, event.timeStamp - started)),
    Math.max(-90, Math.min(90, event.tiltX || 0)),
    Math.max(-90, Math.min(90, event.tiltY || 0)),
    Math.max(0, Math.min(359, event.twist || 0)),
    Math.max(-1, Math.min(1, event.tangentialPressure || 0)),
  ];
  const pinchReading = () => {
    const [a, b] = touches.current.values();
    return { spread: Math.hypot(a.x - b.x, a.y - b.y), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  const endStroke = () => {
    const p = latest.current;
    const kind = gesture.current?.kind;
    if (kind === "draw") p.scene.cancel();
    else if (kind === "erase") p.scene.endSweep();
    else if (kind === "move" || kind === "lasso") {
      gesture.current = null;
      drawBase();
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const p = latest.current;
    const native = event.nativeEvent;
    if (native.pointerType === "pen") p.onPenSeen?.();
    if (native.pointerType === "touch") {
      // Ignore palms resting while a pen is actively down — before mutating touch state.
      if (penPointer.current !== null) return;
      // The first finger down means no other finger is: a lift that never arrived must not leave one counted.
      if (native.isPrimary) { touches.current.clear(); pagePinch.current = null; }
      if (touches.current.size >= 2) return;
      touches.current.set(native.pointerId, { x: native.clientX, y: native.clientY });
      // Two fingers always move the view. One finger writes only in Write mode, when the page is not pen-only.
      if (touches.current.size > 1 || p.tool.penOnly || p.mode === "read") {
        endStroke();
        if (p.onPagePinch && touches.current.size === 2) {
          const { spread, center } = pinchReading();
          if (spread > 0) {
            pagePinch.current = { spread, center, factor: 1 };
            p.onPagePinch("start", 1, center.x, center.y);
          }
        }
        gesture.current = { kind: "pan", pointer: native.pointerId, started: native.timeStamp, points: [], path: [] };
        requestLive();
        capture(event.currentTarget, native.pointerId);
        return;
      }
    }
    if (native.pointerType === "mouse" && native.button !== 0) return;
    // In Read mode the mouse holds the page and moves it; only a pen writes.
    if (native.pointerType === "mouse" && p.mode === "read") {
      capture(event.currentTarget, native.pointerId);
      gesture.current = { kind: "pan", pointer: native.pointerId, started: native.timeStamp, points: [], path: [], last: { x: native.clientX, y: native.clientY } };
      return;
    }
    // The same pointer pressing again means its last gesture never heard its lift. End that one, so it cannot go on
    // erasing or drawing under a pointer that is only hovering, or swallow this press.
    if (gesture.current && gesture.current.kind !== "pan" && gesture.current.pointer === native.pointerId) finish(native, true, false);
    if (gesture.current && gesture.current.kind !== "pan") return;
    capture(event.currentTarget, native.pointerId);
    event.preventDefault();
    if (native.pointerType === "pen") penPointer.current = native.pointerId;
    const point = pointMapper()(native);
    const box = p.selection.length ? p.scene.boundsOf(p.selection) : null;
    if (box && point.x >= box.x - 8 && point.x <= box.x + box.width + 8 && point.y >= box.y - 8 && point.y <= box.y + box.height + 8) {
      gesture.current = { kind: "move", pointer: native.pointerId, started: native.timeStamp, points: [], path: [], origin: point, last: point };
      return;
    }
    if (p.selection.length) p.onSelection([]);
    const tool = isPenEraserButton(native) && p.tool.buttonErases ? "eraser" : p.tool.tool;
    if (tool === "eraser") { gesture.current = { kind: "erase", pointer: native.pointerId, started: native.timeStamp, points: [], path: [point], last: point }; p.scene.beginSweep(); eraseAlong([point]); requestLive(); return; }
    if (tool === "lasso") { gesture.current = { kind: "lasso", pointer: native.pointerId, started: native.timeStamp, points: [], path: [point] }; return; }
    const style = brushOf({ ...p.tool, tool }, native.pointerType === "pen" ? "pen" : native.pointerType === "touch" ? "touch" : "mouse");
    try { p.scene.begin(style); } catch { return; }
    gesture.current = { kind: "draw", pointer: native.pointerId, started: native.timeStamp, points: [], path: [], style };
    const first = sample(native, point, native.timeStamp);
    gesture.current.points.push(first);
    // A shape is committed once, at the end, from the whole gesture.
    if (!style.shape) p.scene.append([first]);
    requestLive();
  };
  const eraseAlong = (path: Point[]) => {
    const p = latest.current, radius = eraserRadius(p.tool);
    try { if (p.tool.eraser === "precise") p.scene.erasePrecisely(path, radius); else p.scene.eraseStrokes(path, radius); } catch { /* A full page refuses precise erasing; the stroke eraser still works. */ }
  };
  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const native = event.nativeEvent, g = gesture.current, p = latest.current;
    if (native.pointerType === "touch" && touches.current.has(native.pointerId)) {
      const before = touches.current.get(native.pointerId)!;
      const now = { x: native.clientX, y: native.clientY };
      const two = touches.current.size === 2;
      touches.current.set(native.pointerId, now);
      if (two) {
        const { spread, center } = pinchReading();
        const active = pagePinch.current;
        if (active && p.onPagePinch) {
          active.factor = spread / active.spread;
          active.center = center;
          p.onPagePinch("move", active.factor, center.x, center.y);
        }
        return;
      }
      if (g?.kind === "pan") {
        p.onPan?.(now.x - before.x, now.y - before.y);
        return;
      }
    }
    if (g?.kind === "pan" && native.pointerType === "mouse" && g.pointer === native.pointerId && g.last) {
      if (native.buttons === 0) { gesture.current = null; p.onPanEnd?.(); return; }
      p.onPan?.(native.clientX - g.last.x, native.clientY - g.last.y);
      g.last = { x: native.clientX, y: native.clientY };
      return;
    }
    if (!g && native.pointerType !== "touch" && p.tool.tool === "eraser" && p.mode === "write") { hover.current = pointMapper()(native); requestLive(); }
    if (!g || g.pointer !== native.pointerId) return;
    // A mouse moving with no button held has let go, whether or not the lift was heard (it can be lost outside the window).
    if (native.pointerType === "mouse" && native.buttons === 0 && g.kind !== "pan") { finish(native, false, false); return; }
    const coalesced = native.getCoalescedEvents?.();
    const events = coalesced?.length ? coalesced : [native];
    const toPage = pointMapper();
    if (g.kind === "draw") {
      const samples = events.map((e) => sample(e, toPage(e), g.started));
      g.points.push(...samples);
      try {
        if (!g.style?.shape) {
          p.scene.append(samples);
          // Continue very long strokes cleanly into a new stroke to keep live rendering 60fps.
          if (g.points.length >= LONG_STROKE_SPLIT && g.style) {
            const boundary = g.points[g.points.length - 1];
            p.scene.end();
            p.scene.begin(g.style);
            p.scene.append([boundary]);
            g.points = [boundary];
          }
        }
      }
      catch { p.scene.cancel(); gesture.current = null; }
    } else {
      const points = events.map(toPage), previous = g.last;
      g.last = points.at(-1);
      if (g.kind === "erase") eraseAlong(previous ? [previous, ...points] : points);
      else if (g.kind === "lasso") g.path.push(...points);
      else if (g.kind === "move") { drawBase(); return; }
    }
    requestLive();
  };
  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const native = event.nativeEvent, p = latest.current;
    if (native.pointerId === penPointer.current) penPointer.current = null;
    if (native.pointerType === "touch" && touches.current.delete(native.pointerId)) {
      if (pagePinch.current) {
        const { factor, center } = pagePinch.current;
        pagePinch.current = null;
        p.onPagePinch?.("end", factor, center.x, center.y);
        gesture.current = null;
        return;
      }
      if (gesture.current?.kind === "pan" && gesture.current.pointer === native.pointerId) { gesture.current = null; p.onPanEnd?.(); return; }
    }
    if (gesture.current?.kind === "pan" && gesture.current.pointer === native.pointerId) { gesture.current = null; p.onPanEnd?.(); return; }
    // Losing capture is how every gesture ends (some browsers send it before the lift, or instead of it), so it keeps the stroke.
    finish(native, native.type === "pointercancel");
  };
  /**
   * Ends the gesture this pointer began: commits it, or drops it when a finger's gesture was cancelled (a palm, or the browser
   * taking the touch to scroll). A mouse, trackpad or pen stroke is never dropped once drawn: one released while still moving
   * has no saved part yet (the model saves at a pause), so dropping it would erase the whole stroke.
   */
  const finish = (native: PointerEvent, cancelledEvent: boolean, lifted = true) => {
    const g = gesture.current, p = latest.current;
    if (native.pointerId === penPointer.current) penPointer.current = null;
    if (!g || g.pointer !== native.pointerId) return;
    const cancelled = cancelledEvent && native.pointerType === "touch";
    // `lifted` is false when the lift was never heard: this event is a later press or hover, not a point of the gesture.
    const at = lifted ? pointMapper()(native) : undefined;
    gesture.current = null;
    if (g.kind === "draw") {
      if (cancelled) p.scene.cancel();
      else {
        try {
          const point = at, last = g.points.at(-1);
          if (point && last && (last[0] !== point.x || last[1] !== point.y)) {
            const end = sample(native, point, g.started);
            // A lift often reports zero pressure and reset tilt, even though its position is a real sample.
            if (native.pointerType === "pen" && end[2] === 0) {
              end[2] = last[2]; end[4] = last[4]; end[5] = last[5]; end[6] = last[6]; end[7] = last[7];
            }
            g.points.push(end);
            if (!g.style?.shape) p.scene.append([end]);
          }
          if (g.style?.shape) p.scene.append(shapeSamples(g.points, g.style.shape));
          p.scene.end();
        } catch { p.scene.cancel(); }
      }
    } else if (g.kind === "erase") {
      if (!cancelled && g.last && at) eraseAlong([g.last, at]);
      p.scene.endSweep();
    } else if (!cancelled && g.kind === "lasso") p.onSelection(p.scene.select(at ? [...g.path, at] : g.path));
    else if (!cancelled && g.kind === "move" && g.origin) {
      const end = at ?? g.last ?? g.origin;
      p.scene.move(p.selection, end.x - g.origin.x, end.y - g.origin.y);
    }
    drawBase();
    requestLive();
  };

  const style = { position: "absolute", left: 0, top: 0, width: props.width, height: props.height, touchAction: "none" } as const;
  const cursor = props.mode === "read" ? "grab" : props.tool.tool === "eraser" ? "none" : "crosshair";
  return (
    <div style={{ position: "relative", width: props.width, height: props.height }} data-testid="ink-view">
      <canvas ref={base} style={style} aria-hidden />
      <canvas
        ref={live}
        style={{ ...style, cursor }}
        aria-label="Writing surface"
        role="img"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        onPointerLeave={() => { if (hover.current) { hover.current = null; requestLive(); } }}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
