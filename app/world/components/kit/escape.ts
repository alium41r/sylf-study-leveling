"use client";

import { useEffect, useEffectEvent } from "react";

// Everything that can be dismissed stands in one line, so one press of Escape only ever closes the newest thing.
const open: (() => void)[] = [];

function onKey(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.repeat) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  open.at(-1)?.();
}

/** While `active`, Escape calls `onEscape` and nothing behind it hears the press. */
export function useEscape(active: boolean, onEscape: () => void) {
  const run = useEffectEvent(onEscape);
  useEffect(() => {
    if (!active) return;
    const entry = () => run();
    if (!open.length) window.addEventListener("keydown", onKey, true);
    open.push(entry);
    return () => {
      open.splice(open.indexOf(entry), 1);
      if (!open.length) window.removeEventListener("keydown", onKey, true);
    };
  }, [active]);
}
