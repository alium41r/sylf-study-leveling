"use client";
// The reader's one bar, kept to what students use: Read or Write, the four tools, three colours and three sizes, undo and redo,
// the page and the zoom. Built from the Aloft kit, so every theme, shape and colour the student chose applies.
import { useState } from "react";
import { ArrowLeft, Eraser, Hand, Highlighter, Lasso, Minus, PenLine, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { IconButton, Segmented } from "@/app/components/aloft/ui";
import { ERASER_RANGE, QUICK_ERASERS, QUICK_WIDTHS, type InkToolState } from "@/lib/notes/reader";
import { useQuickColours } from "./ink-tool-store";
import type { SyncStatus } from "./annotation-sync";
import type { ReaderMode } from "./InkCanvas";
import s from "./Reader.module.css";

type Tool = "pen" | "highlighter" | "eraser" | "lasso";
const TOOLS: { value: Tool; label: string; icon: React.ReactNode }[] = [
  { value: "pen", label: "Pen", icon: <PenLine size={18} aria-hidden /> },
  { value: "highlighter", label: "Highlighter", icon: <Highlighter size={18} aria-hidden /> },
  { value: "eraser", label: "Eraser", icon: <Eraser size={18} aria-hidden /> },
  { value: "lasso", label: "Select", icon: <Lasso size={18} aria-hidden /> },
];
const STATUS: Record<SyncStatus, string> = { loading: "Loading ink…", saved: "Saved", saving: "Saving…", offline: "Saved on this device", error: "Not saved" };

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
  page: number;
  pages: number;
  onPage(index: number): void;
  zoom: number;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFit?: () => void;
  status: SyncStatus;
  selection: ToolbarSelection | null;
}

/** The page number, typed freely and applied on Enter or when the field is left, so it can be cleared and retyped. */
function PageJump({ page, pages, onPage }: { page: number; pages: number; onPage(index: number): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number(draft);
    setDraft(null);
    if (draft?.trim() && Number.isInteger(n) && n >= 1 && n <= pages) onPage(n - 1);
  };
  return (
    <label className={s.pageJump}>
      <span className="sr-only">Page</span>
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
      />
      <span aria-hidden>/ {pages}</span>
    </label>
  );
}

export default function ReaderToolbar(p: Props) {
  const inking = p.tool.tool === "pen" || p.tool.tool === "highlighter";
  const current = (TOOLS.some((t) => t.value === p.tool.tool) ? p.tool.tool : "pen") as Tool;
  const penColours = useQuickColours("pen"), highlightColours = useQuickColours("highlighter");
  const pick = (tool: Tool) => {
    // A pen and a highlighter each keep to their own colours: switching never leaves the highlighter holding navy ink.
    const family = tool === "pen" ? penColours : tool === "highlighter" ? highlightColours : null;
    const color = family && !family.some((c) => c.toLowerCase() === p.tool.color.toLowerCase()) ? family[0] : p.tool.color;
    p.onTool({ ...p.tool, tool, color });
    if (p.mode === "read") p.onMode("write");
  };
  const sizes = p.tool.tool === "eraser" ? QUICK_ERASERS : QUICK_WIDTHS;
  const size = p.tool.tool === "eraser" ? p.tool.eraserSize : p.tool.width;
  const status = STATUS[p.status];
  const quick = p.tool.tool === "highlighter" ? highlightColours : penColours;
  return (
    <header className={s.toolbar}>
      <div className={s.group}>
        {p.onClose ? <IconButton label="Back" icon={<ArrowLeft size={18} aria-hidden />} onClick={p.onClose} /> : null}
        <h1 className={s.title} title={p.title}>{p.title}</h1>
      </div>

      <div className={s.group} role="toolbar" aria-label="Writing tools">
        <Segmented label="Mode" value={p.mode} onChange={p.onMode} options={[
          { value: "read", label: "Read", icon: <Hand size={16} aria-hidden /> },
          { value: "write", label: "Write", icon: <PenLine size={16} aria-hidden /> },
        ]} />
        {p.mode === "write" ? (
          <>
            <div className={s.tools} role="group" aria-label="Tool">
              {TOOLS.map((t) => (
                <button key={t.value} type="button" aria-pressed={current === t.value} aria-label={t.label} title={t.label} className={s.tool} onClick={() => pick(t.value)}>{t.icon}</button>
              ))}
            </div>
            {inking ? (
              <div className={s.swatches} role="group" aria-label="Colour">
                {quick.map((colour) => (
                  <button key={colour} type="button" aria-pressed={p.tool.color.toLowerCase() === colour.toLowerCase()} aria-label={`Colour ${colour}`} className={s.swatch} style={{ "--swatch": colour } as React.CSSProperties} onClick={() => p.onTool({ ...p.tool, color: colour })} />
                ))}
              </div>
            ) : null}
            {p.tool.tool !== "lasso" ? (
              <div className={s.sizes} role="group" aria-label={p.tool.tool === "eraser" ? "Eraser size" : "Line width"}>
                {sizes.map((value, i) => (
                  <button key={value} type="button" aria-pressed={Math.abs(size - value) < 0.01} aria-label={["Fine", "Medium", "Broad"][i]} title={["Fine", "Medium", "Broad"][i]} className={s.size}
                    onClick={() => p.onTool(p.tool.tool === "eraser" ? { ...p.tool, eraserSize: Math.max(ERASER_RANGE.min, value) } : { ...p.tool, width: value })}>
                    <span style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
                  </button>
                ))}
              </div>
            ) : null}
            {p.tool.tool === "eraser" ? (
              <Segmented label="Eraser" value={p.tool.eraser} onChange={(eraser) => p.onTool({ ...p.tool, eraser })} options={[{ value: "stroke", label: "Stroke" }, { value: "precise", label: "Precise" }]} />
            ) : null}
          </>
        ) : null}
        <IconButton label="Undo" icon={<Undo2 size={18} aria-hidden />} onClick={p.onUndo} disabled={!p.canUndo} />
        <IconButton label="Redo" icon={<Redo2 size={18} aria-hidden />} onClick={p.onRedo} disabled={!p.canRedo} />
      </div>

      <div className={s.group}>
        <span className={s.status} data-status={p.status} aria-live="polite">{status}</span>
        {p.pages ? (
          <PageJump page={p.page} pages={p.pages} onPage={p.onPage} />
        ) : null}
        <IconButton label="Zoom out" icon={<Minus size={18} aria-hidden />} onClick={p.onZoomOut} disabled={!p.onZoomOut} />
        <button type="button" className={s.zoom} onClick={p.onFit} disabled={!p.onFit} title="Fit width">{Math.round(p.zoom * 100)}%</button>
        <IconButton label="Zoom in" icon={<Plus size={18} aria-hidden />} onClick={p.onZoomIn} disabled={!p.onZoomIn} />
      </div>

      {p.selection ? (
        <div className={s.selection} role="toolbar" aria-label={`${p.selection.count} selected`}>
          <span>{p.selection.count} selected</span>
          <IconButton label="Smaller" icon={<Minus size={16} aria-hidden />} onClick={p.selection.smaller} />
          <IconButton label="Bigger" icon={<Plus size={16} aria-hidden />} onClick={p.selection.bigger} />
          {quick.map((colour) => (
            <button key={colour} type="button" aria-label={`Recolour ${colour}`} className={s.swatch} style={{ "--swatch": colour } as React.CSSProperties} onClick={() => p.selection?.recolor(colour)} />
          ))}
          <IconButton label="Delete" icon={<Trash2 size={16} aria-hidden />} onClick={p.selection.remove} />
        </div>
      ) : null}
    </header>
  );
}

