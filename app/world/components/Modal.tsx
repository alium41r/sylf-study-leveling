"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import styles from "../world.module.css";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]';

/**
 * A dialog over the world. It is aria-modal so the engine leaves the keyboard alone, holds focus while it is open and
 * gives it back afterwards. Escape is decided by whoever opened it, so one press only ever closes one thing.
 */
export function Modal({ title, onClose, children, side }: { title: string; onClose: () => void; children: ReactNode; side?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = box.current!;
    (node.querySelector<HTMLElement>("[data-autofocus]") ?? node).focus();
    return () => {
      if (before?.isConnected) before.focus();
    };
  }, []);

  const trap = (event: KeyboardEvent) => {
    if (event.key !== "Tab") return;
    const items = [...box.current!.querySelectorAll<HTMLElement>(FOCUSABLE)];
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
    <div className={side ? styles.sideLayer : styles.layer}>
      <div ref={box} className={styles.modal} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} onKeyDown={trap}>
        <header className={styles.modalHead}>
          <h2 id={id}>{title}</h2>
          <button type="button" className={styles.icon} aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        </header>
        <div className={styles.modalBody}>{children}</div>
      </div>
    </div>
  );
}
