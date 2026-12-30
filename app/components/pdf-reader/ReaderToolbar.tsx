"use client";
// The reader's controls, kept out of the page's way. One slim row of icons above the pages: back, the hand (read), the four
// tools, one dot that opens colour and size, undo, redo, a quiet save mark and fullscreen. The page number and zoom float small in the
// corner of the pages (ReaderDock). Every label lives in aria-label and title, not on screen. Built from Aloft tokens, so
// every theme, shape and colour the student chose applies.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useShownZoom, type ZoomPreview } from "./paged-view";
import {
  ArrowLeft, Check, CloudOff, Crosshair, Eraser, Hand, Highlighter, Lasso, LoaderCircle, Minus, PenLine, Plus, Redo2, Spline, Trash2,
  TriangleAlert, Undo2,
} from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { ERASER_RANGE, QUICK_ERASERS, QUICK_WIDTHS, type InkToolState } from "@/lib/notes/reader";
import { useQuickColours } from "./ink-tool-store";
import type { SyncStatus } from "./annotation-sync";
import type { ReaderMode } from "./InkCanvas";
import s from "./Reader.module.css";

export type Tool = "pen" | "highlighter" | "eraser" | "lasso";
export const TOOLS: { value: Tool; label: string; icon: React.ReactNode }[] = [
  { value: "pen", label: "Pen", icon: <PenLine size={17} aria-hidden /> },
  { value: "highlighter", label: "Highlighter", icon: <Highlighter size={17} aria-hidden /> },
  { value: "eraser", label: "Eraser", icon: <Eraser size={17} aria-hidden /> },
  { value: "lasso", label: "Select", icon: <Lasso size={17} aria-hidden /> },
];
export const STATUS: Record<SyncStatus, { label: string; icon: React.ReactNode }> = {
  loading: { label: "Loading ink", icon: <LoaderCircle size={15} className={s.spin} aria-hidden /> },
  saved: { label: "Saved", icon: <Check size={15} aria-hidden /> },
  saving: { label: "Saving", icon: <LoaderCircle size={15} className={s.spin} aria-hidden /> },
  offline: { label: "Saved on this device", icon: <CloudOff size={15} aria-hidden /> },
  error: { label: "Not saved", icon: <TriangleAlert size={15} aria-hidden /> },
};
const SIZE_NAMES = ["Fine", "Medium", "Broad"];

export interface ToolbarSelection { count: number; remove(): void; bigger(): void; smaller(): void; recolor(color: string): void }
interface Props {
  title: string;
  onClose?: () => void;
  tool: InkToolState;
  onTool(next: InkToolState): void;
  mode: ReaderMode;
  onMode(mode: ReaderMode): void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  status: SyncStatus;
  selection: ToolbarSelection | null;
  /** No fullscreen button: the reader sits in a small window. */
  compact?: boolean;
  extra?: React.ReactNode;
}

export function Icon({ label, icon, pressed, ...rest }: { label: string; icon: React.ReactNode; pressed?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} aria-pressed={pressed} className={s.tool} {...rest}>{icon}</button>;
}

