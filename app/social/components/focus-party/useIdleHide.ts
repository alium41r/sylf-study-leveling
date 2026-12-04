"use client";

// Auto-hide for the Focus Party room: when enabled, the HUD fades after a few
// seconds without input and returns on any pointer, touch, wheel or key input.
// The preference is device-local, like the member's personal target.

import { useCallback, useEffect, useRef, useState } from "react";

export const PARTY_ROOM_IDLE_MS = 4000;
const STORAGE_KEY = "sylf:party-room-autohide";

const ACTIVITY_EVENTS = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;

export function readAutoHidePreference(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeAutoHidePreference(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(STORAGE_KEY, "1");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage the choice lasts for this visit only.
  }
}

/**
 * Returns whether auto-hide is on, a setter that remembers the choice, and
 * whether the HUD is currently hidden (on, and idle for `delayMs`).
 */
export function useIdleHide(delayMs: number = PARTY_ROOM_IDLE_MS) {
  const [enabled, setEnabledState] = useState(false);
  const [idle, setIdle] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Read the stored choice after mount so server and client render alike.
  useEffect(() => {
    if (readAutoHidePreference()) queueMicrotask(() => setEnabledState(true));
  }, []);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    writeAutoHidePreference(on);
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (timer.current) clearTimeout(timer.current);
      queueMicrotask(() => setIdle(false));
      return;
    }
    const arm = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setIdle(true), delayMs);
    };
    const wake = () => {
      setIdle(false);
      arm();
    };
    arm();
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, wake, { passive: true });
    return () => {
      if (timer.current) clearTimeout(timer.current);
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, wake);
    };
  }, [enabled, delayMs]);

  return { enabled, setEnabled, hidden: enabled && idle };
}
