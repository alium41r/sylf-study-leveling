"use client";

// A large view of one block (a diagram or a graph), over the page. Rendered into document.body so a transformed window (the Focus tools) cannot
// trap it, modal for assistive technology, closed by Escape, the close button or a click on the backdrop, with Tab kept inside it and focus
// given back to whatever opened it.
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import styles from "./Rich.module.css";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

export function RichDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCloseRef.current(); return; }
      if (event.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.offsetParent !== null || item === document.activeElement);
      if (!items.length) return;
      const first = items[0]!, last = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(<div className={styles.overlay} onPointerDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={panel} className={styles.dialog} role="dialog" aria-modal="true" aria-label={title}>
      <div className={styles.dialogHeader}>
        <h2 className={styles.dialogTitle}>{title}</h2>
        <button ref={close} type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Close" title="Close (Esc)" onClick={onClose}><X size={17} /></button>
      </div>
      <div className={styles.dialogBody}>{children}</div>
    </div>
  </div>, document.body);
}