/** The dot showing the colour and size in hand; it opens the choices for the current tool. */
export function InkPicker({
  tool,
  onTool,
  quick,
  extraColours,
  open: controlledOpen,
  onOpenChange,
}: {
  tool: InkToolState;
  onTool(next: InkToolState): void;
  quick: readonly string[];
  extraColours?: readonly string[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(open) : next;
    if (controlledOpen === undefined) setUncontrolledOpen(resolved);
    onOpenChange?.(resolved);
  }, [controlledOpen, onOpenChange, open]);

  const root = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = root.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popWidth = popoverRef.current?.offsetWidth ?? 172;
    const margin = 8;
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.min(
      Math.max(centerX, margin + popWidth / 2),
      Math.max(margin + popWidth / 2, window.innerWidth - margin - popWidth / 2),
    );
    setCoords({ top: Math.round(rect.bottom + 8), left: Math.round(clampedLeft) });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear stale portal coordinates when popover closes
      setCoords(null);
      return;
    }
    updatePosition();
    const raf = requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition, tool.tool]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (root.current?.contains(target) || popoverRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-ink-tool-trigger]")) return;
      setOpen(false);
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open, setOpen]);

  const eraser = tool.tool === "eraser";
  const inking = tool.tool === "pen" || tool.tool === "highlighter" || tool.tool === "shape";
  const sizes = eraser ? QUICK_ERASERS : QUICK_WIDTHS;
  const size = eraser ? tool.eraserSize : tool.width;
  const step = Math.max(0, sizes.findIndex((v) => Math.abs(size - v) < 0.01));
  const label = eraser ? "Eraser size" : "Colour and width";
  const colours = extraColours?.length
    ? [...quick, ...extraColours.filter((c) => !quick.some((q) => q.toLowerCase() === c.toLowerCase()))]
    : quick;

  const popover = open ? (
    <div
      ref={popoverRef}
      className={`${s.picker} ${s.pickerPortal}`}
      role="group"
      aria-label={label}
      style={coords ? { top: coords.top, left: coords.left } : { visibility: "hidden" }}
    >
      {inking ? (
        <div className={s.swatchGrid}>
          {colours.map((colour) => (
            <button key={colour} type="button" aria-pressed={tool.color.toLowerCase() === colour.toLowerCase()} aria-label={`Colour ${colour}`} title={colour} className={s.swatch} style={{ "--swatch": colour } as React.CSSProperties} onClick={() => onTool({ ...tool, color: colour })} />
          ))}
        </div>
      ) : null}
      <div className={s.row}>
        {sizes.map((value, i) => (
          <button key={value} type="button" aria-pressed={Math.abs(size - value) < 0.01} aria-label={SIZE_NAMES[i]} title={SIZE_NAMES[i]} className={s.size}
            onClick={() => onTool(eraser ? { ...tool, eraserSize: Math.max(ERASER_RANGE.min, value) } : { ...tool, width: value })}>
            <span style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
          </button>
        ))}
      </div>
      {eraser ? (
        <div className={s.row}>
          <Icon label="Whole strokes" icon={<Spline size={17} aria-hidden />} pressed={tool.eraser === "stroke"} onClick={() => onTool({ ...tool, eraser: "stroke" })} />
          <Icon label="Precise" icon={<Crosshair size={17} aria-hidden />} pressed={tool.eraser === "precise"} onClick={() => onTool({ ...tool, eraser: "precise" })} />
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div ref={root} className={s.pickerRoot}>
      <button type="button" className={s.tool} aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className={s.inkDot} style={{ "--swatch": inking ? tool.color : "currentColor", "--dot": `${6 + step * 4}px` } as React.CSSProperties} />
      </button>
      {popover && typeof document !== "undefined" ? createPortal(popover, document.body) : popover}
    </div>
  );
}

export default function ReaderToolbar(p: Props) {
  const current = (TOOLS.some((t) => t.value === p.tool.tool) ? p.tool.tool : "pen") as Tool;
  const penColours = useQuickColours("pen"), highlightColours = useQuickColours("highlighter");
  const pick = (tool: Tool) => {
    // A pen and a highlighter each keep to their own colours: switching never leaves the highlighter holding navy ink.
    const family = tool === "pen" ? penColours : tool === "highlighter" ? highlightColours : null;
    const color = family && !family.some((c) => c.toLowerCase() === p.tool.color.toLowerCase()) ? family[0] : p.tool.color;
    p.onTool({ ...p.tool, tool, color });
    if (p.mode === "read") p.onMode("write");
  };
  const quick = p.tool.tool === "highlighter" ? highlightColours : penColours;
  const status = STATUS[p.status];
  return (
    <header className={s.toolbar}>
      <h1 className="sr-only">{p.title}</h1>
      {p.onClose ? <Icon label="Back" icon={<ArrowLeft size={18} aria-hidden />} onClick={p.onClose} /> : null}

      <div className={s.center} role="toolbar" aria-label="Writing tools">
        {/* Read is the hand: fingers and the mouse move the page. Picking any tool goes back to writing. */}
        <Icon label="Read" icon={<Hand size={17} aria-hidden />} pressed={p.mode === "read"} onClick={() => p.onMode(p.mode === "read" ? "write" : "read")} />
        <div className={s.tools} role="group" aria-label="Tool">
          {TOOLS.map((t) => <Icon key={t.value} label={t.label} icon={t.icon} pressed={p.mode === "write" && current === t.value} onClick={() => pick(t.value)} />)}
        </div>
        {p.mode === "write" && p.tool.tool !== "lasso" ? <InkPicker tool={p.tool} onTool={p.onTool} quick={quick} /> : null}
        <span className={s.divider} aria-hidden />
        <Icon label="Undo" icon={<Undo2 size={17} aria-hidden />} onClick={p.onUndo} disabled={!p.canUndo} />
        <Icon label="Redo" icon={<Redo2 size={17} aria-hidden />} onClick={p.onRedo} disabled={!p.canRedo} />
      </div>

      <span className={s.status} data-status={p.status} role="status" aria-label={status.label} title={status.label}>{status.icon}</span>
      {/* The app's fullscreen button, here in the bar; the floating one hides while a reader is open (Reader). Phones keep
          theirs in the app's own top bar. */}
      {p.extra}
      {p.compact ? null : <span className={s.fullscreen}><ImmersiveModeButton variant="chat-header" /></span>}

      {p.selection ? (
        <div className={s.selection} role="toolbar" aria-label={`${p.selection.count} selected`}>
          <span className={s.count} aria-hidden>{p.selection.count}</span>
          <Icon label="Smaller" icon={<Minus size={16} aria-hidden />} onClick={p.selection.smaller} />
          <Icon label="Bigger" icon={<Plus size={16} aria-hidden />} onClick={p.selection.bigger} />
          {quick.map((colour) => (
            <button key={colour} type="button" aria-label={`Recolour ${colour}`} title={colour} className={s.swatch} style={{ "--swatch": colour } as React.CSSProperties} onClick={() => p.selection?.recolor(colour)} />
          ))}
          <Icon label="Delete" icon={<Trash2 size={16} aria-hidden />} onClick={p.selection.remove} />
        </div>
      ) : null}
    </header>
  );
}

/** The page number, typed freely and applied on Enter or when the field is left, so it can be cleared and retyped. */
export function PageJump({ page, pages, onPage }: { page: number; pages: number; onPage(index: number): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number(draft);
    setDraft(null);
    if (draft?.trim() && Number.isInteger(n) && n >= 1 && n <= pages) onPage(n - 1);
  };
  return (
    <label className={s.pageJump} title="Go to page">
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={draft ?? String(page + 1)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 4))}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } else if (e.key === "Escape") setDraft(null); }}
        aria-label={`Page, of ${pages}`}
        style={{ width: `${Math.max(1, String(pages).length) + 1}ch` }}
      />
      <span aria-hidden>/{pages}</span>
    </label>
  );
}

