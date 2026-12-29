"use client";
// The one Notes workspace, for notebooks and PDFs alike, built the way Sylf Native's PagedInk and NoteEditor are:
// - pages one under another in the shared paged view (app/components/pdf-reader/paged-view): fit width at 100%, Ctrl/⌘ + wheel and
//   trackpad pinch about the pointer, a two-finger pinch previewed on a stage and laid out once when it ends, a finger that glides;
// - only pages near the view are drawn, and only their streams are open (page-sources); each page's paper and ink cover only the part
//   on screen, so a long document or a deep zoom costs what one screen costs;
// - every page's ink is one InkScene over its sylf-ink/1 records, written through the shared InkCanvas: coalesced pointer samples,
//   palm rejection once a pen is seen, the pen's eraser end & side button, one eraser sweep as one undo step, undo and redo per page;
// - a notebook switches between Type and Draw; a PDF between selecting text, placing text or a comment, and ink.
// Nothing here is a second format: notebooks keep their ink and text layers, PDFs their sylf-pdf/1 pages, as before.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import * as Y from "yjs";
import { Download, FileDown, History, ImagePlus, Info, Palette, Save, Trash2, Type } from "lucide-react";
import { usePagedView, NO_SELECTION, ZOOM_STEP } from "@/app/components/pdf-reader/paged-view";
import { ReaderDock } from "@/app/components/pdf-reader/ReaderToolbar";
import { markReaderOpen } from "@/app/components/reader-presence";
import { NOTE_START, READER_START, notePageTools, notePdfTools, useInkTool } from "@/app/components/pdf-reader/ink-tool-store";
import { openPdfSource, type PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import { clampZoom, HIGHLIGHTS, MAX_ZOOM, MIN_ZOOM, watchScene, type Point } from "@/lib/notes/reader";
import { INK_ADAPTER, type InkPaper } from "@/lib/notes/ink";
import { displayedPageSize, pdfRotation, type PdfMark } from "@/lib/notes/pdf";
import { displayInkColor, displayPaper, readNoteStyle, type NoteStyle } from "@/lib/notes/note-style";
import { initialRichTextUpdate } from "@/lib/notes/blocknote-adapter";
import { exportNotesRecovery } from "@/lib/notes/portable";
import { downloadNotesBytes } from "@/lib/notes/download";
import { isDarkColor } from "@/lib/color-utils";
import { notesResumeSchema } from "@/lib/resources";
import type { NotesLibrary, NoteSummary } from "@/lib/notes/library";
import type { SaveState } from "@/lib/notes/engine";
import type { TextBox } from "@/lib/notes/text-boxes";
import type { DocumentDescriptor } from "@/lib/notes/contracts";
import { PageSources, type OpenPage } from "./page-sources";
import NotebookPage from "./NotebookPage";
import PdfPageView, { type PdfSelection, type PdfTool } from "./PdfPageView";
import NotesToolbar, { type MenuItem, type SelectionActions, type StorageTone } from "./NotesToolbar";
import PagesSheet from "./PagesSheet";
import SearchSheet from "./SearchSheet";
import TypingBoxes from "./TypingBoxes";
import PaperPanel from "../PaperPanel";
import { useSuperSimple } from "@/app/components/super-simple";
import DocumentArrange from "../DocumentArrange";
import r from "@/app/components/pdf-reader/Reader.module.css";
import s from "./Workspace.module.css";

type Page = DocumentDescriptor["pages"][number];
const GAP = 16, MAX_FIT_WIDTH = 880;
/** A continuous page keeps this much blank paper below the lowest content, and grows by about this much when nearing its end. */
const GROW_MARGIN = 400, GROW_BY = 900;
const adaptInk = (color: string) => displayInkColor(color, true);
const noop = () => () => undefined;

export interface DocumentWorkspaceProps {
  library: NotesLibrary;
  note: NoteSummary;
  pageId?: string;
  onBack(): void;
  onError(message: string): void;
  onState(state: SaveState): void;
  registerLeave(callback?: () => Promise<void>): () => void;
  diagnostics?: boolean;
  onDetails?: () => void;
  onHistory?: () => void;
  /** Optional hook into the library's calm storage / Google Drive account modal. */
  onOpenStorage?: () => void;
  storageLabel?: string;
  storageTone?: StorageTone;
  /** The page in view, a moment after it settles: the library keeps it as the note's address. */
  onVisiblePage?: (pageId: string) => void;
}

function useDarkMode() {
  return useSyncExternalStore(
    (listener) => {
      if (typeof MutationObserver === "undefined") return () => undefined;
      const observer = new MutationObserver(listener);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode", "data-surface-polarity"] });
      return () => observer.disconnect();
    },
    () => {
      const { surfacePolarity, mode } = document.documentElement.dataset;
      return surfacePolarity === "dark" || (surfacePolarity !== "light" && mode === "dark");
    },
    () => false,
  );
}

export default function DocumentWorkspace(props: DocumentWorkspaceProps) {
  const { library, note, onError, onState, registerLeave } = props;
  const descriptor = note.view.descriptor;
  const pdf = descriptor.kind === "pdf";
  const { simple } = useSuperSimple();
  const locked = pdf ? note.view.state !== "active" : note.view.state === "trashed";
  const pages = useMemo(() => descriptor.pages.filter((p) => !p.extensions.archived), [descriptor.pages]);
  const removed = useMemo(() => descriptor.pages.filter((p) => p.extensions.archived), [descriptor.pages]);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => markReaderOpen(), []);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 3200); return () => clearTimeout(timer); }, [notice]);
  const fail = useCallback((message: string) => { onError(message); }, [onError]);

  // A typed note opened for the first time gets its page layers (text and ink) before it shows.
  useEffect(() => {
    if (pdf || pages.length || locked) return;
    library.ensurePageLayers(note.id).catch((error: Error) => fail(error.message));
  }, [pdf, pages.length, library, note.id, locked, fail]);

  // ── Styles and paper ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const dark = useDarkMode();
  const styleOf = useCallback((page: Page | undefined): NoteStyle => readNoteStyle(page?.extensions.noteStyle || descriptor.extensions.noteStyle), [descriptor.extensions.noteStyle]);
  const continuous = !pdf && readNoteStyle(descriptor.extensions.noteStyle || pages[0]?.extensions.noteStyle).layout === "continuous";
  const papers = useMemo(() => new Map(pages.map((page) => [page.pageId, styleOf(page)])), [pages, styleOf]);
  const shownPaper = (page: Page): { paper: InkPaper; adapt: boolean } => {
    const style = papers.get(page.pageId) ?? styleOf(page);
    const adapt = dark && style.adaptDark && !isDarkColor(style.paper.color);
    return { paper: displayPaper(style.paper, adapt), adapt };
  };

  // ── Layout ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const [grown, setGrown] = useState<Record<string, number>>({});
  const sizes = useMemo(() => (pages.length ? pages.map((p) => (pdf ? displayedPageSize(p) : { width: p.width, height: Math.max(p.height, grown[p.pageId] ?? 0) })) : null), [pages, pdf, grown]);
  const paged = usePagedView({ sizes, gap: continuous ? 0 : GAP, maxFitWidth: pdf ? undefined : MAX_FIT_WIDTH });
  const { area, scroller, stage, view, zoom, scale, stack, current } = paged;
  const currentPage = pages[Math.min(current, pages.length - 1)];

  // ── PDF sources: one pdf.js document per original, shared by key, verified per visible page (O(1)) ───────────────────────
  const assetKey = useMemo(() => [...new Set(pages.flatMap((p) => (p.originalAssetId ? [p.originalAssetId] : [])))].join(","), [pages]);
  const [pdfRetry, setPdfRetry] = useState(0);
  const [pdfLoadError, setPdfLoadError] = useState<string | null>(null);
  const [pdfSources, setPdfSources] = useState<{ key: string; map: Map<string, PdfSource> } | null>(null);
  const [measuredSizes, setMeasuredSizes] = useState<Map<string, { width: number; height: number }>>(() => new Map());
  const verified = useRef(new Set<string>());
  useEffect(() => {
    if (!pdf || !assetKey) return;
    const map = new Map<string, PdfSource>();
    for (const assetId of assetKey.split(",")) {
      const asset = descriptor.assets.find((a) => a.assetId === assetId && a.mediaType === "application/pdf");
      if (!asset) continue;
      const source = openPdfSource({
        key: `notes:${library.repository.libraryId}:${assetId}`,
        bytes: async () => { library.session.assert(); return library.repository.readContent(asset.content); },
      });
      map.set(assetId, source);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the documents exist only between mount and cleanup
    setPdfSources({ key: assetKey, map });
    setPdfLoadError(null);
    const abort = () => { for (const source of map.values()) source.release(); };
    library.session.signal.addEventListener("abort", abort, { once: true });
    return () => { library.session.signal.removeEventListener("abort", abort); abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a set of originals is its key
  }, [pdf, assetKey, library, pdfRetry]);

  // A page is written on only once its original's geometry matches what the page records, so ink always lands where it was drawn.
  const verifiedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const page of pages) {
      if (!page.originalAssetId) { ids.add(page.pageId); continue; }
      const size = measuredSizes.get(page.pageId);
      if (size && Math.abs(size.width - page.width) < 0.01 && Math.abs(size.height - page.height) < 0.01) ids.add(page.pageId);
    }
    return ids;
  }, [pages, measuredSizes]);
  useLayoutEffect(() => { verified.current = verifiedIds; }, [verifiedIds]);
  const mismatch = (page: Page) => {
    const size = page.originalAssetId ? measuredSizes.get(page.pageId) : undefined;
    return size && !verifiedIds.has(page.pageId) ? "This page's coordinates do not match its original PDF. Writing is paused; export a recovery copy before changing it." : undefined;
  };

  // ── Open pages ───────────────────────────────────────────────────────────────────────────────────────────────────────────
  // Only align a notebook page's ink paper when an explicit noteStyle was authored, never overwriting legacy ruled ink on open.
  const explicitPaperFor = useRef<(pageId: string) => InkPaper | undefined>(() => undefined);
  useLayoutEffect(() => {
    explicitPaperFor.current = (pageId) => {
      const page = pages.find((p) => p.pageId === pageId);
      const raw = page?.extensions.noteStyle || descriptor.extensions.noteStyle;
      return raw ? readNoteStyle(raw).paper : undefined;
    };
  });
  const [sources, setSources] = useState<PageSources | null>(null);
  useEffect(() => {
    const next = new PageSources({
      library,
      documentId: note.id,
      kind: pdf ? "pdf" : "notebook",
      paperFor: (id) => explicitPaperFor.current(id),
      verified: pdf ? (id) => verified.current.has(id) : undefined,
      onError: fail,
    });
    setSources(next);
    return () => { next.close(); setSources((now) => (now === next ? null : now)); };
  }, [library, note.id, pdf, fail]);
  const revision = useSyncExternalStore(sources ? (listener) => sources.subscribe(listener) : noop, () => sources?.revision ?? 0, () => 0);

  // ── Tools ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const store = pdf ? notePdfTools : notePageTools;
  const [tool, setTool, penSeen] = useInkTool(store, pdf ? READER_START : NOTE_START);
  const [mode, setMode] = useState<"type" | "write">(() => (descriptor.streams[0]?.adapter === INK_ADAPTER ? "write" : "type"));
  // PDFs open in Read/Select mode so scrolling and selecting text never paint accidental highlighter streaks.
  const [pdfTool, setPdfTool] = useState<PdfTool>("read");
  const [pickedSelection, setSelection] = useState<{ page: string; ids: string[] } | null>(null);
  const [touched, setTouched] = useState<string | null>(null);
  const [selectedBox, setSelectedBox] = useState("body");
  const [panel, setPanel] = useState<null | "pages" | "search" | "paper" | "arrange">(null);
  const [draft, setDraft] = useState<{ pageId: string; at: Point; mark?: PdfMark; text: string } | null>(null);
  const [textSelection, setTextSelection] = useState<PdfSelection | null>(null);
  const [selectedMark, setSelectedMark] = useState<{ pageId: string; mark: PdfMark } | null>(null);
  const onSelection = useCallback((page: string, ids: string[]) => setSelection(ids.length ? { page, ids } : null), []);
  const onActivate = useCallback((pageId: string) => setTouched((was) => (was === pageId ? was : pageId)), []);
  const onSelectMark = useCallback((pageId: string, mark: PdfMark | null) => setSelectedMark(mark ? { pageId, mark } : null), []);
  const writing = pdf ? pdfTool === "ink" : mode === "write";
  // A lasso selection belongs to writing: leaving it lets the selection go.
  const selection = writing ? pickedSelection : null;

  // The page in hand is the one last touched while it is near the view, else the one in view: undo, the selection and typing follow it.
  const touchedIndex = touched ? pages.findIndex((p) => p.pageId === touched) : -1;
  const activeIndex = touchedIndex >= 0 && stack.rows[touchedIndex] && paged.near(stack.rows[touchedIndex]) ? touchedIndex : current;
  const activePage = pages[Math.min(activeIndex, pages.length - 1)];
  const nearIds = pages.filter((_, i) => stack.rows[i] && paged.near(stack.rows[i])).map((p) => p.pageId);
  if (activePage && !nearIds.includes(activePage.pageId)) nearIds.push(activePage.pageId);
  const wantedKey = nearIds.join(",");
  useEffect(() => { sources?.want(wantedKey ? wantedKey.split(",") : []); }, [sources, wantedKey]);

  // Verify visible PDF pages on demand in O(1), so page 1 is writable immediately even on a 500-page textbook.
  const activePdfMap = pdfSources?.key === assetKey ? pdfSources.map : null;
  useEffect(() => {
    if (!pdf || !activePdfMap || !wantedKey) return;
    let live = true;
    for (const pageId of wantedKey.split(",")) {
      if (measuredSizes.has(pageId)) continue;
      const page = pages.find((p) => p.pageId === pageId);
      if (!page?.originalAssetId) continue;
      const source = activePdfMap.get(page.originalAssetId);
      if (!source) continue;
      void source.pageSize(page.sourcePage ?? 0).then(
        (size) => {
          if (!live) return;
          setMeasuredSizes((prev) => {
            const existing = prev.get(pageId);
            if (existing && existing.width === size.width && existing.height === size.height) return prev;
            const next = new Map(prev);
            next.set(pageId, size);
            return next;
          });
        },
        (error: Error) => {
          if (live) setPdfLoadError(error.message || "Could not load this PDF.");
        },
      );
    }
    return () => { live = false; };
  }, [pdf, activePdfMap, wantedKey, pages, measuredSizes]);

  // Scope PDF text selection & mark popover to the active page so switching pages clears them without an effect.
  const activeTextSelection = textSelection && textSelection.pageId === activePage?.pageId ? textSelection : null;
  const activeSelectedMark = selectedMark && selectedMark.pageId === activePage?.pageId ? selectedMark : null;

  void revision;
  const activeOpen = activePage ? sources?.get(activePage.pageId) : undefined;
  const [, bump] = useState(0);
  // Chronological per-page undo/redo stacks unify ink strokes and PDF highlights/comments cleanly.
  const historyStacks = useRef(new Map<string, { undo: ("ink" | "markup")[]; redo: ("ink" | "markup")[] }>());
  const replayingHistory = useRef(false);
  const stackFor = useCallback((pageId: string) => {
    let entry = historyStacks.current.get(pageId);
    if (!entry) { entry = { undo: [], redo: [] }; historyStacks.current.set(pageId, entry); }
    return entry;
  }, []);
  useEffect(() => {
    if (!activeOpen) return;
    const pageId = activeOpen.pageId;
    let prevInkLen = activeOpen.scene.model.undo.undoStack.length;
    const stopInk = activeOpen.scene.subscribe(() => {
      const nextLen = activeOpen.scene.model.undo.undoStack.length;
      if (!replayingHistory.current && nextLen > prevInkLen) {
        const h = stackFor(pageId);
        h.undo.push("ink");
        h.redo.length = 0;
        bump((n) => n + 1);
      }
      prevInkLen = nextLen;
    });
    const stopFace = watchScene(activeOpen.scene, () => bump((n) => n + 1));
    let prevMarkupLen = activeOpen.markup?.undo.undoStack.length ?? 0;
    const stopMarkup = activeOpen.markup?.subscribe(() => {
      const nextLen = activeOpen.markup?.undo.undoStack.length ?? 0;
      if (!replayingHistory.current && nextLen > prevMarkupLen) {
        const h = stackFor(pageId);
        h.undo.push("markup");
        h.redo.length = 0;
      }
      prevMarkupLen = nextLen;
      bump((n) => n + 1);
    });
    return () => { stopInk(); stopFace(); stopMarkup?.(); };
  }, [activeOpen, stackFor]);

  const canUndoInk = !!activeOpen?.scene.canUndo();
  const canRedoInk = !!activeOpen?.scene.canRedo();
  const canUndoMarkup = !!activeOpen?.markup && activeOpen.markup.undo.undoStack.length > 0;
  const canRedoMarkup = !!activeOpen?.markup && activeOpen.markup.undo.redoStack.length > 0;
  const canUndo = canUndoInk || canUndoMarkup;
  const canRedo = canRedoInk || canRedoMarkup;
  const undo = useCallback(() => {
    if (!activeOpen) return;
    const h = stackFor(activeOpen.pageId);
    replayingHistory.current = true;
    try {
      let kind: "ink" | "markup" | undefined;
      while (h.undo.length) {
        const candidate = h.undo.pop()!;
        if (candidate === "markup" && activeOpen.markup?.undo.undoStack.length) { kind = "markup"; break; }
        if (candidate === "ink" && activeOpen.scene.canUndo()) { kind = "ink"; break; }
      }
      if (!kind) {
        if (activeOpen.scene.canUndo()) kind = "ink";
        else if (activeOpen.markup?.undo.undoStack.length) kind = "markup";
      }
      if (kind === "markup") { activeOpen.markup!.undo.undo(); h.redo.push("markup"); }
      else if (kind === "ink") { activeOpen.scene.undo(); h.redo.push("ink"); }
      setSelection(null);
      setSelectedMark(null);
      bump((n) => n + 1);
    } finally {
      replayingHistory.current = false;
    }
  }, [activeOpen, stackFor]);
  const redo = useCallback(() => {
    if (!activeOpen) return;
    const h = stackFor(activeOpen.pageId);
    replayingHistory.current = true;
    try {
      let kind: "ink" | "markup" | undefined;
      while (h.redo.length) {
        const candidate = h.redo.pop()!;
        if (candidate === "markup" && activeOpen.markup?.undo.redoStack.length) { kind = "markup"; break; }
        if (candidate === "ink" && activeOpen.scene.canRedo()) { kind = "ink"; break; }
      }
      if (!kind) {
        if (activeOpen.scene.canRedo()) kind = "ink";
        else if (activeOpen.markup?.undo.redoStack.length) kind = "markup";
      }
      if (kind === "markup") { activeOpen.markup!.undo.redo(); h.undo.push("markup"); }
      else if (kind === "ink") { activeOpen.scene.redo(); h.undo.push("ink"); }
      bump((n) => n + 1);
    } finally {
      replayingHistory.current = false;
    }
  }, [activeOpen, stackFor]);

  // ── Saving ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const status: SaveState = sources?.status() ?? "ready";
  useEffect(() => { onState(status); }, [status, onState]);
  const busy = useRef(new Set<Promise<unknown>>());
  const act = useCallback((task: () => Promise<unknown>) => {
    const run = (async () => {
      try {
        sources?.interrupt();
        await sources?.flush();
        await task();
      } catch (error) {
        fail((error as Error).message || "That could not be done. Your notes were kept.");
      }
    })();
    busy.current.add(run);
    void run.finally(() => busy.current.delete(run));
    return run;
  }, [sources, fail]);

  // ── Pages grow as you write or type ──────────────────────────────────────────────────────────────────────────────────────
  // A continuous page grows ahead of the pen and typed text; in a paged notebook, writing low on the last page adds the next one
  // ONLY after the pen lifts, so a live stroke is never interrupted mid-draw.
  const pointerDown = useRef(false);
  const extended = useRef(new Set<string>());
  const pendingHeights = useRef(new Map<string, number>());
  const persistHeight = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const deferredPersist = useRef(false);
  const pendingAutoPage = useRef<string | null>(null);

  const flushPendingHeights = useCallback(async () => {
    if (!pendingHeights.current.size) return;
    const entries = [...pendingHeights.current.entries()];
    pendingHeights.current.clear();
    for (const [id] of entries) {
      clearTimeout(persistHeight.current.get(id));
      persistHeight.current.delete(id);
    }
    await library.mutate(note.id, (d) => {
      for (const [id, nextHeight] of entries) {
        const p = d.pages.find((q) => q.pageId === id);
        if (p) p.height = Math.max(p.height, nextHeight);
      }
    });
  }, [library, note.id]);

  const requestGrowPage = useCallback((pageId: string, contentBottom: number) => {
    if (pdf || locked) return;
    const page = pages.find((p) => p.pageId === pageId);
    if (!page) return;
    const height = Math.max(page.height, grown[pageId] ?? 0);
    if (continuous) {
      if (contentBottom <= height - GROW_MARGIN || height >= 99000) return;
      const next = Math.min(100000, Math.ceil((contentBottom + GROW_BY) / 100) * 100);
      setGrown((was) => (Math.max(was[pageId] ?? 0, next) === (was[pageId] ?? 0) ? was : { ...was, [pageId]: next }));
      pendingHeights.current.set(pageId, Math.max(pendingHeights.current.get(pageId) ?? 0, next));
      clearTimeout(persistHeight.current.get(pageId));
      persistHeight.current.set(pageId, setTimeout(() => {
        persistHeight.current.delete(pageId);
        if (pointerDown.current) { deferredPersist.current = true; return; }
        void act(() => flushPendingHeights());
      }, 1200));
    } else if (pageId === pages.at(-1)?.pageId && contentBottom >= height * 0.7 && !extended.current.has(pageId)) {
      if (pointerDown.current) {
        pendingAutoPage.current = pageId;
      } else {
        extended.current.add(pageId);
        void act(() => library.addPage(note.id, undefined, pageId));
      }
    }
  }, [pdf, locked, pages, grown, continuous, act, flushPendingHeights, library, note.id]);

  useEffect(() => {
    const up = () => {
      pointerDown.current = false;
      if (deferredPersist.current) {
        deferredPersist.current = false;
        void act(() => flushPendingHeights());
      }
      if (pendingAutoPage.current && !extended.current.has(pendingAutoPage.current)) {
        const targetId = pendingAutoPage.current;
        pendingAutoPage.current = null;
        extended.current.add(targetId);
        void act(() => library.addPage(note.id, undefined, targetId));
      }
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); };
  }, [act, flushPendingHeights, library, note.id]);

  useEffect(() => {
    if (pdf || !sources || locked) return;
    const stops = sources.openPages().map((open) => watchScene(open.scene, () => {
      let bottom = 0;
      for (const stroke of open.scene.strokes()) bottom = Math.max(bottom, stroke.bounds.y + stroke.bounds.height);
      if (bottom > 0) requestGrowPage(open.pageId, bottom);
    }));
    return () => stops.forEach((stop) => stop());
  }, [sources, revision, pdf, requestGrowPage, locked]);
  useEffect(() => () => { for (const timer of persistHeight.current.values()) clearTimeout(timer); }, []);

  // Leaving saves every open page (including grown continuous heights), then where you were.
  const where = useRef({ pageId: currentPage?.pageId, ratio: 0, zoom: 1, offset: 0 });
  const row = stack.rows[current];
  useLayoutEffect(() => { where.current = { pageId: currentPage?.pageId, ratio: row ? Math.max(0, Math.min(1, (paged.offset.current.y - row.top) / row.height)) : 0, zoom, offset: row ? paged.offset.current.y - row.top : 0 }; });
  const textLeaves = useRef(new Set<() => Promise<void>>());
  const keepTextLeave = useCallback((leave?: () => Promise<void>) => { if (leave) textLeaves.current.add(leave); return () => { if (leave) textLeaves.current.delete(leave); }; }, []);
  useEffect(() => {
    const leave = async () => {
      sources?.interrupt();
      await Promise.all([...busy.current]);
      for (const textLeave of [...textLeaves.current]) await textLeave();
      await flushPendingHeights();
      await sources?.flush();
      const at = where.current;
      if (!at.pageId) return;
      await library.saveResume(note.id, notesResumeSchema.parse({ version: 1, pageId: at.pageId, scrollRatio: at.ratio, ...(pdf ? { pdfViewport: { zoom: Math.max(0.25, Math.min(4, at.zoom)), offset: Math.round(at.offset) } } : {}) }));
    };
    const remove = registerLeave(leave), close = library.registerBeforeClose(leave);
    return () => { remove(); close(); };
  }, [registerLeave, library, note.id, sources, pdf, flushPendingHeights]);

  // Opening goes to the page asked for, or where you left the note (including saved PDF zoom & offset), once measured.
  const restored = useRef(false);
  const asked = useRef(props.pageId);
  useEffect(() => {
    if (restored.current || !view.height || !stack.rows.length) return;
    restored.current = true;
    const resume = notesResumeSchema.safeParse(note.resume);
    const target = props.pageId || (resume.success ? resume.data.pageId : undefined);
    const index = Math.max(0, pages.findIndex((p) => p.pageId === target));
    const pageGap = continuous ? 0 : GAP;
    if (pdf && !props.pageId && resume.success && resume.data.pdfViewport) {
      const z = clampZoom(resume.data.pdfViewport.zoom);
      const nextStack = paged.layoutAt(z);
      const at = nextStack.rows[index];
      if (at) {
        const y = Math.max(0, Math.min(nextStack.height - view.height, at.top + resume.data.pdfViewport.offset));
        if (z !== zoom) paged.commit(z, { x: 0, y });
        else paged.scrollTo({ x: 0, y });
        return;
      }
    }
    const at = stack.rows[index];
    if (!at) return;
    const ratio = !props.pageId && resume.success ? resume.data.scrollRatio : 0;
    paged.scrollTo({ x: 0, y: index || ratio ? Math.max(0, Math.min(stack.height - view.height, at.top - pageGap + ratio * at.height)) : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the pages are first measured
  }, [view.height, stack.rows.length]);
  // A page asked for externally (a link into this note) goes to the top.
  useEffect(() => {
    if (!restored.current || props.pageId === asked.current) return;
    asked.current = props.pageId;
    const index = pages.findIndex((p) => p.pageId === props.pageId);
    if (index >= 0) paged.goTo(index, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the address changes externally
  }, [props.pageId]);
  // The page in view becomes the note's address a moment after it settles; mark `asked` so URL echo never snaps scroll back!
  const { onVisiblePage } = props;
  useEffect(() => {
    if (!onVisiblePage || !currentPage || !restored.current) return;
    const timer = setTimeout(() => {
      asked.current = currentPage.pageId;
      onVisiblePage(currentPage.pageId);
    }, 400);
    return () => clearTimeout(timer);
  }, [currentPage, onVisiblePage]);

  // ── Selection on the page ────────────────────────────────────────────────────────────────────────────────────────────────
  const selectionScene = selection ? sources?.get(selection.page)?.scene : undefined;
  const selectionActions = useMemo<SelectionActions | null>(() => (selection && selectionScene ? {
    count: selection.ids.length,
    remove: () => { selectionScene.remove(selection.ids); setSelection(null); },
    bigger: () => selectionScene.scale(selection.ids, 1.15),
    smaller: () => selectionScene.scale(selection.ids, 1 / 1.15),
    recolor: (color) => selectionScene.recolor(selection.ids, color),
    arrange: pdf ? undefined : () => setPanel("arrange"),
  } : null), [selection, selectionScene, pdf]);

  // ── Keys ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const mod = event.metaKey || event.ctrlKey, key = event.key.toLowerCase();
      if (mod && key === "s") { event.preventDefault(); void sources?.flush().catch((error: Error) => fail(error.message)); return; }
      if (mod && key === "f" && pdf) { event.preventDefault(); setPanel("search"); return; }
      if (mod && (key === "=" || key === "+")) { event.preventDefault(); paged.zoomBy(ZOOM_STEP); return; }
      if (mod && key === "-") { event.preventDefault(); paged.zoomBy(1 / ZOOM_STEP); return; }
      if (mod && key === "0") { event.preventDefault(); paged.fitWidth(); return; }
      if (event.key === "Escape" && (draft || selectedMark || textSelection)) {
        if (draft) setDraft(null);
        if (selectedMark) setSelectedMark(null);
        if (textSelection) { setTextSelection(null); window.getSelection()?.removeAllRanges(); }
        return;
      }
      if (target?.closest("input, textarea, [contenteditable='true'], .bn-editor")) return;
      if (mod && key === "z" && (pdf || mode === "write")) { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      else if (mod && key === "y" && (pdf || mode === "write")) { event.preventDefault(); redo(); }
      else if ((event.key === "Delete" || event.key === "Backspace") && selectionActions) { event.preventDefault(); selectionActions.remove(); }
      else if (event.key === "Escape") { if (selection) setSelection(null); else if (panel) setPanel(null); }
      else if (event.key === "PageDown") { event.preventDefault(); paged.goTo(current + 1); }
      else if (event.key === "PageUp") { event.preventDefault(); paged.goTo(current - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sources, fail, paged, pdf, mode, undo, redo, selectionActions, selection, draft, selectedMark, textSelection, panel, current]);

  // ── Notebook actions ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const renameTitle = useCallback((nextTitle: string) => {
    void act(() => library.mutate(note.id, (d) => {
      d.title = nextTitle.trim().slice(0, 500) || "Untitled note";
      d.extensions.sylfTitleSet = !!nextTitle.trim();
    }));
  }, [act, library, note.id]);

  const pendingPage = useRef<string | null>(null);
  useEffect(() => {
    const target = pendingPage.current;
    const index = target ? pages.findIndex((p) => p.pageId === target) : -1;
    if (index < 0) return;
    pendingPage.current = null;
    requestAnimationFrame(() => paged.goTo(index));
  }, [pages, paged]);
  const addPage = (copy = false) => act(async () => {
    if (!currentPage) return;
    const id = await library.addPage(note.id, copy ? currentPage.pageId : undefined, currentPage.pageId);
    if (typeof id === "string") pendingPage.current = id;
  });
  const imageInput = useRef<HTMLInputElement>(null);
  const placeImage = (file: File) => act(async () => {
    const open = activePage ? sources?.get(activePage.pageId) : undefined;
    if (!open?.text || !activePage) throw new Error("Open a page before adding a picture.");
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width * height > 32000000) throw new Error("Choose an image under 32 megapixels.");
    const url = await library.uploadImage(note.id, file);
    const boxes = open.text.boxes.boxes();
    const bottom = Math.max(80, ...boxes.filter((b) => !b.removed).map((b) => b.y + b.height + 24));
    const shown = Math.min(width, 600);
    const imgHeight = height * (shown / width);
    const id = open.text.boxes.add(Math.max(20, (activePage.width - shown) / 2), Math.min(bottom, activePage.height - 80), { assetId: url.replace("sylf-asset:", ""), width: shown, height: imgHeight });
    if (typeof id === "string") setSelectedBox(id);
    if (continuous) requestGrowPage(activePage.pageId, bottom + imgHeight);
    setMode("type");
  });
  const addTextBox = () => act(async () => {
    const open = activePage ? sources?.get(activePage.pageId) : undefined;
    if (!open?.text || !activePage) return;
    const id = "box-" + crypto.randomUUID();
    const bytes = await initialRichTextUpdate("", undefined, id);
    const activeRow = stack.rows[activeIndex];
    const y = activeRow ? Math.max(40, Math.min(activePage.height - 120, (paged.offset.current.y - activeRow.top + view.height / 3) / scale)) : 80;
    const boxes = open.text.boxes;
    boxes.doc.transact(() => { Y.applyUpdate(boxes.doc, bytes); boxes.add(Math.max(40, activePage.width / 2 - 150), y, undefined, id); });
    setSelectedBox(id);
    setMode("type");
  });
  const changeStyle = (style: NoteStyle, scope: "page" | "all" = "page") => act(async () => {
    if (!activePage) return;
    // Switching between continuous infinite scroll and paged layout applies to the whole document so page 2+ doesn't no-op.
    const effectiveScope = style.layout !== (continuous ? "continuous" : "paged") ? "all" : scope;
    const open = sources?.get(activePage.pageId);
    const contentBottom = Math.max(0, ...(open?.scene.strokes().map((stroke) => stroke.bounds.y + stroke.bounds.height) ?? []), ...(open?.text?.boxes.boxes().map((b) => b.y + b.height + 40) ?? []));
    await library.setNoteStyle(note.id, style, { pageId: activePage.pageId, scope: effectiveScope, contentBottom });
    setGrown((was) => {
      if (effectiveScope === "all") return {};
      if (!(activePage.pageId in was)) return was;
      const copy = { ...was };
      delete copy[activePage.pageId];
      return copy;
    });
    for (const box of open?.text?.boxes.boxes() ?? []) if (box.x + box.width > style.width - 20) open?.text?.boxes.set({ ...box, x: 20, width: Math.max(120, style.width - 40) });
    for (const page of sources?.openPages() ?? []) if (effectiveScope === "all" || page.pageId === activePage.pageId) if (page.writable()) page.scene.setPaper(style.paper);
  });
  const setBackground = (file?: File, scope: "page" | "all" = "page") => act(async () => {
    if (!activePage) return;
    if (file) {
      const bitmap = await createImageBitmap(file);
      const pixels = bitmap.width * bitmap.height;
      bitmap.close();
      if (pixels > 32000000) throw new Error("Choose a background under 32 megapixels.");
    }
    const url = file ? await library.uploadImage(note.id, file) : undefined;
    await library.mutate(note.id, (d) => {
      for (const p of d.pages) if (scope === "all" || p.pageId === activePage.pageId) {
        if (url) p.extensions.backgroundAssetId = url.replace("sylf-asset:", "");
        else delete p.extensions.backgroundAssetId;
      }
    });
  });
  const exportRecovery = () => act(async () => {
    const bytes = await exportNotesRecovery(library.repository, library.recoverySnapshots());
    downloadNotesBytes(bytes, `${descriptor.title} recovery.sylfnote`);
  });

  // ── PDF actions ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  const markSelection = (kind: "highlight" | "underline" | "strikeout") => {
    const chosen = textSelection;
    if (!chosen) return;
    const open = sources?.get(chosen.pageId);
    try {
      if (!open?.markup || !open.writable()) throw new Error("Wait for this page to finish opening before marking selected text.");
      open.markup.put({ kind, rects: chosen.rects, text: chosen.quote, color: kind === "highlight" ? "#e4b930" : tool.color, size: 16 });
    } catch (error) { fail((error as Error).message); }
    setTextSelection(null);
    window.getSelection()?.removeAllRanges();
  };
  const recolorSelectedMark = (color: string) => {
    if (!selectedMark) return;
    const open = sources?.get(selectedMark.pageId);
    try {
      if (!open?.markup || !open.writable()) throw new Error("Wait for this page to finish opening.");
      open.markup.put({ ...selectedMark.mark, color });
      setSelectedMark({ ...selectedMark, mark: { ...selectedMark.mark, color } });
    } catch (error) { fail((error as Error).message); }
  };
  const deleteSelectedMark = () => {
    if (!selectedMark) return;
    const open = sources?.get(selectedMark.pageId);
    try {
      if (!open?.markup || !open.writable()) throw new Error("Wait for this page to finish opening.");
      open.markup.remove(selectedMark.mark);
      setSelectedMark(null);
    } catch (error) { fail((error as Error).message); }
  };
  const onPlace = useCallback((pageId: string, at: Point, mark?: PdfMark) => {
    if (mark && mark.kind !== "text" && mark.kind !== "comment") return;
    setSelectedMark(null);
    setDraft({ pageId, at, mark, text: mark?.text ?? "" });
  }, []);
  const saveDraft = () => act(async () => {
    if (!draft) return;
    const open = sources?.get(draft.pageId), page = pages.find((p) => p.pageId === draft.pageId);
    if (!open?.markup || !page || !open.writable()) throw new Error("This page must finish opening before saving text.");
    const text = draft.text.trim();
    if (!text) { if (draft.mark) open.markup.remove(draft.mark); setDraft(null); return; }
    const size = draft.mark?.size || 16;
    const width = Math.min(draft.mark?.rects[0]?.width || 240, Math.max(80, page.width - 24));
    const { wrapPdfText } = await import("@/lib/notes/pdf-export");
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${size}px Arial, sans-serif`;
    const height = Math.ceil(wrapPdfText(ctx, text, Math.max(1, width - 12)).length * size * 1.25) + 14;
    if (height > page.height - 24) throw new Error("Shorten this annotation so its text fits on the page.");
    const x = Math.max(12, Math.min(page.width - width - 12, draft.at.x)), y = Math.max(12, Math.min(page.height - height - 12, draft.at.y));
    open.markup.put({ kind: draft.mark?.kind || (pdfTool === "comment" ? "comment" : "text"), target: draft.mark?.target, rects: [{ x, y, width, height }], text, color: draft.mark?.color || "#242830", size });
    setDraft(null);
  });
  const deleteDraftMark = () => act(async () => {
    if (!draft?.mark) return;
    const open = sources?.get(draft.pageId);
    if (!open?.markup || !open.writable()) throw new Error("This page must finish opening before deleting text.");
    open.markup.remove(draft.mark);
    setDraft(null);
  });
  const exportPdf = () => act(async () => {
    const { exportAnnotatedPdf } = await import("@/lib/notes/pdf-export");
    const bytes = await exportAnnotatedPdf(library, note.id, (done, total) => setNotice(`Exporting ${done} of ${total}…`));
    library.session.assert();
    downloadNotesBytes(bytes, `${descriptor.title} — annotated.pdf`);
    setNotice(null);
  });

  // ── Menus ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const insert: MenuItem[] = pdf ? [] : [
    { key: "text", label: "Text box", icon: <Type size={16} aria-hidden />, onSelect: () => void addTextBox(), disabled: locked },
    { key: "image", label: "Picture", icon: <ImagePlus size={16} aria-hidden />, onSelect: () => imageInput.current?.click(), disabled: locked },
  ];
  const more: MenuItem[] = [
    ...(pdf || simple ? [] : [{ key: "paper", label: "Paper and background", icon: <Palette size={16} aria-hidden />, onSelect: () => setPanel("paper"), disabled: locked }]),
    ...(pdf ? [{ key: "export", label: "Export annotated PDF", icon: <FileDown size={16} aria-hidden />, onSelect: () => void exportPdf() }] : []),
    { key: "save", label: "Save now", icon: <Save size={16} aria-hidden />, onSelect: () => void act(async () => setNotice("Saved")) },
    { key: "recovery", label: "Export a recovery copy", icon: <Download size={16} aria-hidden />, onSelect: () => void exportRecovery() },
    ...(props.onHistory && !simple ? [{ key: "history", label: "Versions", icon: <History size={16} aria-hidden />, onSelect: props.onHistory, divider: true }] : []),
    ...(props.onDetails && !simple ? [{ key: "details", label: "Details", icon: <Info size={16} aria-hidden />, onSelect: props.onDetails }] : []),
  ];

  // ── Pages ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const cutOf = paged.slice;
  const typingPage = !pdf && mode === "type" && activePage ? activePage.pageId : null;
  const formatSlot = useRef<HTMLDivElement>(null);
  const [formatElement, setFormatElement] = useState<HTMLDivElement | null>(null);
  useEffect(() => { setFormatElement(formatSlot.current); }, [mode]);
  const activePaperDark = !pdf && !!activePage && isDarkColor(shownPaper(activePage).paper.color);
  const renderBoxes = useCallback((page: Page, boxes: TextBox[], open: OpenPage): ReactNode => (
    <TypingBoxes
      library={library}
      note={note}
      page={page}
      boxes={boxes}
      open={open}
      scale={scale}
      continuous={continuous}
      dark={isDarkColor(shownPaper(page).paper.color)}
      selected={selectedBox}
      onSelect={setSelectedBox}
      onGrow={requestGrowPage}
      toolbar={formatElement}
      onBack={props.onBack}
      onError={fail}
      registerLeave={keepTextLeave}
    />
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the editors follow their page, scale, layout and slot
  ), [library, note, scale, continuous, dark, selectedBox, requestGrowPage, formatElement, fail, keepTextLeave]);

  const ready = !!sizes && !!view.width && !!sources;
  const pageViews = ready ? stack.rows.map((rowBox, index) => {
    const page = pages[index];
    if (!page) return null;
    if (!paged.near(rowBox)) return <div key={page.pageId} className={s.placeholder} style={{ top: rowBox.top, left: rowBox.left, width: rowBox.width, height: rowBox.height, ...(pdf ? {} : { "--paper": shownPaper(page).paper.color } as object) }} />;
    const open = sources!.get(page.pageId);
    const failure = sources!.failure(page.pageId) ?? (pdf ? mismatch(page) : undefined);
    const chosen = selection?.page === page.pageId ? selection.ids : NO_SELECTION;
    if (pdf) {
      return (
        <PdfPageView key={page.pageId} page={page} row={rowBox} cut={cutOf(rowBox)} scale={scale} source={page.originalAssetId ? activePdfMap?.get(page.originalAssetId) ?? null : null}
          open={open} failure={failure} pdfTool={locked && pdfTool !== "read" ? "read" : pdfTool} current={index === activeIndex} tool={tool} selection={chosen} onSelection={onSelection}
          onTextSelection={setTextSelection} onPlace={onPlace} onSelectMark={onSelectMark} onPan={paged.onPan} onPanEnd={paged.onPanEnd} onPagePinch={paged.onPagePinch} density={paged.density} onPenSeen={penSeen} onActivate={onActivate} />
      );
    }
    const { paper, adapt } = shownPaper(page);
    return (
      <NotebookPage key={page.pageId} library={library} documentId={note.id} page={page} row={rowBox} cut={cutOf(rowBox)} scale={scale} open={open} failure={failure} paper={paper}
        mode={locked ? "type" : mode} typing={typingPage === page.pageId && !locked} tool={tool} selection={chosen} onSelection={onSelection} onPan={paged.onPan} onPanEnd={paged.onPanEnd}
        onPagePinch={paged.onPagePinch} density={paged.density} onPenSeen={penSeen} onActivate={onActivate} displayColor={adapt ? adaptInk : undefined} renderBoxes={renderBoxes} />
    );
  }) : null;

  return (
    <section className={s.workspace} aria-label={descriptor.title} data-testid="notes-workspace">
      <NotesToolbar
        title={descriptor.title}
        onRename={locked ? undefined : renameTitle}
        onBack={props.onBack}
        kind={pdf ? "pdf" : "notebook"}
        mode={mode}
        onMode={setMode}
        pdfTool={pdfTool}
        onPdfTool={(next) => { setPdfTool(next); setTextSelection(null); setSelectedMark(null); }}
        tool={tool}
        onTool={setTool}
        store={store}
        darkPaper={activePaperDark}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        status={status}
        storageLabel={props.storageLabel}
        storageTone={props.storageTone}
        onOpenStorage={props.onOpenStorage}
        selection={writing ? selectionActions : null}
        pages={{ open: panel === "pages", toggle: () => setPanel((p) => (p === "pages" ? null : "pages")) }}
        onSearch={pdf ? () => setPanel((p) => (p === "search" ? null : "search")) : undefined}
        insert={insert}
        more={more}
        locked={locked}
      />
      {!pdf && mode === "type" ? <div ref={formatSlot} className={s.formatSlot} role="toolbar" aria-label="Text format" /> : null}
      <div ref={area} className={r.area} onPointerDownCapture={() => { pointerDown.current = true; }} data-zoom={Math.round(zoom * 100)}>
        {!ready ? (
          <div className={s.skeleton} role="status" aria-label="Opening your pages">
            <div className={s.skeletonPage} /><div className={s.skeletonPage} />
          </div>
        ) : null}
        {pdfLoadError && pdf ? (
          <div className={s.pdfBanner} role="alert">
            <span>{pdfLoadError}</span>
            <button type="button" onClick={() => { setPdfLoadError(null); setMeasuredSizes(new Map()); setPdfRetry((n) => n + 1); }}>Retry</button>
          </div>
        ) : null}
        <div ref={scroller} className={r.scroller} onScroll={paged.onScroll} onWheel={paged.stopGlide} tabIndex={0} aria-label="Pages">
          {ready ? (
            // The sized box holds the scroll extent; the stage inside it is what a pinch scales.
            <div style={{ position: "relative", width: stack.width, height: stack.height }}>
              <div ref={stage} className={r.stage}>{pageViews}</div>
            </div>
          ) : null}
        </div>
        {ready && pages.length ? (
          <ReaderDock
            page={current}
            pages={pages.length}
            onPage={(index) => paged.goTo(index)}
            zoom={zoom}
            zoomPreview={paged.zoomPreview}
            onZoomIn={zoom < MAX_ZOOM ? () => paged.zoomBy(ZOOM_STEP) : undefined}
            onZoomOut={zoom > MIN_ZOOM ? () => paged.zoomBy(1 / ZOOM_STEP) : undefined}
            onFit={zoom !== 1 ? paged.fitWidth : undefined}
          />
        ) : null}
        {activeTextSelection && pdf ? (
          <div className={r.selection} style={{ top: 8 }} role="toolbar" aria-label="Selected text">
            <button type="button" className={r.tool} aria-label="Highlight" title="Highlight" onClick={() => markSelection("highlight")}><span className={r.inkDot} style={{ "--swatch": "#e4b930", "--dot": "12px" } as React.CSSProperties} /></button>
            <button type="button" className={r.tool} aria-label="Underline" title="Underline" onClick={() => markSelection("underline")}><u aria-hidden>U</u></button>
            <button type="button" className={r.tool} aria-label="Strike through" title="Strike through" onClick={() => markSelection("strikeout")}><s aria-hidden>S</s></button>
          </div>
        ) : null}
        {activeSelectedMark && !activeTextSelection && pdf && !locked ? (
          <div className={r.selection} style={{ top: 8 }} role="toolbar" aria-label="Selected annotation">
            {HIGHLIGHTS.map((colour) => (
              <button
                key={colour}
                type="button"
                className={r.swatch}
                aria-label={`Recolour ${colour}`}
                title={colour}
                aria-pressed={activeSelectedMark.mark.color.toLowerCase() === colour.toLowerCase()}
                style={{ "--swatch": colour } as React.CSSProperties}
                onClick={() => recolorSelectedMark(colour)}
              />
            ))}
            <button type="button" className={r.tool} aria-label="Delete annotation" title="Delete annotation" onClick={deleteSelectedMark}>
              <Trash2 size={16} aria-hidden />
            </button>
          </div>
        ) : null}
        {draft ? (
          <form
            className={s.draft}
            aria-label={draft.mark ? "Edit annotation" : pdfTool === "comment" ? "New comment" : "New text"}
            onSubmit={(event) => { event.preventDefault(); void saveDraft(); }}
          >
            <textarea
              autoFocus
              value={draft.text}
              maxLength={2000}
              aria-label="Annotation text"
              placeholder={pdfTool === "comment" ? "Write a comment…" : "Type annotation…"}
              onChange={(event) => setDraft({ ...draft, text: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Escape") { event.preventDefault(); setDraft(null); }
                else if ((event.metaKey || event.ctrlKey) && event.key === "Enter") { event.preventDefault(); void saveDraft(); }
              }}
            />
            <div className={s.draftActions}>
              {draft.mark ? (
                <button type="button" className={s.draftDelete} onClick={() => void deleteDraftMark()}>Delete</button>
              ) : null}
              <button type="button" className={r.zoom} onClick={() => setDraft(null)}>Cancel</button>
              <button type="submit" className={r.zoom}>{draft.mark && !draft.text.trim() ? "Delete" : "Save"}</button>
            </div>
          </form>
        ) : null}
        {panel === "pages" ? (
          <PagesSheet library={library} note={note} pdf={pdf} pages={pages} removed={removed} current={current} pdfSources={activePdfMap} locked={locked} onClose={() => setPanel(null)}
            onPage={(index) => { paged.goTo(index); if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) setPanel(null); }}
            actions={{
              add: () => void addPage(),
              copy: () => void addPage(true),
              move: (direction) => void act(async () => { if (currentPage) { await library.movePage(note.id, currentPage.pageId, direction); pendingPage.current = currentPage.pageId; } }),
              rotate: pdf ? () => void act(() => library.mutate(note.id, (d) => { const p = d.pages.find((q) => q.pageId === currentPage?.pageId); if (p) p.extensions.pdfRotation = (pdfRotation(p) + 90) % 360; })) : undefined,
              remove: () => void act(async () => { if (currentPage) { sources?.drop(currentPage.pageId); await library.archivePage(note.id, currentPage.pageId, true); } }),
              restore: (pageId) => void act(() => library.archivePage(note.id, pageId, false)),
            }} />
        ) : null}
        {panel === "search" && pdf ? (
          <SearchSheet library={library} pages={pages} sources={activePdfMap} onPage={(pageId) => { const index = pages.findIndex((p) => p.pageId === pageId); if (index >= 0) paged.goTo(index); }} onClose={() => setPanel(null)} onError={fail} />
        ) : null}
        {notice ? <p className={s.notice} role="status">{notice}</p> : null}
      </div>
      {panel === "paper" && activePage ? (
        <PaperPanel
          style={{ ...styleOf(activePage) }}
          change={(style, scope) => void changeStyle(style, scope)}
          onClose={() => setPanel(null)}
          busy={false}
          background={typeof activePage.extensions.backgroundAssetId === "string"}
          setBackground={(file, scope) => void setBackground(file, scope)}
          templates={library.preferences().templates}
          saveTemplates={async (templates) => { try { await library.savePreferences({ ...library.preferences(), templates }); } catch (error) { fail((error as Error).message); } }}
          saveDefault={async () => { await library.savePreferences({ ...library.preferences(), style: styleOf(activePage) }); }}
        />
      ) : null}
      {panel === "arrange" && activePage ? (
        <DocumentArrange library={library} note={note} pageId={selection?.page ?? activePage.pageId} onError={fail} onClose={() => setPanel(null)} selectedStrokes={selection?.ids ?? []} selectedBox={selectedBox} onComplete={() => setSelection(null)} />
      ) : null}
      <input ref={imageInput} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" aria-label="Choose a picture" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void placeImage(file); }} />
    </section>
  );
}
