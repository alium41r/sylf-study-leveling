"use client";
// The Resources reader: a PDF's pages one under another, with the student's ink over them. Modelled on Sylf Native's PagedInk:
// - only pages near the view render, and each page's ink surface covers only the part of it on screen (snapped, so small scrolls
//   keep it);
// - a pinch moves a stage that shows the old layout where the new one will be, and the layout is committed once when it ends,
//   so letting go moves nothing (lib/notes/reader `pinchTarget`);
// - Ctrl/⌘ + wheel (and a trackpad pinch) zoom about the pointer; a finger, or the mouse in Read mode, moves the page and glides.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { pdfPageMaps } from "@/lib/notes/pdf";
import { InkScene, MAX_ZOOM, MIN_ZOOM, watchScene } from "@/lib/notes/reader";
import { AnnotationSync, type SyncStatus } from "./annotation-sync";
import InkCanvas, { type ReaderMode } from "./InkCanvas";
import { useReaderTool } from "./ink-tool-store";
import { openPdfSource, type PdfInput, type PdfPageSize, type PdfSource } from "./pdf-engine";
import { NO_SELECTION, usePagedView, ZOOM_STEP } from "./paged-view";
import PdfPage from "./PdfPage";
import { markReaderOpen } from "@/app/components/reader-presence";
import ReaderToolbar, { ReaderDock } from "./ReaderToolbar";
import s from "./Reader.module.css";

const GAP = 16;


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
  /** A reader inside a small window (the Focus page's Resources tool): a slimmer bar without fullscreen, and the app's own bar stays. */
  compact?: boolean;
  /** One more control at the bar's end, such as the switch between a question paper and its mark scheme. */
  extra?: ReactNode;
}

export default function Reader({ pdf, annotationKey, owner, title, onClose, aside, compact = false, extra }: ReaderProps) {
  // While a full-page reader is open its own bar carries fullscreen, so the app's floating bar stands aside (TopRightBar).
  useEffect(() => (compact ? undefined : markReaderOpen()), [compact]);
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

  // ── Layout: the shared paged view (paged-view.ts) ─────────────────────────────────────────────────────────────────────────
  const paged = usePagedView({ sizes, gap: GAP });
  const { area, scroller, stage, view, zoom, scale, stack, current, onScroll, onPan, onPanEnd, stopGlide, onPagePinch, goTo, zoomBy, fitWidth, slice, near, density, zoomPreview } = paged;

  // ── Pages, the page in hand and its undo history ─────────────────────────────────────────────────────────────────────────
  const [active, setActive] = useState(0);
  // Scenes are a lazily filled cache of external objects (one per page of this sync), read while rendering by design.
  // eslint-disable-next-line react-hooks/refs -- the cache is keyed by its sync, so a render never sees another document's scene
  const activeScene = sizes?.length ? sceneAt(Math.min(active, sizes.length - 1)) : null;
  const [, setFace] = useState(0);
  useEffect(() => (activeScene ? watchScene(activeScene, () => setFace((n) => n + 1)) : undefined), [activeScene]);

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

  return (
    <section className={s.reader} aria-label={title} data-compact={compact || undefined}>
      <ReaderToolbar
        title={title}
        onClose={onClose}
        compact={compact}
        extra={extra}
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
        <div ref={scroller} className={s.scroller} onScroll={onScroll} onWheel={stopGlide} tabIndex={0} aria-label="Pages">
          {sizes && source && sync && view.width ? (
            // The sized box holds the scroll extent; the stage inside it is what a pinch scales.
            <div style={{ position: "relative", width: stack.width, height: stack.height }}>
              <div ref={stage} className={s.stage}>
                {/* eslint-disable-next-line react-hooks/refs -- pages read their scene from the per-sync cache above */}
                {stack.rows.map((row, index) => {
                  if (!near(row)) return <div key={index} className={s.placeholder} style={{ top: row.top, left: row.left, width: row.width, height: row.height }} />;
                  const scene = sceneAt(index);
                  if (!scene) return null;
                  const cut = slice(row);
                  return (
                    <div key={index} className={s.page} style={{ top: row.top, left: row.left, width: row.width, height: row.height }} onPointerDownCapture={() => { if (active !== index) setActive(index); }} data-testid="reader-page">
                      <PdfPage source={source} index={index} width={row.width} height={row.height} />
                      {cut.width && cut.height ? (
                        <div style={{ position: "absolute", left: cut.x, top: cut.y }}>
                          <InkCanvas
                            scene={scene}
                            camera={{ x: cut.x / scale, y: cut.y / scale, zoom: scale }}
                            width={cut.width}
                            height={cut.height}
                            tool={tool}
                            mode={mode}
                            selection={selection?.page === index ? selection.ids : NO_SELECTION}
                            onSelection={(ids) => setSelection(ids.length ? { page: index, ids } : null)}
                            onPan={onPan}
                            onPanEnd={onPanEnd}
                            onPagePinch={onPagePinch}
                            onPenSeen={penSeen}
                            density={density}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
        {sizes?.length && source ? (
          <ReaderDock
            page={current}
            pages={sizes.length}
            onPage={goTo}
            zoom={zoom}
            zoomPreview={zoomPreview}
            onZoomIn={zoom < MAX_ZOOM ? () => zoomBy(ZOOM_STEP) : undefined}
            onZoomOut={zoom > MIN_ZOOM ? () => zoomBy(1 / ZOOM_STEP) : undefined}
            onFit={zoom !== 1 ? fitWidth : undefined}
          />
        ) : null}
        {aside && sizes?.length && source ? aside({ page: current, pages: sizes.length, goTo }) : null}
      </div>
    </section>
  );
}
