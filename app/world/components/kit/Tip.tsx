"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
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
  const focus = (target: Element) => {
    let keyboard = true;
    try {
      keyboard = target.matches(":focus-visible");
    } catch {
      // Older engines do not know the selector; showing the tip is the kinder mistake.
    }
    if (keyboard) show(0);
  };

  // A tip can sit inside the control it names, as in a segment of a choice. Focus lands on that control, not in here.
  const focusOwner = useEffectEvent(focus);
  useEffect(() => {
    const owner = host.current?.parentElement?.closest("button");
    if (!owner) return;
    const on = () => focusOwner(owner);
    owner.addEventListener("focus", on);
    owner.addEventListener("blur", hide);
    return () => {
      owner.removeEventListener("focus", on);
      owner.removeEventListener("blur", hide);
    };
  }, [hide]);

  return (
    <span ref={host} className={styles.tipHost} onPointerEnter={() => show(performance.now() - lastClosed < WARM ? 0 : WAIT)} onPointerLeave={hide} onPointerDown={hide} onFocus={(event) => focus(event.target)} onBlur={hide}>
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
