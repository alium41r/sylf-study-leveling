// Low power for the Focus page. While a session runs the page should cost almost nothing between the clock's ticks:
// with low power on (the default), decorative animations that loop forever stop, the sound visualizers stop sampling
// the audio every frame, and their rhythmic pulses stop. The timer, audio and every control work exactly as before.
// Sylf Native's Focus Space has the same switch (`comfort.lowPower`).
import { useSyncExternalStore } from "react";

export const FOCUS_LOW_POWER_KEY = "sylf.focus.low-power.v1";
/** Set on <html> while the Focus page is open with low power on; CSS in `app/globals.css` keys off it. */
export const FOCUS_LOW_POWER_ATTRIBUTE = "data-focus-low-power";

const listeners = new Set<() => void>();
let cached: boolean | null = null;

function read(): boolean {
  if (cached !== null) return cached;
  if (typeof window === "undefined") return true;
  try {
    cached = window.localStorage.getItem(FOCUS_LOW_POWER_KEY) !== "off";
  } catch {
    cached = true;
  }
  return cached;
}

export function isFocusLowPower(): boolean {
  return read();
}

export function setFocusLowPower(on: boolean): void {
  cached = on;
  try {
    window.localStorage.setItem(FOCUS_LOW_POWER_KEY, on ? "on" : "off");
  } catch {
    // Storage can be unavailable (private mode, quota); the choice still holds for this page.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== FOCUS_LOW_POWER_KEY) return;
    cached = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The low-power preference itself (on by default). */
export function useFocusLowPowerPreference(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}

/**
 * Whether low power applies here and now: on the Focus page with the preference on. Components shared with other
 * pages (the sound island) pass whether they are on the Focus page.
 */
export function useFocusLowPower(onFocusPage = true): boolean {
  return useFocusLowPowerPreference() && onFocusPage;
}

/** Marks <html> for the CSS rules while `active`, and clears it on leave. */
export function applyFocusLowPowerAttribute(active: boolean): () => void {
  if (typeof document === "undefined") return () => {};
  const root = document.documentElement;
  if (active) root.setAttribute(FOCUS_LOW_POWER_ATTRIBUTE, "true");
  else root.removeAttribute(FOCUS_LOW_POWER_ATTRIBUTE);
  return () => root.removeAttribute(FOCUS_LOW_POWER_ATTRIBUTE);
}
