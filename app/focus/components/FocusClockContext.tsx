"use client";

import React, { createContext, useContext, useSyncExternalStore } from "react";

export interface FocusClockSnapshot {
  elapsedSeconds: number;
  breakSeconds: number;
  remainingSeconds: number | null;
  todayElapsedSeconds: number;
}

export interface FocusClockStore {
  getSnapshot: () => FocusClockSnapshot;
  setSnapshot: (next: FocusClockSnapshot) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createFocusClockStore(
  initial: FocusClockSnapshot
): FocusClockStore {
  let snapshot: FocusClockSnapshot = { ...initial };
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => snapshot,
    setSnapshot: (next: FocusClockSnapshot) => {
      if (
        snapshot.elapsedSeconds === next.elapsedSeconds &&
        snapshot.breakSeconds === next.breakSeconds &&
        snapshot.remainingSeconds === next.remainingSeconds &&
        snapshot.todayElapsedSeconds === next.todayElapsedSeconds
      ) {
        return;
      }
      snapshot = { ...next };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const FocusClockContext = createContext<FocusClockStore | null>(null);

export function FocusClockProvider({
  store,
  children,
}: {
  store: FocusClockStore;
  children: React.ReactNode;
}) {
  return (
    <FocusClockContext.Provider value={store}>
      {children}
    </FocusClockContext.Provider>
  );
}

const NOOP_SUBSCRIBE = () => () => {};
const getNullSnapshot = (): FocusClockSnapshot | null => null;

export function useFocusClockLive(): FocusClockSnapshot | null {
  const store = useContext(FocusClockContext);
  return useSyncExternalStore(
    store ? store.subscribe : NOOP_SUBSCRIBE,
    store ? store.getSnapshot : getNullSnapshot,
    store ? store.getSnapshot : getNullSnapshot
  );
}

/**
 * Subscribe a leaf readout component to the narrow 1 Hz FocusClockStore.
 * When rendered outside FocusClockProvider (e.g. Focus Party, Layout Preview,
 * or standalone layout tests), returns `fallback` without creating any store
 * subscription and without triggering React 19 getSnapshot loop warnings.
 */
export function useFocusClockReadout(
  fallback: FocusClockSnapshot
): FocusClockSnapshot {
  const live = useFocusClockLive();
  return live ?? fallback;
}

export function formatClockSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s
    .toString()
    .padStart(2, "0")}`;
}

export interface FocusClockReadoutProps {
  fallback: FocusClockSnapshot;
  formatTime?: (seconds: number) => string;
  children: (
    readout: FocusClockSnapshot & {
      displaySeconds: number;
      formattedDisplayTime: string;
    }
  ) => React.ReactNode;
}

export const FocusClockReadout = React.memo(function FocusClockReadout({
  fallback,
  formatTime = formatClockSeconds,
  children,
}: FocusClockReadoutProps) {
  const clock = useFocusClockReadout(fallback);
  const displaySeconds =
    clock.remainingSeconds !== null ? clock.remainingSeconds : clock.elapsedSeconds;
  const formattedDisplayTime = formatTime(displaySeconds);

  return (
    <>
      {children({
        ...clock,
        displaySeconds,
        formattedDisplayTime,
      })}
    </>
  );
});
