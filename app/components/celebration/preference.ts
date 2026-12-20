"use client";

import { useSyncExternalStore } from "react";
import { CELEBRATION_STORAGE_KEY, DEFAULT_CELEBRATION_STYLE, parseCelebrationStyle, type CelebrationStyle } from "@/lib/celebration/styles";

/* A module-level store like Super Simple's: per device, shared between tabs, and usable with no provider. */

let current: CelebrationStyle | null = null;
const listeners = new Set<() => void>();

function readStored(): CelebrationStyle {
  try {
    return parseCelebrationStyle(window.localStorage.getItem(CELEBRATION_STORAGE_KEY));
  } catch {
    return DEFAULT_CELEBRATION_STYLE;
  }
}

function onStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== CELEBRATION_STORAGE_KEY) return;
  const next = readStored();
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

export function getCelebrationStyle(): CelebrationStyle {
  if (typeof window === "undefined") return DEFAULT_CELEBRATION_STYLE;
  current ??= readStored();
  return current;
}

export function setCelebrationStyle(style: CelebrationStyle): void {
  current = style;
  try {
    window.localStorage.setItem(CELEBRATION_STORAGE_KEY, style);
  } catch {
    /* Storage can be blocked; the choice still applies for this page. */
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("storage", onStorage);
    current = readStored();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function useCelebrationStyle(): [CelebrationStyle, (style: CelebrationStyle) => void] {
  return [useSyncExternalStore(subscribe, getCelebrationStyle, () => DEFAULT_CELEBRATION_STYLE), setCelebrationStyle];
}
