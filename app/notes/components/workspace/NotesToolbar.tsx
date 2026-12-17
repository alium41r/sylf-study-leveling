"use client";
// The Notes bar: one slim row of icons above the pages, built from the Resources reader's controls (ReaderToolbar) so the two read
// alike. Back, the document's name (small, and hidden on phones), Type or Write for a notebook (Select, Text and Comment for a
// PDF), the ink tools with one dot for colour and size, undo and redo, a quiet save mark, then Pages and More. Labels live in
// aria-label and title, never on screen; the page and zoom float in the corner (ReaderDock).
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, Check, Ellipsis, Hand, Keyboard, LoaderCircle, MessageSquare, MousePointer2, PanelRight, PenLine, Redo2, Search, TextCursorInput,
  TriangleAlert, Undo2, Layers3, Minus, Plus, Trash2, Group,
} from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { Icon, InkPicker, TOOLS, type Tool } from "@/app/components/pdf-reader/ReaderToolbar";
import { useStoreColours, type InkToolStore } from "@/app/components/pdf-reader/ink-tool-store";
import type { InkToolState } from "@/lib/notes/reader";
import type { SaveState } from "@/lib/notes/engine";
import type { PdfTool } from "./PdfPageView";
import r from "@/app/components/pdf-reader/Reader.module.css";
import s from "./Workspace.module.css";

export interface MenuItem { key: string; label: string; icon: ReactNode; onSelect(): void; disabled?: boolean; danger?: boolean; divider?: boolean }
export interface SelectionActions { count: number; remove(): void; bigger(): void; smaller(): void; recolor(color: string): void; arrange?: () => void }

const SAVE: Record<SaveState, { label: string; icon: ReactNode; tone: string }> = {
  ready: { label: "Saved on this device", icon: <Check size={15} aria-hidden />, tone: "saved" },
  "local-durable": { label: "Saved on this device", icon: <Check size={15} aria-hidden />, tone: "saved" },
  saving: { label: "Saving", icon: <LoaderCircle size={15} className={r.spin} aria-hidden />, tone: "saving" },
  pausing: { label: "Finishing the save", icon: <LoaderCircle size={15} className={r.spin} aria-hidden />, tone: "saving" },
  failed: { label: "Not saved: a recovery copy is available", icon: <TriangleAlert size={15} aria-hidden />, tone: "error" },
  closed: { label: "Locked", icon: <TriangleAlert size={15} aria-hidden />, tone: "error" },
};

