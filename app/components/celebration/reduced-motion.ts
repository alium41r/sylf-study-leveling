"use client";

import { useSyncExternalStore } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function readReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  const osReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches;
  const aloftReduced =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-aloft-motion-reduced") === "true";
  return osReduced || aloftReduced;
}

function subscribeReducedMotion(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;

  const mq =
    typeof window.matchMedia === "function"
      ? window.matchMedia(REDUCED_MOTION_QUERY)
      : null;
  mq?.addEventListener("change", onStoreChange);

  let observer: MutationObserver | null = null;
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    observer = new MutationObserver(onStoreChange);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-aloft-motion-reduced"],
    });
  }

  return () => {
    mq?.removeEventListener("change", onStoreChange);
    observer?.disconnect();
  };
}

/** True when the system or the Aloft appearance asks for less motion. */
export function useAloftReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    readReducedMotion,
    () => false
  );
}
