"use client";
// Pages one under another that scroll, zoom and glide: the one view the Resources reader and Notes (notebooks and PDFs) both run.
// Ported from Sylf Native's PagedInk and page-pinch (native/apps/sylf/src/spaces/workspace/notes/pages/), on lib/notes/reader:
// - the layout is `stackPages` at fit-width × zoom, with gaps that scale with the zoom, so a pinch previews every page exactly;
// - a pinch only moves a stage on screen (the old layout shown where the new one will be) and the layout is committed once, when
//   the fingers lift, together with its scroll, so letting go moves nothing (`pinchTarget`). The stage is the content inside the
//   scroller, not the scroller, so pinching out shows the pages around the old view rather than a shrinking window; while fingers
//   are down, writing surfaces reach a whole view past the screen at 1× density (they are only being shown smaller);
// - Ctrl/⌘ + wheel and a trackpad pinch (which browsers send as Ctrl + wheel) zoom about the pointer, at most once per frame;
// - a finger moves the page and, when it lets go, the page glides to a stop;
// - scroll is read into React state only in steps (SCROLL_STEP), well inside the margin the surfaces draw past the view, so a
//   scroll frame re-renders nothing while ink is always drawn where it shows.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { clampPageScroll, clampZoom, fitScale, nearView, pageAt, pageOffset, pageSlice, pinchTarget, SLICE_MARGIN, stackPages, type Box, type Point, type Stack, type Transform } from "@/lib/notes/reader";

export const SCROLL_STEP = 40;
export const ZOOM_STEP = 1.25;
const GLIDE_WINDOW = 90, GLIDE_DECAY = 0.94, GLIDE_STOP = 0.3;

export interface PagedViewOptions {
  /** Every page's size in page units, in order; null while the document opens. */
  sizes: readonly { width: number; height: number }[] | null;
  /** Pixels around and between pages at fit width. */
  gap?: number;
  /** A page is never fitted wider than this many pixels (a notebook on a wide screen). */
  maxFitWidth?: number;
  /** Every zoom as it changes, before anything is laid out: each step of a pinch, a wheel or a zoom control. */
  onZoomPreview?(zoom: number): void;
}

