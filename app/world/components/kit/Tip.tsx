"use client";

import { useCallback, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Key } from "./Key";
import { layerFor, place, type Side } from "./place";
import styles from "./kit.module.css";

const WAIT = 350;
/** Moving from one control to its neighbour within this shows the next tip at once. */
const WARM = 400;
let lastClosed = -Infinity;

export function Tip({ label, shortcut, side = "top", children }: { label: string; shortcut?: string; side?: Side; children: ReactNode }) {
  const host = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const [layer, setLayer] = useState<HTMLElement | null>(null);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setLayer((shown) => {
      if (shown) lastClosed = performance.now();
      return null;
    });
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const show = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => host.current && setLayer(layerFor(host.current)), delay);
  };
  const focus = (event: FocusEvent) => {
    let keyboard = true;
    try {
      keyboard = event.target.matches(":focus-visible");
    } catch {
      // Older engines do not know the selector; showing the tip is the kinder mistake.
    }
    if (keyboard) show(0);
  };

  return (
    <span ref={host} className={styles.tipHost} onPointerEnter={() => show(performance.now() - lastClosed < WARM ? 0 : WAIT)} onPointerLeave={hide} onPointerDown={hide} onFocus={focus} onBlur={hide}>
      {children}
      {layer
        ? createPortal(
            <span ref={(box) => { if (box && host.current) place(box, host.current, side); }} role="tooltip" className={styles.tip}>
              {label}
              {shortcut ? <Key>{shortcut}</Key> : null}
            </span>,
            layer,
          )
        : null}
    </span>
  );
}
