"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Focus Room — Light Mode Eye-Comfort Dimming Engine
 *
 * A zero-IOPS, client-side-only dim state:
 *  - persisted to `localStorage` under "sylf_focus_light_dim" ("1" | "0")
 *  - applies STRICTLY while the app is in Light Mode (`html[data-mode="light"]`)
 *  - auto-deactivates the effect when the user switches to Dark Mode
 *  - toggled instantly via the dock button or Shift+D / Meta(⌘)+D
 *
 * The timer execution loop never reads this state, so toggling dimming
 * cannot interfere with the 1s tick cadence or its re-render budget.
 */

export const FOCUS_DIM_STORAGE_KEY = "sylf_focus_light_dim";
const DIM_CHANGE_EVENT = "sylf:focus-eye-comfort-dim";
const getServerFalse = () => false;

function subscribeDim(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === FOCUS_DIM_STORAGE_KEY) onStoreChange();
  };
  window.addEventListener(DIM_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(DIM_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStorage);
  };
}

function subscribeLightMode(onStoreChange: () => void): () => void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {};
  }
  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-mode", "data-surface-polarity"],
  });
  return () => observer.disconnect();
}

/** Read the persisted dim flag (defaults to off). */
export function getStoredDim(): boolean {
  try {
    return localStorage.getItem(FOCUS_DIM_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Resolve the current light/dark mode.
 * Prefers the live `data-mode` attribute on <html>, falling back to the
 * persisted `app_mode` preference (applied by GlobalSystemWrapper).
 */
export function isLightModeActive(): boolean {
  if (typeof document === "undefined") return false;
  const polarity = document.documentElement.getAttribute("data-surface-polarity");
  if (polarity === "light" || polarity === "dark") {
    return polarity === "light";
  }
  const mode = document.documentElement.getAttribute("data-mode");
  if (mode) return mode === "light";
  try {
    return (localStorage.getItem("app_mode") || "dark") === "light";
  } catch {
    return false;
  }
}

export interface FocusEyeComfortState {
  /** User's persisted preference (independent of theme). */
  isDimmed: boolean;
  /** Whether the app is currently in Light Mode. */
  isLightMode: boolean;
  /** Effective dim state: preference AND light mode both true. */
  isDimActive: boolean;
  /** Flip the preference and persist it. */
  toggleDim: () => void;
}

export function useFocusEyeComfort(): FocusEyeComfortState {
  const isDimmed = useSyncExternalStore(subscribeDim, getStoredDim, getServerFalse);
  const isLightMode = useSyncExternalStore(subscribeLightMode, isLightModeActive, getServerFalse);

  const toggleDim = useCallback(() => {
    const next = !getStoredDim();
    try {
      localStorage.setItem(FOCUS_DIM_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Memory-only fallback: ignore storage errors.
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(DIM_CHANGE_EVENT));
    }
  }, []);

  // Keyboard shortcut: Shift+D or Meta(⌘)+D toggles dimming instantly.
  // Alt+D is reserved for the Tools dock (FocusToolsContext), so it is
  // deliberately excluded here; Ctrl+D is the browser bookmark shortcut.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isTyping) return;
      if (e.altKey || e.ctrlKey) return;

      if (e.key.toLowerCase() === "d" && (e.shiftKey || e.metaKey)) {
        e.preventDefault();
        toggleDim();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleDim]);

  return {
    isDimmed,
    isLightMode,
    isDimActive: isDimmed && isLightMode,
    toggleDim,
  };
}
