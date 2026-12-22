"use client";

import type { ReactNode } from "react";
import styles from "../world.module.css";

// The drift is timed from the page's clock, so the picture does not jump when one card gives way to the next.
const inStep = (node: HTMLDivElement | null) => {
  if (node) node.style.animationDelay = `-${performance.now() / 1000}s`;
};

/** The painted view behind the gate. A wash in the theme's colours stands in until the picture arrives. */
export function Picture({ className }: { className?: string }) {
  return (
    <div className={className ? `${styles.picture} ${className}` : styles.picture} aria-hidden="true">
      <div ref={inStep} style={{ backgroundImage: "url(/world/gate.webp)" }} />
    </div>
  );
}

/** Everything before the world is ready shares one composition: the picture, and a card low on the left. */
export function Stage({ children, still }: { children: ReactNode; still?: boolean }) {
  return (
    <div className={styles.screen} data-world-root data-still={still || undefined}>
      <Picture />
      <div className={styles.stage}>{children}</div>
    </div>
  );
}
