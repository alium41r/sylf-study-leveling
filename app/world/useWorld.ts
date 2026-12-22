"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { WorldEngine, WorldUiState } from "@/lib/world/contracts";

/** Reads one part of the running world, re-rendering only when that part changes. Select fields, not new objects. */
export function useWorld<T>(engine: WorldEngine, select: (state: WorldUiState) => T): T {
  const subscribe = useCallback((listener: () => void) => engine.subscribe(listener), [engine]);
  const read = () => select(engine.getState());
  return useSyncExternalStore(subscribe, read, read);
}
