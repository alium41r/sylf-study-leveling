"use client";
// The Resources reader: a PDF's pages one under another, with the student's ink over them. Modelled on Sylf Native's PagedInk:
// - only pages near the view render, and each page's ink surface covers only the part of it on screen (snapped, so small scrolls
//   keep it);
// - a pinch moves a stage that shows the old layout where the new one will be, and the layout is committed once when it ends,
//   so letting go moves nothing (lib/notes/reader `pinchTarget`);
// - Ctrl/⌘ + wheel (and a trackpad pinch) zoom about the pointer; a finger, or the mouse in Read mode, moves the page and glides.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { pdfPageMaps } from "@/lib/notes/pdf";
import { clampPageScroll, clampZoom, InkScene, MAX_ZOOM, MIN_ZOOM, pageAt, pageOffset, pinchTarget, stackPages, watchScene, type Point, type Transform } from "@/lib/notes/reader";
import { AnnotationSync, type SyncStatus } from "./annotation-sync";
import InkCanvas, { type ReaderMode } from "./InkCanvas";
import { useReaderTool } from "./ink-tool-store";
import { openPdfSource, type PdfInput, type PdfPageSize, type PdfSource } from "./pdf-engine";
import PdfPage from "./PdfPage";
import { markReaderOpen } from "@/app/components/reader-presence";
import ReaderToolbar, { ReaderDock } from "./ReaderToolbar";
import s from "./Reader.module.css";

const GAP = 16, SNAP = 96, MARGIN = 160, SCROLL_STEP = 40, ZOOM_STEP = 1.25;

/** What the reader tells something shown beside its pages (`aside`): the page in view and a way to go to another. */
export interface ReaderNav {
  /** The page under the upper third of the view, from 0 (the toolbar's page number, less one). */
  page: number;
  pages: number;
  /** Scrolls a page, from 0, to the top of the view, as the toolbar's page field does. */
  goTo(index: number): void;
}

export interface ReaderProps {
  pdf: PdfInput;
  /** Where the ink is kept: `pdf:<sha256>` or `worksheet:<id>` (lib/resources/annotation-keys). */
  annotationKey: string;
  /** The signed-in student, so this browser's copy of one student's ink is never shown to another. */
  owner: string;
  title: string;
  onClose?: () => void;
  /** Shown over the pages, under the toolbar, once the document is open: a worksheet's index. */
  aside?: (nav: ReaderNav) => ReactNode;
}