// The OS setting or the student's own Aloft motion setting (the theme marks the root when motion is reduced).
const reducedMotion = () => typeof window !== "undefined" && (document.documentElement.dataset.aloftMotionReduced === "true" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** The zoom a pinch is previewing, for a label that follows the fingers without re-rendering the pages. Null between pinches. */
export interface ZoomPreview { get(): number | null; subscribe(listener: () => void): () => void }
function zoomPreviewStore() {
  let value: number | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: number | null) { if (next !== value) { value = next; listeners.forEach((listener) => listener()); } },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
const noPreview = () => () => {};
const nothing = () => null;
/** The zoom to show: the pinch's preview while fingers are down, otherwise `zoom`. */
export function useShownZoom(zoom: number, preview?: ZoomPreview) {
  return useSyncExternalStore(preview?.subscribe ?? noPreview, preview?.get ?? nothing, nothing) ?? zoom;
}

export function usePagedView({ sizes, gap = 16, maxFitWidth, onZoomPreview }: PagedViewOptions) {
  const area = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => setView((was) => (was.width === el.clientWidth && was.height === el.clientHeight ? was : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const [zoom, setZoom] = useState(1);
  const fit = fitScale(sizes ?? [], view.width, gap, maxFitWidth);
  const layoutAt = useCallback((z: number) => stackPages(sizes ?? [], fit * z, view.width, gap * z), [sizes, fit, view.width, gap]);
  const stack = useMemo(() => layoutAt(zoom), [layoutAt, zoom]);
  const scale = fit * zoom;

  const offset = useRef<Point>({ x: 0, y: 0 });
  const [scroll, setScroll] = useState<Point>({ x: 0, y: 0 });
  const pendingScroll = useRef<Point | null>(null);
  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    offset.current = { x: el.scrollLeft, y: el.scrollTop };
    const atEdge = el.scrollTop <= 0 || el.scrollTop >= el.scrollHeight - el.clientHeight - 1;
    setScroll((was) => (Math.abs(was.y - el.scrollTop) >= SCROLL_STEP || Math.abs(was.x - el.scrollLeft) >= SCROLL_STEP || (atEdge && was.y !== el.scrollTop) ? { ...offset.current } : was));
  }, []);
  /** Lays out at a new zoom with the content scrolled to `at`, both in one frame. */
  const commit = useCallback((z: number, at: Point) => {
    pendingScroll.current = at;
    offset.current = at;
    setZoom(z);
    setScroll(at);
  }, []);
  // A finger moves the page; when it lets go the page glides to a stop.
  const glide = useRef<{ vx: number; vy: number; frame: number; samples: { t: number; dx: number; dy: number }[] }>({ vx: 0, vy: 0, frame: 0, samples: [] });
  const stopGlide = useCallback(() => { if (glide.current.frame) cancelAnimationFrame(glide.current.frame); glide.current.frame = 0; }, []);

  const scrollTo = useCallback((at: Point) => {
    stopGlide();
    const el = scroller.current;
    offset.current = at;
    if (el) { el.scrollLeft = at.x; el.scrollTop = at.y; }
    setScroll(at);
  }, [stopGlide]);

  // A new layout takes its scroll in the same frame, and the stage's on-screen scale goes with it. When only the view changed size
  // (a window resized, a panel opened) the page point at the top of the view stays there.
  const laidOut = useRef<Stack | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current, at = pendingScroll.current, before = laidOut.current;
    laidOut.current = stack;
    if (stage.current) stage.current.style.transform = "";
    if (!el) return;
    if (at) {
      pendingScroll.current = null;
      el.scrollLeft = at.x; el.scrollTop = at.y;
      return;
    }
    if (before && before.rows.length === stack.rows.length && before.rows.length && before.width !== stack.width) {
      const { scroll: kept } = pinchTarget(before, stack, view, offset.current, { x: 0, y: 0 }, { x: 0, y: 0 });
      offset.current = kept;
      el.scrollLeft = kept.x; el.scrollTop = kept.y;
      setScroll(kept);
    }
  }, [stack, view]);

  // `t` places the view's old picture on screen. The stage is the scrolled content, whose origin sits at minus the scroll, so the
  // same picture needs the scroll folded in: screen = t + t.scale × (content − scroll) = −scroll + T + t.scale × content.
  // `at` is the scroll the transform was worked out from (the pinch's), so the two can never disagree mid-glide.
  const paintStage = (t: Transform | null, at: Point = offset.current) => {
    const el = stage.current;
    if (!el) return;
    if (!t) { el.style.transform = ""; return; }
    el.style.transform = `translate(${t.x + at.x - t.scale * at.x}px, ${t.y + at.y - t.scale * at.y}px) scale(${t.scale})`;
  };
  const [pinching, setPinching] = useState(false);
  const [preview] = useState(zoomPreviewStore);
  const zoomAbout = useCallback((next: number, point: Point) => {
    const z = clampZoom(next);
    onZoomPreview?.(z);
    if (z === zoom || !view.width) return;
    const { scroll: at } = pinchTarget(stack, layoutAt(z), view, offset.current, point, point);
    commit(z, at);
  }, [zoom, view, stack, layoutAt, commit, onZoomPreview]);
  const zoomBy = useCallback((factor: number) => zoomAbout(zoom * factor, { x: view.width / 2, y: view.height / 3 }), [zoomAbout, zoom, view]);
  const fitWidth = useCallback(() => zoomAbout(1, { x: view.width / 2, y: view.height / 3 }), [zoomAbout, view]);

  // Ctrl/⌘ + wheel, and a trackpad pinch, zoom about the pointer, once per frame however many wheel events arrive in it.
  const wheel = useRef<{ factor: number; point: Point; frame: number } | null>(null);
  const zoomRef = useRef(zoomAbout);
  const zoomNow = useRef(zoom);
  useLayoutEffect(() => { zoomRef.current = zoomAbout; zoomNow.current = zoom; });
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      stopGlide();
      const rect = el.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el.clientHeight : 1;
      const step = Math.exp(-Math.max(-50, Math.min(50, event.deltaY * units)) * 0.01);
      if (wheel.current) { wheel.current.factor *= step; wheel.current.point = point; return; }
      wheel.current = { factor: step, point, frame: requestAnimationFrame(() => {
        const w = wheel.current;
        wheel.current = null;
        if (w) zoomRef.current(zoomNow.current * w.factor, w.point);
      }) };
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { el.removeEventListener("wheel", onWheel); if (wheel.current) cancelAnimationFrame(wheel.current.frame); wheel.current = null; };
  }, [stopGlide]);

  const onPan = useCallback((dx: number, dy: number) => {
    stopGlide();
    scroller.current?.scrollBy({ left: -dx, top: -dy, behavior: "instant" as ScrollBehavior });
    const now = performance.now(), g = glide.current;
    g.samples = [...g.samples.filter((sample) => now - sample.t < GLIDE_WINDOW), { t: now, dx, dy }];
  }, [stopGlide]);
  const onPanEnd = useCallback(() => {
    const g = glide.current, now = performance.now();
    const recent = g.samples.filter((sample) => now - sample.t < GLIDE_WINDOW);
    g.samples = [];
    if (recent.length < 2 || reducedMotion()) return;
    const span = Math.max(16, now - recent[0].t);
    g.vx = -recent.reduce((sum, sample) => sum + sample.dx, 0) / span * 16;
    g.vy = -recent.reduce((sum, sample) => sum + sample.dy, 0) / span * 16;
    const step = () => {
      g.vx *= GLIDE_DECAY; g.vy *= GLIDE_DECAY;
      if (Math.hypot(g.vx, g.vy) < GLIDE_STOP || !scroller.current) { g.frame = 0; return; }
      scroller.current.scrollBy({ left: g.vx, top: g.vy, behavior: "instant" as ScrollBehavior });
      g.frame = requestAnimationFrame(step);
    };
    g.frame = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => stopGlide(), [stopGlide]);

  // Two fingers: the stage shows the old layout where the new one will be; letting go lays out once.
  const pinch = useRef<{ zoom: number; start: Point; offset: Point; before: Stack } | null>(null);
  const toView = (x: number, y: number): Point => { const rect = area.current?.getBoundingClientRect(); return rect ? { x: x - rect.left, y: y - rect.top } : { x, y }; };
  const onPagePinch = useCallback((phase: "start" | "move" | "end", factor: number, x: number, y: number) => {
    stopGlide();
    if (phase === "start") {
      pinch.current = { zoom, start: toView(x, y), offset: { ...offset.current }, before: layoutAt(zoom) };
      setPinching(true);
      preview.set(zoom);
      onZoomPreview?.(zoom);
      return;
    }
    const p = pinch.current;
    if (!p) return;
    const z = clampZoom(p.zoom * factor);
    preview.set(z);
    onZoomPreview?.(z);
    const { scroll: at, transform } = pinchTarget(p.before, layoutAt(z), view, p.offset, p.start, toView(x, y));
    if (phase === "move") { paintStage(transform, p.offset); return; }
    pinch.current = null;
    setPinching(false);
    preview.set(null);
    if (z === zoom) { paintStage(null); scrollTo(at); return; }
    commit(z, at);
  }, [zoom, layoutAt, view, commit, scrollTo, stopGlide, onZoomPreview, preview]);

  const clamped = clampPageScroll(scroll, stack, view);
  const current = stack.rows.length ? pageAt(stack.rows, clamped.y, view.height) : 0;
  const goTo = useCallback((index: number, smooth = true) => {
    stopGlide();
    const row = stack.rows[Math.max(0, Math.min(stack.rows.length - 1, index))];
    if (!row || !scroller.current) return;
    const top = pageOffset(row, gap * zoom, stack.height, view.height);
    if (smooth && !reducedMotion() && typeof scroller.current.scrollTo === "function") scroller.current.scrollTo({ top, behavior: "smooth" });
    else scrollTo({ x: offset.current.x, y: top });
  }, [stack, gap, zoom, view.height, scrollTo, stopGlide]);
  const near = useCallback((row: Box) => nearView(row, clamped.y, view.height, pinching ? 1 : 0), [clamped.y, view.height, pinching]);
  const reach = pinching ? { x: Math.max(SLICE_MARGIN, view.width), y: Math.max(SLICE_MARGIN, view.height) } : undefined;
  const slice = useCallback((row: Box) => pageSlice(row, clamped, view, reach), [clamped, view, reach?.x, reach?.y]); // eslint-disable-line react-hooks/exhaustive-deps -- reach is two numbers
  /** Pixel density for writing surfaces: 1 while a pinch shows them through the stage, so reaching further costs no more. */
  const density = pinching ? 1 : undefined;

  return { area, scroller, stage, view, zoom, scale, fit, stack, scroll: clamped, offset, current, layoutAt, commit, scrollTo, zoomAbout, zoomBy, fitWidth, onScroll, onPan, onPanEnd, stopGlide, onPagePinch, goTo, near, slice, density, zoomPreview: preview as ZoomPreview };
}
export type PagedView = ReturnType<typeof usePagedView>;

/** One empty selection for every page that has none, so a page's surface does not redraw because a new empty list arrived. */
export const NO_SELECTION: string[] = [];
