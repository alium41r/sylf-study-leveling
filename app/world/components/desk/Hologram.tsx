"use client";

import { useEffect, useRef, type ReactNode } from "react";
import styles from "./desk.module.css";

/**
 * The light over the desk: brackets, lines, scan and the cone from the desk, around whatever it shows.
 * It leans a little with the mouse by writing two custom properties on its own node, so nothing re-renders.
 */
export function Hologram({ still, leaving, wide, children }: { still: boolean; leaving: boolean; wide?: boolean; children: ReactNode }) {
  const node = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = node.current;
    if (!el || still || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const lean = (event: PointerEvent) => {
      x = event.clientX / window.innerWidth - 0.5;
      y = event.clientY / window.innerHeight - 0.5;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        el.style.setProperty("--lean-x", x.toFixed(3));
        el.style.setProperty("--lean-y", y.toFixed(3));
      });
    };
    window.addEventListener("pointermove", lean, { passive: true });
    return () => {
      window.removeEventListener("pointermove", lean);
      cancelAnimationFrame(frame);
      el.style.removeProperty("--lean-x");
      el.style.removeProperty("--lean-y");
    };
  }, [still]);

  return (
    <div ref={node} className={styles.tilt} data-wide={wide || undefined} data-leaving={leaving || undefined}>
      <div className={styles.float}>
        <div className={styles.unit}>
          <span className={styles.line} aria-hidden="true" />
          <div className={styles.open}>
            <span className={styles.scrim} aria-hidden="true" />
            <span className={styles.scan} aria-hidden="true" />
            <span className={styles.brackets} aria-hidden="true" />
            <div className={styles.content}>{children}</div>
          </div>
        </div>
        <span className={styles.cone} aria-hidden="true" />
      </div>
    </div>
  );
}

export function StandUp({ onStandUp, pauses }: { onStandUp: () => void; pauses?: boolean }) {
  return (
    <button type="button" className={styles.quiet} onClick={onStandUp} aria-label={pauses ? "Stand up, pauses the timer" : "Stand up"}>
      Stand up
      {pauses ? <span className={styles.hint} aria-hidden="true">pauses the timer</span> : null}
    </button>
  );
}
