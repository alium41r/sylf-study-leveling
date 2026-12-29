"use client";
// The Notes bar: one calm, scannable row above the pages. Back, an inline-editable note title, clear Type/Draw (notebook) or
// Select/Draw/Note (PDF) controls, an expanded colour & size popover, undo/redo, a calm non-flickering save mark, then Search,
// Insert, Pages and More.
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, Check, CloudOff, Ellipsis, Hand, Keyboard, LoaderCircle, MessageSquare, MousePointer2, PanelRight, PenLine, Redo2, Search, TextCursorInput,
  TriangleAlert, Undo2, Layers3, Minus, Plus, Trash2, Group,
} from "lucide-react";
import { ImmersiveModeButton } from "@/app/components/ImmersiveModeButton";
import { Icon, InkPicker, TOOLS, type Tool } from "@/app/components/pdf-reader/ReaderToolbar";
import { useStoreColours, type InkToolStore } from "@/app/components/pdf-reader/ink-tool-store";
import { HIGHLIGHTS, INKS, type InkToolState } from "@/lib/notes/reader";
import type { SaveState } from "@/lib/notes/engine";
import type { PdfTool } from "./PdfPageView";
import r from "@/app/components/pdf-reader/Reader.module.css";
import s from "./Workspace.module.css";

export interface MenuItem { key: string; label: string; icon: ReactNode; onSelect(): void; disabled?: boolean; danger?: boolean; divider?: boolean }
export interface SelectionActions { count: number; remove(): void; bigger(): void; smaller(): void; recolor(color: string): void; arrange?: () => void }
export type StorageTone = "saved" | "saving" | "syncing" | "local" | "reconnect" | "error";

const EXTRA_PEN_LIGHT = [...INKS.slice(3), "#111318", "#f8fafc"];
const EXTRA_PEN_DARK = ["#f8fafc", ...INKS.slice(3), "#e8b400"];
const EXTRA_HIGHLIGHT = [...HIGHLIGHTS.slice(3), "#f6a04d", "#c3a2f0", "#b5e36b", "#f37a7a"];

/** Hysteresis constants matching calm-status: fast local saves (< 1s) never flash a spinner. */
const BUSY_SHOW_DELAY_MS = 1000;
const BUSY_MIN_DWELL_MS = 700;

function useCalmSaveDisplay(status: SaveState): { label: string; icon: ReactNode; tone: StorageTone } {
  const isError = status === "failed" || status === "closed";
  const isBusy = status === "saving" || status === "pausing";
  const [shownBusy, setShownBusy] = useState(false);
  const busyShownAt = useRef<number | null>(null);

  useEffect(() => {
    if (isError) {
      busyShownAt.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- immediately clear busy state when an error overrides it
      setShownBusy(false);
      return;
    }
    if (isBusy) {
      if (shownBusy) return;
      const timer = setTimeout(() => {
        busyShownAt.current = Date.now();
        setShownBusy(true);
      }, BUSY_SHOW_DELAY_MS);
      return () => clearTimeout(timer);
    }
    if (!shownBusy) return;
    const elapsed = busyShownAt.current ? Date.now() - busyShownAt.current : BUSY_MIN_DWELL_MS;
    const remaining = Math.max(0, BUSY_MIN_DWELL_MS - elapsed);
    const timer = setTimeout(() => {
      busyShownAt.current = null;
      setShownBusy(false);
    }, remaining);
    return () => clearTimeout(timer);
  }, [isBusy, isError, shownBusy]);

  if (status === "failed") {
    return { label: "Not saved: a recovery copy is available", icon: <TriangleAlert size={15} aria-hidden />, tone: "error" };
  }
  if (status === "closed") {
    return { label: "Locked", icon: <TriangleAlert size={15} aria-hidden />, tone: "error" };
  }
  if (shownBusy) {
    return { label: "Saving…", icon: <LoaderCircle size={15} className={r.spin} aria-hidden />, tone: "saving" };
  }
  return { label: "Saved", icon: <Check size={15} aria-hidden />, tone: "saved" };
}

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

