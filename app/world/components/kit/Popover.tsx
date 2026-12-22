"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useEscape } from "./escape";
import { layerFor, place, type Side } from "./place";
import styles from "./kit.module.css";

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  side?: Side;
  label: string;
  children: ReactNode;
  className?: string;
}

/** A small surface beside the control that opened it. The rest of the world stays usable. */
export function Popover(props: PopoverProps) {
  return props.open ? <PopoverBox {...props} /> : null;
}

function PopoverBox({ onClose, anchorRef, side = "top", label, children, className }: PopoverProps) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (anchorRef.current) setLayer(layerFor(anchorRef.current));
  }, [anchorRef]);

  // Placed after every render, since what is inside can change its size.
  useLayoutEffect(() => {
    if (box.current && anchorRef.current) place(box.current, anchorRef.current, side);
  });

  const close = useEffectEvent(onClose);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !anchorRef.current?.contains(target)) close();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [anchorRef]);
  useEscape(true, onClose);

  // Focus moves in, and goes back where it was if it is still inside when the popover closes.
  const attach = useCallback((node: HTMLDivElement) => {
    const before = document.activeElement as HTMLElement | null;
    box.current = node;
    if (anchorRef.current) place(node, anchorRef.current, side);
    node.focus({ preventScroll: true });
    return () => {
      if (node.contains(document.activeElement) && before?.isConnected) before.focus({ preventScroll: true });
      box.current = null;
    };
  }, [anchorRef, side]);

  return layer
    ? createPortal(
        <div ref={attach} role="dialog" aria-label={label} tabIndex={-1} className={className ? `${styles.popover} ${className}` : styles.popover}>
          {children}
        </div>,
        layer,
      )
    : null;
}
