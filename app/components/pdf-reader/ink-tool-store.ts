"use client";
// The pen you picked stays picked, kept in this browser like Sylf Native's pen case (native/.../notes/ink/ink-tool.ts): one store
// per kind of surface (Resources; a notebook's pages; a PDF in Notes), shared by every page and document of that kind. Settings are
// read back through the shared rules (lib/notes/reader/tool-state), so a store from another build never breaks the pen. Which tool
// is in hand is for this visit only. The first pen stroke makes fingers scroll, as people expect on a tablet; the toolbar turns it
// back.
import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_TOOL, HEX_COLOUR, HIGHLIGHTS, INKS, keptTool, restoreTool, type InkToolState } from "@/lib/notes/reader";

export type QuickKind = "pen" | "highlighter";
interface Saved { tool: Partial<InkToolState>; quick: Record<QuickKind, string[]> }
export const DEFAULT_QUICK: Record<QuickKind, string[]> = { pen: INKS.slice(0, 3), highlighter: HIGHLIGHTS.slice(0, 3) };
/** Resources opens with the highlighter, as Native opens a PDF: most first marks on a paper are highlights. */
export const READER_START: InkToolState = { ...DEFAULT_TOOL, tool: "highlighter", color: HIGHLIGHTS[0] };

/**
 * The tool a surface opens with, with the kept settings laid over. The kept colour is the last one used with any tool, so a pen's
 * navy would otherwise be held by the highlighter; a colour the starting tool's own set does not offer gives way to the set's first.
 */
export function startingTool(kept: Partial<InkToolState>, quick: Record<QuickKind, string[]> = DEFAULT_QUICK, start: InkToolState = READER_START): InkToolState {
  const next = restoreTool(start, kept);
  const family = start.tool === "pen" ? quick.pen : start.tool === "highlighter" ? quick.highlighter : null;
  return !family || family.some((c) => c.toLowerCase() === next.color.toLowerCase()) ? next : { ...next, color: family[0] };
}

function read(key: string): Saved {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
    const colours = (list: unknown) => (Array.isArray(list) ? list.filter((c): c is string => typeof c === "string" && HEX_COLOUR.test(c)) : []);
    const quick = (kind: QuickKind) => { const kept = colours(parsed.quick?.[kind]); return kept.length === 3 ? kept : DEFAULT_QUICK[kind]; };
    return { tool: parsed.tool && typeof parsed.tool === "object" ? parsed.tool : {}, quick: { pen: quick("pen"), highlighter: quick("highlighter") } };
  } catch {
    return { tool: {}, quick: DEFAULT_QUICK };
  }
}

export interface InkToolStore {
  get(): InkToolState;
  set(next: InkToolState): void;
  quick(kind: QuickKind): string[];
  setQuick(kind: QuickKind, index: number, hex: string): void;
  subscribe(listener: () => void): () => void;
  /** A pen was seen: from now on fingers move the page, as on a tablet. */
  penSeen(): void;
}

/** A pen case kept under `key` in this browser, opening with `start`. */
export function createInkToolStore(key: string, start: InkToolState): InkToolStore {
  let saved: Saved | null = null;
  let current: InkToolState | null = null;
  let seen = false;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  const load = () => (saved ??= read(key));
  const write = () => { try { localStorage.setItem(key, JSON.stringify(load())); } catch { /* Kept for this visit. */ } };
  const store: InkToolStore = {
    get: () => (current ??= startingTool(load().tool, load().quick, start)),
    set(next) {
      current = next;
      load().tool = keptTool(next);
      write();
      emit();
    },
    quick: (kind) => load().quick[kind],
    setQuick(kind, index, hex) {
      if (!HEX_COLOUR.test(hex) || index < 0 || index > 2) return;
      const kept = load();
      kept.quick = { ...kept.quick, [kind]: kept.quick[kind].map((c, i) => (i === index ? hex.toLowerCase() : c)) };
      write();
      emit();
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    penSeen() {
      if (seen) return;
      seen = true;
      store.set({ ...store.get(), penOnly: true });
    },
  };
  return store;
}

/** The pen in hand on a surface, its setter and what to call when a pen is seen. */
export function useInkTool(store: InkToolStore, server: InkToolState): [InkToolState, (next: InkToolState) => void, () => void] {
  const state = useSyncExternalStore(store.subscribe, store.get, () => server);
  const set = useCallback((next: InkToolState) => store.set(next), [store]);
  const onPenSeen = useCallback(() => store.penSeen(), [store]);
  return [state, set, onPenSeen];
}

/** The three colours a surface keeps on its toolbar for a pen or a highlighter. */
export const useStoreColours = (store: InkToolStore, kind: QuickKind) => useSyncExternalStore(store.subscribe, () => store.quick(kind), () => DEFAULT_QUICK[kind]);

// ── Resources ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const readerTools = createInkToolStore("sylf.resources.pens.v1", READER_START);
export const useReaderTool = () => useInkTool(readerTools, READER_START);
export const useQuickColours = (kind: QuickKind) => useStoreColours(readerTools, kind);

// ── Notes ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A notebook's pages open with the pen, a PDF in Notes with the highlighter, as in Sylf Native. */
export const NOTE_START: InkToolState = { ...DEFAULT_TOOL };
export const notePageTools = createInkToolStore("sylf.notes.pens.page.v1", NOTE_START);
export const notePdfTools = createInkToolStore("sylf.notes.pens.pdf.v1", READER_START);