function EditableTitle({ title, locked, onRename }: { title: string; locked?: boolean; onRename?: (next: string) => void }) {
  const [draft, setDraft] = useState(title);
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dirty = useRef(false);
  const prevTitle = useRef(title);
  const pendingCommit = useRef<string | null>(null);

  useEffect(() => {
    if (title !== prevTitle.current) {
      prevTitle.current = title;
      pendingCommit.current = null;
      if (!editing && !dirty.current) setDraft(title);
      return;
    }
    if (!editing && !dirty.current && pendingCommit.current === null) {
      setDraft(title);
    }
  }, [title, editing]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (locked || !onRename) {
    return <h1 className={s.title} title={title}>{title}</h1>;
  }

  const commitNow = (value: string) => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const trimmed = value.trim().slice(0, 500) || "Untitled note";
    setDraft(trimmed);
    if (trimmed !== title) {
      pendingCommit.current = trimmed;
      onRename(trimmed);
    }
  };

  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <input
        ref={inputRef}
        type="text"
        className={s.titleInput}
        value={draft}
        maxLength={500}
        aria-label="Note title"
        title="Click to rename note"
        placeholder="Untitled note"
        onFocus={(e) => {
          setEditing(true);
          if (draft === "Untitled note") e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          dirty.current = true;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            if (!dirty.current) return;
            dirty.current = false;
            const trimmed = next.trim().slice(0, 500) || "Untitled note";
            if (trimmed !== title) {
              pendingCommit.current = trimmed;
              onRename(trimmed);
            }
          }, 500);
        }}
        onBlur={(e) => {
          setEditing(false);
          commitNow(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitNow(e.currentTarget.value);
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            clearTimeout(timer.current);
            dirty.current = false;
            pendingCommit.current = null;
            setDraft(title);
            setEditing(false);
            e.currentTarget.blur();
          }
        }}
      />
    </>
  );
}

interface Props {
  title: string;
  onRename?(next: string): void;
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
  /** True when writing on a dark paper surface so white ink is offered up front. */
  darkPaper?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo(): void;
  onRedo(): void;
  status: SaveState;
  storageLabel?: string;
  storageTone?: StorageTone;
  onOpenStorage?: () => void;
  selection: SelectionActions | null;
  pages: { open: boolean; toggle(): void };
  onSearch?: () => void;
  insert?: MenuItem[];
  more: MenuItem[];
  locked?: boolean;
}

