"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { useEscape } from "./escape";
import { Tool } from "./Tool";
import styles from "./kit.module.css";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex="0"]';

export interface SheetProps {
  title: string;
  onClose: () => void;
  /** "right" for panels, "bottom" for a low letterbox that keeps the place in view, "center" for a short question. */
  side?: "center" | "right" | "bottom";
  /** A wider sheet, for something that has to be looked at: the map in the middle, the Market at the side. */
  wide?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * A panel or dialog over the world. It is aria-modal so the engine leaves the keyboard alone, holds focus while it is
 * open and gives it back afterwards. It is opaque: it is too large to blur a live scene behind.
 */
export function Sheet({ title, onClose, side = "center", wide, children, className }: SheetProps) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEscape(true, onClose);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = box.current!;
    (node.querySelector<HTMLElement>("[data-autofocus]") ?? node).focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const trap = (event: KeyboardEvent) => {
    if (event.key !== "Tab") return;
    // A group of radios is one stop: only its current choice takes Tab.
    const items = [...box.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.tabIndex >= 0);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === box.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className={styles.layer} data-side={side} data-wide={wide || undefined}>
      <div ref={box} className={className ? `${styles.sheet} ${className}` : styles.sheet} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} onKeyDown={trap}>
        <header className={styles.sheetHead}>
          <h2 id={id}>{title}</h2>
          <Tool label="Close" shortcut="Esc" side="bottom" icon={<X size={18} aria-hidden="true" />} onClick={onClose} />
        </header>
        <div className={styles.sheetBody}>{children}</div>
      </div>
    </div>
  );
}
