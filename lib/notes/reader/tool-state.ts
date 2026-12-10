// The pen in hand and how it writes: the tool state every ink surface receives, the one brush rule for live and finished strokes,
// the palettes, and how kept settings are read back safely. Shared by the web's Resources reader and Sylf Native (through
// @sylf/shared); each keeps its own store. Moved here from native/apps/sylf/src/spaces/workspace/notes/ink/.
import type { InkBrush } from "../ink";
import { brushFor, type InkTool, type LineStyle, type ShapeKind } from "./ink-scene";

export type Nib = NonNullable<InkBrush["nib"]>;
export interface InkCamera { x: number; y: number; zoom: number }
export interface InkToolState {
  tool: InkTool; color: string; width: number; shape: ShapeKind; eraser: "stroke" | "precise"; penOnly: boolean;
  /** The pen's kind, as sylf-ink/1 names it. */
  nib: Nib;
  /** Off: every stroke is the same width whatever the pen presses. */
  pressure: boolean;
  lineStyle: LineStyle;
  /** A nearly straight stroke becomes a straight line. */
  straighten: boolean;
  /** Holding the pen's side button erases. Off for a hand that presses it by accident. */
  buttonErases: boolean;
  /** The eraser's radius in page units, its own and not the pen's. */
  eraserSize: number;
}
export const DEFAULT_TOOL: InkToolState = { tool: "pen", color: "#1f2a44", width: 2.6, shape: "rectangle", eraser: "stroke", penOnly: false, nib: "ballpoint", pressure: true, lineStyle: "solid", straighten: false, buttonErases: true, eraserSize: 8 };
export const WIDTH_RANGE = { min: 0.6, max: 8, step: 0.2 } as const;
export const ERASER_RANGE = { min: 4, max: 40, step: 1 } as const;
/** Three sizes kept on the toolbar: a fine line, the everyday one and a bold one. */
export const QUICK_WIDTHS = [1.4, 2.6, 4.6] as const;
export const QUICK_ERASERS = [8, 16, 28] as const;

/** The brush a stroke is written with: one rule for the live stroke and the finished one, on every surface. */
export function brushOf(tool: InkToolState, input: InkBrush["input"]): InkBrush {
  const kind = tool.tool === "highlighter" ? "highlighter" : tool.tool === "shape" ? "shape" : "pen";
  return brushFor(kind, { color: tool.color, width: kind === "highlighter" ? Math.max(8, tool.width * 4) : tool.width, input, shape: tool.shape, nib: kind === "pen" ? tool.nib : undefined, pressure: tool.pressure, lineStyle: tool.lineStyle, straighten: tool.straighten });
}

/** The eraser's radius in page units. */
export const eraserRadius = (tool: InkToolState) => Math.max(ERASER_RANGE.min, Math.min(ERASER_RANGE.max, tool.eraserSize));

// ── Palettes ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The colours a pen and a highlighter offer, in sets of eight, and the set of colours you mixed yourself. The first set of each is
// what the toolbar shows.
export const INKS = ["#1f2a44", "#345bc6", "#c8423b", "#2f8f5b", "#7a4fd0", "#555b63"];
export const HIGHLIGHTS = ["#e4b930", "#7ed3a3", "#f29bc1", "#8ec5ff"];

export interface InkPage { label: string; inks: string[] }
const PEN_PAGES: InkPage[] = [
  { label: "Ink", inks: [...INKS, "#111318", "#8a5a2b"] },
  { label: "Bright", inks: ["#e53935", "#f4801f", "#e8b400", "#3a9d3a", "#0097a7", "#1e63d6", "#8e3ad1", "#d6337a"] },
  { label: "Soft", inks: ["#e88a8a", "#f2b07a", "#d9c46a", "#8fc79a", "#7cc4cc", "#8fa8e8", "#b79ae0", "#e39ac0"] },
];
const HIGHLIGHT_PAGES: InkPage[] = [
  { label: "Highlight", inks: [...HIGHLIGHTS, "#f6a04d", "#c3a2f0", "#b5e36b", "#f37a7a"] },
];

/** The sets for a tool, with yours last when you have mixed any. */
export function inkPages(tool: "pen" | "highlighter", custom: readonly string[]): InkPage[] {
  const pages = tool === "pen" ? PEN_PAGES : HIGHLIGHT_PAGES;
  return custom.length ? [...pages, { label: "Yours", inks: [...custom] }] : pages;
}

/** Keeps a mixed colour with yours, unless a set already has it. */
export function addPaletteInk(hex: string, pages: readonly InkPage[], add: (hex: string) => void) {
  if (!pages.some((page) => page.label !== "Yours" && page.inks.includes(hex.toLowerCase()))) add(hex);
}

// ── Kept settings ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const oneOf = <T extends string>(values: readonly T[]) => (v: unknown): v is T => typeof v === "string" && (values as readonly string[]).includes(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
/** What is kept, and what a kept value must look like to be used: a store from another build never breaks the pen. */
export const KEPT_TOOL_FIELDS: { [K in keyof InkToolState]?: (v: unknown) => boolean } = {
  color: (v) => typeof v === "string" && HEX_COLOUR.test(v),
  width: (v) => typeof v === "number" && v >= WIDTH_RANGE.min && v <= WIDTH_RANGE.max,
  shape: oneOf(["line", "rectangle", "ellipse"]),
  eraser: oneOf(["stroke", "precise"]),
  nib: oneOf(["ballpoint", "fountain", "brush", "pencil", "fineliner"]),
  pressure: bool,
  lineStyle: oneOf(["solid", "dashed", "dotted"]),
  straighten: bool,
  buttonErases: bool,
  eraserSize: (v) => typeof v === "number" && v >= ERASER_RANGE.min && v <= ERASER_RANGE.max,
};

/** A surface's starting tool with what was kept for it laid over, field by field. */
export function restoreTool(initial: InkToolState, kept: Partial<InkToolState> | undefined): InkToolState {
  const next = { ...initial } as Record<string, unknown>;
  for (const [field, valid] of Object.entries(KEPT_TOOL_FIELDS)) {
    const value = (kept as Record<string, unknown> | undefined)?.[field];
    if (value !== undefined && valid?.(value)) next[field] = value;
  }
  return next as unknown as InkToolState;
}
/** The fields of a tool worth keeping between runs; which tool is in hand is not one of them. */
export const keptTool = (tool: InkToolState) => Object.fromEntries(Object.keys(KEPT_TOOL_FIELDS).map((field) => [field, tool[field as keyof InkToolState]])) as Partial<InkToolState>;