/** A small menu from an icon, closed by a press outside it or Escape. */
export function IconMenu({ label, icon, items }: { label: string; icon: ReactNode; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={root} className={s.menuRoot}>
      <Icon label={label} icon={icon} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)} />
      {open ? (
        <div className={s.menu} role="menu" aria-label={label}>
          {items.map((item) => (
            <div key={item.key} style={{ display: "contents" }}>
              {item.divider ? <hr /> : null}
              <button type="button" role="menuitem" disabled={item.disabled} data-danger={item.danger || undefined} onClick={() => { setOpen(false); item.onSelect(); }}>
                {item.icon}<span>{item.label}</span>
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

interface Props {
  title: string;
  onBack(): void;
  kind: "notebook" | "pdf";
  /** A notebook: what the pen and fingers do. */
  mode?: "type" | "write";
  onMode?(mode: "type" | "write"): void;
  /** A PDF: select text, place text or a comment, or ink. */
  pdfTool?: PdfTool;
  onPdfTool?(tool: PdfTool): void;
  tool: InkToolState;
  onTool(next: InkToolState): void;
  store: InkToolStore;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  status: SaveState;
  selection: SelectionActions | null;
  pages: { open: boolean; toggle(): void };
  onSearch?: () => void;
  insert?: MenuItem[];
  more: MenuItem[];
  locked?: boolean;
}

export default function NotesToolbar(p: Props) {
  const penColours = useStoreColours(p.store, "pen"), highlightColours = useStoreColours(p.store, "highlighter");
  const inking = p.kind === "notebook" ? p.mode === "write" : p.pdfTool === "ink";
  const current = (TOOLS.some((t) => t.value === p.tool.tool) ? p.tool.tool : "pen") as Tool;
  const pick = (tool: Tool) => {
    // A pen and a highlighter each keep to their own colours: switching never leaves the highlighter holding navy ink.
    const family = tool === "pen" ? penColours : tool === "highlighter" ? highlightColours : null;
    const color = family && !family.some((c) => c.toLowerCase() === p.tool.color.toLowerCase()) ? family[0] : p.tool.color;
    p.onTool({ ...p.tool, tool, color });
    if (p.kind === "notebook" && p.mode !== "write") p.onMode?.("write");
    if (p.kind === "pdf" && p.pdfTool !== "ink") p.onPdfTool?.("ink");
  };
  const quick = p.tool.tool === "highlighter" ? highlightColours : penColours;
  const save = SAVE[p.status];
  return (
    <header className={r.toolbar}>
      <Icon label="Back to library" icon={<ArrowLeft size={18} aria-hidden />} onClick={p.onBack} />
      <h1 className={s.title} title={p.title}>{p.title}</h1>

      <div className={r.center} role="toolbar" aria-label={p.kind === "pdf" ? "Reading and writing tools" : "Writing tools"}>
        {p.kind === "notebook" ? (
          <div className={s.modeSwitch} role="radiogroup" aria-label="Type or write">
            <Icon label="Type" icon={<Keyboard size={16} aria-hidden />} role="radio" aria-checked={p.mode === "type"} pressed={p.mode === "type"} onClick={() => p.onMode?.("type")} disabled={p.locked} />
            <Icon label="Write" icon={<PenLine size={16} aria-hidden />} role="radio" aria-checked={p.mode === "write"} pressed={p.mode === "write"} onClick={() => p.onMode?.("write")} disabled={p.locked} />
          </div>
        ) : (
          <div className={r.tools} role="group" aria-label="Reading">
            <Icon label="Select text" icon={<MousePointer2 size={17} aria-hidden />} pressed={p.pdfTool === "read"} onClick={() => p.onPdfTool?.("read")} />
            <Icon data-simple-hide label="Text box" icon={<TextCursorInput size={17} aria-hidden />} pressed={p.pdfTool === "text"} onClick={() => p.onPdfTool?.("text")} disabled={p.locked} />
            <Icon data-simple-hide label="Comment" icon={<MessageSquare size={17} aria-hidden />} pressed={p.pdfTool === "comment"} onClick={() => p.onPdfTool?.("comment")} disabled={p.locked} />
          </div>
        )}
        {p.kind === "pdf" || p.mode === "write" ? (
          <>
            <span className={r.divider} aria-hidden />
            <div className={r.tools} role="group" aria-label="Tool">
              {TOOLS.map((t) => <Icon key={t.value} label={t.label} icon={t.icon} pressed={inking && current === t.value} onClick={() => pick(t.value)} disabled={p.locked} />)}
            </div>
            {inking && p.tool.tool !== "lasso" ? <InkPicker tool={p.tool} onTool={p.onTool} quick={quick} /> : null}
            {/* Fingers move the page and only a pen writes: on by itself once a pen is seen, as on a tablet. */}
            {inking ? <Icon data-simple-hide label={p.tool.penOnly ? "Fingers move the page" : "Fingers write"} icon={<Hand size={17} aria-hidden />} pressed={p.tool.penOnly} onClick={() => p.onTool({ ...p.tool, penOnly: !p.tool.penOnly })} /> : null}
          </>
        ) : null}
        {/* Typed text has its own undo in the editor (Ctrl/⌘+Z); these undo the page's ink and PDF marks. */}
        {p.kind === "pdf" || p.mode === "write" ? (
          <>
            <span className={r.divider} aria-hidden />
            <Icon label="Undo" icon={<Undo2 size={17} aria-hidden />} onClick={p.onUndo} disabled={!p.canUndo} />
            <Icon label="Redo" icon={<Redo2 size={17} aria-hidden />} onClick={p.onRedo} disabled={!p.canRedo} />
          </>
        ) : null}
      </div>

      <span className={r.status} data-status={save.tone} role="status" aria-label={save.label} title={save.label}>{save.icon}</span>
      {p.onSearch ? <Icon data-simple-hide label="Search" icon={<Search size={17} aria-hidden />} onClick={p.onSearch} /> : null}
      {p.insert?.length ? <span data-simple-hide style={{ display: "contents" }}><IconMenu label="Insert" icon={<Plus size={18} aria-hidden />} items={p.insert} /></span> : null}
      <Icon label="Pages" icon={p.pages.open ? <PanelRight size={17} aria-hidden /> : <Layers3 size={17} aria-hidden />} pressed={p.pages.open} onClick={p.pages.toggle} />
      <IconMenu label="More" icon={<Ellipsis size={18} aria-hidden />} items={p.more} />
      <span className={r.fullscreen} data-simple-hide><ImmersiveModeButton variant="chat-header" /></span>

      {p.selection ? (
        <div className={r.selection} role="toolbar" aria-label={`${p.selection.count} selected`}>
          <span className={r.count} aria-hidden>{p.selection.count}</span>
          <Icon label="Smaller" icon={<Minus size={16} aria-hidden />} onClick={p.selection.smaller} />
          <Icon label="Bigger" icon={<Plus size={16} aria-hidden />} onClick={p.selection.bigger} />
          {quick.map((colour) => (
            <button key={colour} data-simple-hide type="button" aria-label={`Recolour ${colour}`} title={colour} className={r.swatch} style={{ "--swatch": colour } as React.CSSProperties} onClick={() => p.selection?.recolor(colour)} />
          ))}
          {p.selection.arrange ? <Icon data-simple-hide label="Arrange" icon={<Group size={16} aria-hidden />} onClick={p.selection.arrange} /> : null}
          <Icon label="Delete" icon={<Trash2 size={16} aria-hidden />} onClick={p.selection.remove} />
        </div>
      ) : null}
    </header>
  );
}
