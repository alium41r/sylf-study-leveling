"use client";
// The pen you picked stays picked across Resources documents, kept in this browser like Sylf Native's pen case. Settings are read
// back through the shared rules (lib/notes/reader/tool-state), so a store from another build never breaks the pen. Which tool is in
// hand is for this visit only. The first pen stroke makes fingers scroll, as people expect on a tablet; the toolbar turns it back.
import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_TOOL, HEX_COLOUR, HIGHLIGHTS, INKS, keptTool, restoreTool, type InkToolState } from "@/lib/notes/reader";

const KEY = "sylf.resources.pens.v1";
export type QuickKind = "pen" | "highlighter";
interface Saved { tool: Partial<InkToolState>; quick: Record<QuickKind, string[]> }
export const DEFAULT_QUICK: Record<QuickKind, string[]> = { pen: INKS.slice(0, 3), highlighter: HIGHLIGHTS.slice(0, 3) };
/** Resources opens with the highlighter, as Native opens a PDF: most first marks on a paper are highlights. */
export const READER_START: InkToolState = { ...DEFAULT_TOOL, tool: "highlighter", color: HIGHLIGHTS[0] };

/**
 * The tool Resources opens with: the highlighter, with the kept settings laid over. The kept colour is the last one used with any
 * tool, so a pen's navy would otherwise be held by the highlighter; a colour its own set does not offer gives way to the set's first.
 */
export function startingTool(kept: Partial<InkToolState>, quick: Record<QuickKind, string[]> = DEFAULT_QUICK): InkToolState {
  const next = restoreTool(READER_START, kept);
  const family = quick.highlighter;
  return family.some((c) => c.toLowerCase() === next.color.toLowerCase()) ? next : { ...next, color: family[0] };
}

function read(): Saved {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
    const colours = (list: unknown) => (Array.isArray(list) ? list.filter((c): c is string => typeof c === "string" && HEX_COLOUR.test(c)) : []);
    const quick = (kind: QuickKind) => { const kept = colours(parsed.quick?.[kind]); return kept.length === 3 ? kept : DEFAULT_QUICK[kind]; };
    return { tool: parsed.tool && typeof parsed.tool === "object" ? parsed.tool : {}, quick: { pen: quick("pen"), highlighter: quick("highlighter") } };
  } catch {
    return { tool: {}, quick: DEFAULT_QUICK };
  }
}

let saved: Saved | null = null;
let current: InkToolState | null = null;
let penSeen = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const load = () => (saved ??= read());
const write = () => { try { localStorage.setItem(KEY, JSON.stringify(load())); } catch { /* Kept for this visit. */ } };
const tool = () => (current ??= startingTool(load().tool, load().quick));
const SERVER_TOOL = READER_START;
const SERVER_QUICK = DEFAULT_QUICK.pen;

export const readerTools = {
  get: tool,
  set(next: InkToolState) {
    current = next;
    load().tool = keptTool(next);
    write();
    emit();
  },
  quick: (kind: QuickKind) => load().quick[kind],
  setQuick(kind: QuickKind, index: number, hex: string) {
    if (!HEX_COLOUR.test(hex) || index < 0 || index > 2) return;
    const store = load();
    store.quick = { ...store.quick, [kind]: store.quick[kind].map((c, i) => (i === index ? hex.toLowerCase() : c)) };
    write();
    emit();
  },
};

export function useReaderTool(): [InkToolState, (next: InkToolState) => void, () => void] {
  const state = useSyncExternalStore(subscribe, tool, () => SERVER_TOOL);
  const set = useCallback((next: InkToolState) => readerTools.set(next), []);
  const onPenSeen = useCallback(() => {
    if (penSeen) return;
    penSeen = true;
    readerTools.set({ ...tool(), penOnly: true });
  }, []);
  return [state, set, onPenSeen];
}

export const useQuickColours = (kind: QuickKind) => useSyncExternalStore(subscribe, () => readerTools.quick(kind), () => (kind === "pen" ? SERVER_QUICK : DEFAULT_QUICK.highlighter));