export default function NotesToolbar(p: Props) {
  const penColours = useStoreColours(p.store, "pen"), highlightColours = useStoreColours(p.store, "highlighter");
  const extraPen = p.darkPaper ? EXTRA_PEN_DARK : EXTRA_PEN_LIGHT;
  const allPenColours = [...penColours, ...extraPen];
  const allHighlightColours = [...highlightColours, ...EXTRA_HIGHLIGHT];
  const inking = p.kind === "notebook" ? p.mode === "write" : p.pdfTool === "ink";
  const current = (TOOLS.some((t) => t.value === p.tool.tool) ? p.tool.tool : "pen") as Tool;
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerVisible = pickerOpen && inking && p.tool.tool !== "lasso";
  const pick = (tool: Tool) => {
    // Tapping the already-active pen, highlighter, or eraser toggles its colour/size popover directly.
    if (inking && current === tool && tool !== "lasso") {
      setPickerOpen((open) => !open);
      return;
    }
    setPickerOpen(false);
    // A pen and a highlighter each keep to their own palette family: switching never leaves the highlighter holding navy ink,
    // while preserving any colour the user picked from the expanded palette.
    const family = tool === "pen" ? allPenColours : tool === "highlighter" ? allHighlightColours : null;
    const color = family && !family.some((c) => c.toLowerCase() === p.tool.color.toLowerCase()) ? family[0] : p.tool.color;
    p.onTool({ ...p.tool, tool, color });
    if (p.kind === "notebook" && p.mode !== "write") p.onMode?.("write");
    if (p.kind === "pdf" && p.pdfTool !== "ink") p.onPdfTool?.("ink");
  };
  const quick = p.tool.tool === "highlighter" ? highlightColours : penColours;
  const extra = p.tool.tool === "highlighter" ? EXTRA_HIGHLIGHT : extraPen;
  const localSave = useCalmSaveDisplay(p.status);
  const saveTone: StorageTone = localSave.tone === "error" ? "error" : (p.storageTone ?? localSave.tone);
  const saveLabel = localSave.tone === "error" ? localSave.label : (p.storageLabel ?? localSave.label);
  const saveIcon = saveTone === "error"
    ? <TriangleAlert size={15} aria-hidden />
    : saveTone === "saving" || saveTone === "syncing"
      ? <LoaderCircle size={15} className={r.spin} aria-hidden />
      : saveTone === "reconnect"
        ? <CloudOff size={15} aria-hidden />
        : <Check size={15} aria-hidden />;

  return (
    <header className={`${r.toolbar} ${s.notesBar}`}>
      <Icon label="Back to library" icon={<ArrowLeft size={18} aria-hidden />} onClick={p.onBack} />
      <EditableTitle title={p.title} locked={p.locked} onRename={p.onRename} />

      <div className={`${r.center} ${s.barCenter}`} role="toolbar" aria-label={p.kind === "pdf" ? "Reading and writing tools" : "Writing tools"}>
        {p.kind === "notebook" ? (
          <div className={s.modeSwitch} role="radiogroup" aria-label="Type or write">
            <button
              type="button"
              className={s.modeButton}
              role="radio"
              aria-checked={p.mode === "type"}
              aria-label="Type"
              title="Type text"
              disabled={p.locked}
              onClick={() => p.onMode?.("type")}
            >
              <Keyboard size={15} aria-hidden />
              <span>Type</span>
            </button>
            <button
              type="button"
              className={s.modeButton}
              role="radio"
              aria-checked={p.mode === "write"}
              aria-label="Write"
              title="Draw and handwrite"
              disabled={p.locked}
              onClick={() => p.onMode?.("write")}
            >
              <PenLine size={15} aria-hidden />
              <span>Draw</span>
            </button>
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
              {TOOLS.map((t) => (
                <Icon
                  key={t.value}
                  label={t.label}
                  icon={t.icon}
                  pressed={inking && current === t.value}
                  data-ink-tool-trigger={t.value !== "lasso" ? "true" : undefined}
                  onClick={() => pick(t.value)}
                  disabled={p.locked}
                />
              ))}
            </div>
            {inking && p.tool.tool !== "lasso" ? (
              <InkPicker
                tool={p.tool}
                onTool={p.onTool}
                quick={quick}
                extraColours={extra}
                open={pickerVisible}
                onOpenChange={setPickerOpen}
              />
            ) : null}
            {/* Fingers move the page and only a pen writes: on by itself once a pen is seen, as on a tablet. */}
            {inking ? <Icon data-simple-hide label={p.tool.penOnly ? "Fingers scroll (pen only)" : "Fingers draw"} icon={<Hand size={17} aria-hidden />} pressed={p.tool.penOnly} onClick={() => p.onTool({ ...p.tool, penOnly: !p.tool.penOnly })} /> : null}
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

      <div className={s.barRight}>
        {p.onOpenStorage ? (
          <button
            type="button"
            className={`${r.status} ${s.statusButton}`}
            data-status={saveTone}
            aria-label={saveLabel}
            title={saveLabel}
            onClick={p.onOpenStorage}
          >
            {saveIcon}
          </button>
        ) : (
          <span className={r.status} data-status={saveTone} role="status" aria-label={saveLabel} title={saveLabel}>
            {saveIcon}
          </span>
        )}
        {p.onSearch ? <Icon data-simple-hide label="Search (Ctrl/⌘ F)" icon={<Search size={17} aria-hidden />} onClick={p.onSearch} /> : null}
        {p.insert?.length ? <span data-simple-hide style={{ display: "contents" }}><IconMenu label="Insert" icon={<Plus size={18} aria-hidden />} items={p.insert} /></span> : null}
        <Icon label="Pages" icon={p.pages.open ? <PanelRight size={17} aria-hidden /> : <Layers3 size={17} aria-hidden />} pressed={p.pages.open} onClick={p.pages.toggle} />
        <IconMenu label="More" icon={<Ellipsis size={18} aria-hidden />} items={p.more} />
        <span className={r.fullscreen}><ImmersiveModeButton variant="chat-header" /></span>
      </div>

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
