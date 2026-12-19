"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { lockPageScroll } from "@/lib/scroll-lock";
import styles from "./hub.module.css";

/**
 * Native <dialog> sheet: bottom sheet on mobile, centred dialog from 640px.
 * Closes on Escape, backdrop click and the X button (all call onClose; you own `open`).
 * Children mount only while open. Restores focus to the trigger, locks page scroll.
 */
export function HubSheet({
  open,
  onClose,
  title,
  children,
  footer,
  size = "default",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "default" | "wide";
}) {
  if (!open) return null;
  return (
    <SheetInner onClose={onClose} title={title} footer={footer} size={size}>
      {children}
    </SheetInner>
  );
}

function SheetInner({
  onClose,
  title,
  children,
  footer,
  size,
}: {
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size: "default" | "wide";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    if (dialog) {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    }
    const unlock = lockPageScroll();
    return () => {
      if (dialog && typeof dialog.close === "function") dialog.close();
      unlock();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${styles.sheet} ${size === "wide" ? styles.sheetWide : ""}`}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}
    >
      <div className={styles.sheetInner}>
        <span className={styles.grab} aria-hidden="true" />
        <div className={styles.sheetHead}>
          <h2 id={id} className={styles.sheetTitle}>
            {title}
          </h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label={`Close ${title}`}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.sheetBody}>{children}</div>
        {footer && <div className={styles.sheetFooter}>{footer}</div>}
      </div>
    </dialog>
  );
}
