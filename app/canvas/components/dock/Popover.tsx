"use client";

// A small accessible menu surface for the dock: opens toward the canvas, keeps itself on screen, closes on Escape or an outside
// press, and moves focus with the arrow keys over its `[role^="menuitem"]` children. It lives inside its anchor wrapper, so it
// follows the dock's magnification instead of being positioned from stale rectangles.
import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Plane } from "../ui";
import styles from "./dock.module.css";

export type PopoverSide = "top" | "left" | "right";

const ITEMS = '[role^="menuitem"]:not(:disabled):not([aria-disabled="true"])';
const MARGIN = 8;

/** Where to shift a rect so it sits inside the viewport with a margin. Pure, for tests. */
export function keepInside(rect: { left: number; top: number; right: number; bottom: number }, viewport: { width: number; height: number }, margin = MARGIN) {
  let dx = 0;
  let dy = 0;
  if (rect.left < margin) dx = margin - rect.left;
  else if (rect.right > viewport.width - margin) dx = viewport.width - margin - rect.right;
  if (rect.top < margin) dy = margin - rect.top;
  else if (rect.bottom > viewport.height - margin) dy = viewport.height - margin - rect.bottom;
  return { dx, dy };
}

export function Popover({ open, onClose, side, label, anchor, children, className }: {
  open: boolean;
  onClose(restoreFocus: boolean): void;
  side: PopoverSide;
  label: string;
  /** The wrapper the popover lives in; presses outside it close the menu. */
  anchor: RefObject<HTMLElement | null>;
  children: ReactNode;
  className?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const el = panel.current;
      const wrap = anchor.current;
      if (!el) return;
      el.style.setProperty("--dx", "0px");
      el.style.setProperty("--dy", "0px");
      const rect = el.getBoundingClientRect();
      const scale = wrap && wrap.offsetWidth ? wrap.getBoundingClientRect().width / wrap.offsetWidth || 1 : 1;
      const { dx, dy } = keepInside(rect, { width: window.innerWidth, height: window.innerHeight });
      el.style.setProperty("--dx", `${dx / scale}px`);
      el.style.setProperty("--dy", `${dy / scale}px`);
    };
    place();
    // The dock grows to full size as it opens; measure again once it has.
    const settle = setTimeout(place, 360);
    window.addEventListener("resize", place);
    return () => { clearTimeout(settle); window.removeEventListener("resize", place); };
  }, [open, anchor]);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[aria-checked="true"], [aria-current="true"]')?.focus({ preventScroll: true });
    if (!panel.current?.contains(document.activeElement)) panel.current?.querySelector<HTMLElement>(ITEMS)?.focus({ preventScroll: true });
    const away = (event: PointerEvent) => { if (!anchor.current?.contains(event.target as Node)) onClose(false); };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, anchor, onClose]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(true); return; }
    if (event.key === "Tab") { onClose(false); return; }
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    if (!items.length) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next].focus();
  }, [onClose]);

  if (!open) return null;
  return (
    <Plane ref={panel as RefObject<HTMLElement>} level="float" radius="lg" role="menu" aria-label={label} data-side={side} className={`${styles.popover} ${className ?? ""}`} onKeyDown={onKeyDown}>
      {children}
    </Plane>
  );
}