export default function Reader({ pdf, annotationKey, owner, title, onClose, aside }: ReaderProps) {
  // While a reader is open its own bar carries fullscreen, so the app's floating bar stands aside (TopRightBar).
  useEffect(() => markReaderOpen(), []);
  // The open document, set only once pdf.js has read its pages; a stale one (another key) is never shown.
  const [opened, setOpened] = useState<{ key: string; source: PdfSource; sizes?: PdfPageSize[]; error?: string } | null>(null);
  useEffect(() => {
    const source = openPdfSource(pdf);
    let live = true;
    source.pages().then((sizes) => { if (live) setOpened({ key: pdf.key, source, sizes }); }, (e: Error) => { if (live) setOpened({ key: pdf.key, source, error: e.message }); });
    return () => { live = false; source.release(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a document is its key
  }, [pdf.key]);
  const current_ = opened?.key === pdf.key ? opened : null;
  const source = current_?.sizes ? current_.source : null;
  const sizes = current_?.sizes ?? null;
  const error = current_?.error ?? null;

  // Made in an effect, not in render: React's development double-mount closes what it first made, and a closed one never saves.
  const [sync, setSync] = useState<AnnotationSync | null>(null);
  useEffect(() => {
    const next = new AnnotationSync(annotationKey, owner);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mounting an external resource: it must exist only between mount and cleanup
    setSync(next);
    return () => { next.close(); setSync((now) => (now === next ? null : now)); };
  }, [annotationKey, owner]);
  const subscribeSync = useCallback((listener: () => void) => (sync ? sync.subscribe(listener) : () => undefined), [sync]);
  const status = useSyncExternalStore(subscribeSync, () => sync?.status() ?? "loading", (): SyncStatus => "loading");
  // Each page's ink scene lives with the sync it was made from: another document or account never reuses one.
  const scenes = useRef<{ sync: AnnotationSync; map: Map<number, InkScene> } | null>(null);
  useEffect(() => () => { scenes.current?.map.forEach((scene) => scene.close()); scenes.current = null; }, []);
  const sceneAt = useCallback((index: number): InkScene | null => {
    if (!sync) return null;
    let held = scenes.current;
    if (!held || held.sync !== sync) {
      held?.map.forEach((scene) => scene.close());
      held = scenes.current = { sync, map: new Map() };
    }
    let scene = held.map.get(index);
    if (!scene) {
      const doc = sync.page(index);
      scene = new InkScene(doc, { records: pdfPageMaps(doc).ink });
      held.map.set(index, scene);
    }
    return scene;
  }, [sync]);

  const [tool, setTool, penSeen] = useReaderTool();
  const [mode, setMode] = useState<ReaderMode>("write");
  const [selection, setSelection] = useState<{ page: number; ids: string[] } | null>(null);

  // ── Layout ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const area = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const measure = () => setView({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [zoom, setZoom] = useState(1);
  const widest = sizes?.length ? Math.max(...sizes.map((p) => p.width)) : 1;
  const fit = view.width ? Math.max(1, view.width - GAP * 2) / widest : 0.5;
  const layoutAt = useCallback((z: number) => stackPages(sizes ?? [], fit * z, view.width, GAP * z), [sizes, fit, view.width]);
  const stack = useMemo(() => layoutAt(zoom), [layoutAt, zoom]);
  const scale = fit * zoom;

  const offset = useRef<Point>({ x: 0, y: 0 });
  const [scroll, setScroll] = useState<Point>({ x: 0, y: 0 });
  const pendingScroll = useRef<Point | null>(null);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    offset.current = { x: el.scrollLeft, y: el.scrollTop };
    setScroll((was) => (Math.abs(was.y - el.scrollTop) >= SCROLL_STEP || Math.abs(was.x - el.scrollLeft) >= SCROLL_STEP || el.scrollTop === 0 ? { ...offset.current } : was));
  };
  /** Lays out at a new zoom with the content scrolled to `at`, both in one frame. */
  const commit = useCallback((z: number, at: Point) => {
    pendingScroll.current = at;
    setZoom(z);
    setScroll(at);
    offset.current = at;
  }, []);
  useLayoutEffect(() => {
    const el = scroller.current, at = pendingScroll.current;
    if (el && at) { el.scrollLeft = at.x; el.scrollTop = at.y; pendingScroll.current = null; }
    if (stage.current) stage.current.style.transform = "";
  }, [stack]);

  const zoomAbout = useCallback((next: number, point: Point) => {
    const z = clampZoom(next);
    if (z === zoom || !view.width) return;
    const { scroll: at } = pinchTarget(stack, layoutAt(z), view, offset.current, point, point);
    commit(z, at);
  }, [zoom, view, stack, layoutAt, commit]);

  // Ctrl/⌘ + wheel, and a trackpad pinch (which browsers send as Ctrl + wheel), zoom about the pointer, once per frame.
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
      const rect = el.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const step = Math.exp(-Math.max(-50, Math.min(50, event.deltaY)) * 0.01);
      if (wheel.current) { wheel.current.factor *= step; wheel.current.point = point; return; }
      wheel.current = { factor: step, point, frame: requestAnimationFrame(() => {
        const w = wheel.current;
        wheel.current = null;
        if (w) zoomRef.current(zoomNow.current * w.factor, w.point);
      }) };
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { el.removeEventListener("wheel", onWheel); if (wheel.current) cancelAnimationFrame(wheel.current.frame); wheel.current = null; };
  }, []);

  // Two fingers: the stage shows the old layout where the new one will be; letting go lays out once.
  const pinch = useRef<{ zoom: number; start: Point; offset: Point; target?: { z: number; scroll: Point } } | null>(null);
  const toView = (x: number, y: number): Point => { const rect = area.current!.getBoundingClientRect(); return { x: x - rect.left, y: y - rect.top }; };
  const onPagePinch = useCallback((phase: "start" | "move" | "end", factor: number, x: number, y: number) => {
    stopGlide();
    if (phase === "start") { pinch.current = { zoom, start: toView(x, y), offset: { ...offset.current } }; return; }
    const p = pinch.current;
    if (!p) return;
    const z = clampZoom(p.zoom * factor);
    const { scroll: at, transform } = pinchTarget(layoutAt(p.zoom), layoutAt(z), view, p.offset, p.start, toView(x, y));
    if (phase === "move") {
      p.target = { z, scroll: at };
      paintStage(transform);
      return;
    }
    pinch.current = null;
    if (z === zoom) { if (scroller.current) { scroller.current.scrollLeft = at.x; scroller.current.scrollTop = at.y; } paintStage(null); return; }
    commit(z, at);
  }, [zoom, layoutAt, view, commit]);
  const paintStage = (t: Transform | null) => { if (stage.current) stage.current.style.transform = t ? `translate(${t.x}px, ${t.y}px) scale(${t.scale})` : ""; };

  // A finger, or the mouse in Read mode, moves the page; when it lets go the page glides to a stop.
  const glide = useRef<{ vx: number; vy: number; frame: number; last: number; samples: { t: number; dx: number; dy: number }[] }>({ vx: 0, vy: 0, frame: 0, last: 0, samples: [] });
  function stopGlide() { if (glide.current.frame) cancelAnimationFrame(glide.current.frame); glide.current.frame = 0; }
  const onPan = useCallback((dx: number, dy: number) => {
    stopGlide();
    scroller.current?.scrollBy({ left: -dx, top: -dy, behavior: "instant" as ScrollBehavior });
    const now = performance.now(), g = glide.current;
    g.samples = [...g.samples.filter((sample) => now - sample.t < 90), { t: now, dx, dy }];
  }, []);
  const onPanEnd = useCallback(() => {
    const g = glide.current, now = performance.now();
    const recent = g.samples.filter((sample) => now - sample.t < 90);
    g.samples = [];
    if (recent.length < 2) return;
    const span = Math.max(16, now - recent[0].t);
    g.vx = -recent.reduce((sum, sample) => sum + sample.dx, 0) / span * 16;
    g.vy = -recent.reduce((sum, sample) => sum + sample.dy, 0) / span * 16;
    const step = () => {
      g.vx *= 0.94; g.vy *= 0.94;
      if (Math.hypot(g.vx, g.vy) < 0.3 || !scroller.current) { g.frame = 0; return; }
      scroller.current.scrollBy({ left: g.vx, top: g.vy, behavior: "instant" as ScrollBehavior });
      g.frame = requestAnimationFrame(step);
    };
    g.frame = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => stopGlide(), []);

  // ── Pages, the page in hand and its undo history ─────────────────────────────────────────────────────────────────────────
  const current = stack.rows.length ? pageAt(stack.rows, scroll.y, view.height) : 0;
  const [active, setActive] = useState(0);
  const activeScene = sizes?.length ? sceneAt(Math.min(active, sizes.length - 1)) : null;
  const [, setFace] = useState(0);
  useEffect(() => (activeScene ? watchScene(activeScene, () => setFace((n) => n + 1)) : undefined), [activeScene]);
  const goTo = (index: number) => {
    const row = stack.rows[Math.max(0, Math.min(stack.rows.length - 1, index))];
    if (row && scroller.current) scroller.current.scrollTo({ top: pageOffset(row, GAP * zoom, stack.height, view.height), behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const zoomBy = (factor: number) => zoomAbout(zoom * factor, { x: view.width / 2, y: view.height / 3 });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z") { event.preventDefault(); if (event.shiftKey) activeScene?.redo(); else activeScene?.undo(); }
      else if (mod && event.key.toLowerCase() === "y") { event.preventDefault(); activeScene?.redo(); }
      else if ((event.key === "Delete" || event.key === "Backspace") && selection) { event.preventDefault(); sceneAt(selection.page)?.remove(selection.ids); setSelection(null); }
      else if (event.key === "Escape" && selection) setSelection(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeScene, selection, sceneAt]);

  const reachX = MARGIN, reachY = MARGIN;
  const clamped = clampPageScroll(scroll, stack, view);
  return (
    <section className={s.reader} aria-label={title}>
      <ReaderToolbar
        title={title}
        onClose={onClose}
        tool={tool}
        onTool={setTool}
        mode={mode}
        onMode={setMode}
        canUndo={!!activeScene?.canUndo()}
        canRedo={!!activeScene?.canRedo()}
        onUndo={() => activeScene?.undo()}
        onRedo={() => activeScene?.redo()}
        status={status}
        selection={selection ? {
          count: selection.ids.length,
          remove: () => { sceneAt(selection.page)?.remove(selection.ids); setSelection(null); },
          bigger: () => sceneAt(selection.page)?.scale(selection.ids, 1.15),
          smaller: () => sceneAt(selection.page)?.scale(selection.ids, 1 / 1.15),
          recolor: (color: string) => sceneAt(selection.page)?.recolor(selection.ids, color),
        } : null}
      />
      <div ref={area} className={s.area}>
        {error ? <p className={s.message} role="alert">{error}</p> : !sizes || !source ? <p className={s.message}>Opening…</p> : null}
        <div ref={stage} className={s.stage}>
          <div ref={scroller} className={s.scroller} onScroll={onScroll} onWheel={stopGlide} tabIndex={0} aria-label="Pages">
            {sizes && source && sync && view.width ? (
              <div style={{ position: "relative", width: stack.width, height: stack.height }}>
                {stack.rows.map((row, index) => {
                  const near = row.top + row.height > clamped.y - view.height && row.top < clamped.y + view.height * 2;
                  if (!near) return <div key={index} className={s.placeholder} style={{ top: row.top, left: row.left, width: row.width, height: row.height }} />;
                  const scene = sceneAt(index);
                  if (!scene) return null;
                  const x0 = Math.max(0, Math.floor((clamped.x - row.left - reachX) / SNAP) * SNAP), y0 = Math.max(0, Math.floor((clamped.y - row.top - reachY) / SNAP) * SNAP);
                  const x1 = Math.min(row.width, Math.ceil((clamped.x + view.width - row.left + reachX) / SNAP) * SNAP), y1 = Math.min(row.height, Math.ceil((clamped.y + view.height - row.top + reachY) / SNAP) * SNAP);
                  return (
                    <div key={index} className={s.page} style={{ top: row.top, left: row.left, width: row.width, height: row.height }} onPointerDownCapture={() => { if (active !== index) setActive(index); }} data-testid="reader-page">
                      <PdfPage source={source} index={index} width={row.width} height={row.height} />
                      {x1 > x0 && y1 > y0 ? (
                        <div style={{ position: "absolute", left: x0, top: y0 }}>
                          <InkCanvas
                            scene={scene}
                            camera={{ x: x0 / scale, y: y0 / scale, zoom: scale }}
                            width={x1 - x0}
                            height={y1 - y0}
                            tool={tool}
                            mode={mode}
                            selection={selection?.page === index ? selection.ids : []}
                            onSelection={(ids) => setSelection(ids.length ? { page: index, ids } : null)}
                            onPan={onPan}
                            onPanEnd={onPanEnd}
                            onPagePinch={onPagePinch}
                            onPenSeen={penSeen}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
        {sizes?.length && source ? (
          <ReaderDock
            page={current}
            pages={sizes.length}
            onPage={goTo}
            zoom={zoom}
            onZoomIn={zoom < MAX_ZOOM ? () => zoomBy(ZOOM_STEP) : undefined}
            onZoomOut={zoom > MIN_ZOOM ? () => zoomBy(1 / ZOOM_STEP) : undefined}
            onFit={zoom !== 1 ? () => zoomAbout(1, { x: view.width / 2, y: view.height / 3 }) : undefined}
          />
        ) : null}
        {aside && sizes?.length && source ? aside({ page: current, pages: sizes.length, goTo }) : null}
      </div>
    </section>
  );
}
