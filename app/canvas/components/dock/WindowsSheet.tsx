"use client";

// Managing many windows at once: every window with its state, focus-and-frame on press, per-window minimize and close, tools to
// open together, and Close all (confirmed). Documents live in their own stores, so closing a window never loses work.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { LAUNCHER_TOOLS, TOOLS, type ToolId } from "@/lib/workspace/tools";
import { MAX_WINDOWS, windowTitle, type WorkspaceState } from "@/lib/workspace/windows";
import type { WorkspaceModel } from "@/lib/workspace/model";
import { Icon, IconButton, Plane, Text, TOOL_ICONS } from "../ui";
import styles from "./dock.module.css";

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function WindowsSheet({ open, onClose, state, model, notify }: {
  open: boolean;
  onClose(): void;
  state: WorkspaceState;
  model: WorkspaceModel;
  notify(message: string): void;
}) {
  const [tools, setTools] = useState<ToolId[]>([]);
  const [confirming, setConfirming] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) { setTools([]); setConfirming(false); }
  }

  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => { returnTo.current?.focus?.(); };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const room = MAX_WINDOWS - state.windows.length;
  const toggle = (tool: ToolId) => setTools((list) => (list.includes(tool) ? list.filter((item) => item !== tool) : [...list, tool]));
  const openChosen = () => {
    const opened = tools.slice(0, Math.max(0, room)).filter((tool) => model.open(tool)).length;
    if (opened < tools.length) notify("The Workspace is full. Some tools did not open.");
    onClose();
  };
  const show = (id: string, minimized: boolean) => {
    if (minimized) model.restore(id); else model.focus(id);
    model.frameWindow(id);
    onClose();
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.stopPropagation(); if (confirming) setConfirming(false); else onClose(); return; }
    if (event.key !== "Tab") return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return createPortal(
    <div className={styles.scrim} onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <Plane ref={panel as never} level="float" radius="xl" role="dialog" aria-modal="true" aria-label="Windows" className={styles.sheet} onKeyDown={keys} data-testid="workspace-windows">
        <header className={styles.sheetHead}>
          <Text variant="heading" tone="ink">Windows</Text>
          <IconButton icon="close" size="small" bare label="Close" onClick={onClose} />
        </header>
        <div className={styles.sheetBody}>
          <section aria-labelledby="ws-open-together">
            <Text variant="label" tone="faint" id="ws-open-together" className={styles.menuHeading}>Open together</Text>
            <div className={styles.toolGrid}>
              {LAUNCHER_TOOLS.map((tool) => (
                <button key={tool} type="button" aria-pressed={tools.includes(tool)} className={styles.toolChoice} onClick={() => toggle(tool)}>
                  <Icon name={TOOL_ICONS[tool]} size={20} />
                  <Text variant="caption" tone={tools.includes(tool) ? "ink" : "soft"}>{TOOLS[tool].label}</Text>
                </button>
              ))}
            </div>
            {tools.length ? <button type="button" className={styles.pillButton} data-testid="windows-open" onClick={openChosen}>Open {tools.length}</button> : null}
          </section>
          <section aria-labelledby="ws-on-canvas">
            <Text variant="label" tone="faint" id="ws-on-canvas" className={styles.menuHeading}>On the canvas</Text>
            {state.windows.length ? (
              <ul className={styles.windowList}>
                {state.windows.map((window) => {
                  const title = windowTitle(state, window);
                  return (
                    <li key={window.id} className={styles.windowRow} data-focused={window.id === state.focused || undefined}>
                      <button type="button" className={styles.windowMain} data-testid={`window-${window.id}`} onClick={() => show(window.id, window.minimized)}>
                        <Icon name={TOOL_ICONS[window.tool]} size={18} />
                        <Text variant="small" tone="ink" className={styles.ellipsis}>{title}</Text>
                        {window.minimized ? <Text variant="caption" tone="faint">Minimized</Text> : null}
                      </button>
                      {window.minimized ? null : <IconButton icon="minus" size="small" bare label={`Minimize ${title}`} onClick={() => model.minimize(window.id)} />}
                      <IconButton icon="close" size="small" bare label={`Close ${title}`} data-testid={`close-${window.id}`} onClick={() => model.close(window.id)} />
                    </li>
                  );
                })}
              </ul>
            ) : <Text variant="small" tone="faint">No windows open.</Text>}
          </section>
        </div>
        {state.windows.length ? (
          <footer className={styles.sheetFoot}>
            {confirming ? (
              <div className={styles.confirm} role="alertdialog" aria-label="Close all windows?">
                <Text variant="small" tone="soft">Every window closes. Your notes, PDFs and boards are kept, and saved layouts stay.</Text>
                <div className={styles.confirmActions}>
                  <button type="button" className={styles.pillButton} onClick={() => setConfirming(false)}>Cancel</button>
                  <button type="button" className={`${styles.pillButton} ${styles.critical}`} data-testid="windows-confirm-clear" onClick={() => { model.clear(); onClose(); notify("Workspace cleared"); }}>Close all</button>
                </div>
              </div>
            ) : (
              <button type="button" className={`${styles.pillButton} ${styles.critical}`} data-testid="windows-close-all" onClick={() => setConfirming(true)}>Close all</button>
            )}
          </footer>
        ) : null}
      </Plane>
    </div>,
    document.body,
  );
}
