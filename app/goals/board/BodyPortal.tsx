"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const subscribe = () => () => {};

/**
 * Renders fixed layers on document.body. The shell puts `<main>` in its own stacking context, so a z-index set inside the
 * board can never rise above the floating companion launcher that sits outside it. Renders nothing on the server.
 */
export function BodyPortal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted ? createPortal(children, document.body) : null;
}