/** Page and zoom, floating small in the corner of the pages. Pinch and Ctrl/⌘ + wheel zoom too. */
export function ReaderDock({ page, pages, onPage, zoom: laidOut, zoomPreview, onZoomIn, onZoomOut, onFit }: {
  page: number;
  pages: number;
  onPage(index: number): void;
  zoom: number;
  /** A pinch in progress: the label follows the fingers. */
  zoomPreview?: ZoomPreview;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFit?: () => void;
}) {
  const zoom = useShownZoom(laidOut, zoomPreview);
  return (
    <div className={s.dock} role="toolbar" aria-label="Page and zoom">
      {pages ? <PageJump page={page} pages={pages} onPage={onPage} /> : null}
      <span className={s.divider} aria-hidden />
      <button type="button" className={s.dockButton} aria-label="Zoom out" title="Zoom out" onClick={onZoomOut} disabled={!onZoomOut}><Minus size={15} aria-hidden /></button>
      <button type="button" className={s.zoom} onClick={onFit} disabled={!onFit} aria-label={`Zoom ${Math.round(zoom * 100)}%, fit width`} title="Fit width">{Math.round(zoom * 100)}%</button>
      <button type="button" className={s.dockButton} aria-label="Zoom in" title="Zoom in" onClick={onZoomIn} disabled={!onZoomIn}><Plus size={15} aria-hidden /></button>
    </div>
  );
}
