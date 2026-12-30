"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CALM_BUSY_MIN_DWELL_MS,
  CALM_BUSY_SHOW_DELAY_MS,
  createCalmStatusState,
  describeCalmStatus,
  isCalmBusyKind,
  resolveRawCalmKind,
  stepCalmStatus,
  type CalmHysteresisState,
  type CalmStatusInput,
  type CalmStatusSnapshot,
} from "@/lib/notes/calm-status";

export type { CalmStatusKind, CalmStatusSnapshot } from "@/lib/notes/calm-status";

export interface UseCalmSaveStatusOptions extends CalmStatusInput {
  accountLabel?: string;
  showDelayMs?: number;
  minDwellMs?: number;
}

/**
 * Thin React hook wrapping the pure calm save/sync hysteresis state machine:
 * - Quick local saves (<1000ms) never flash "Saving…".
 * - Once shown, "Saving…" / "Syncing…" dwells for at least 700ms so it never flickers.
 * - Genuine local failures ("error") surface immediately; offline/disconnected Drive never turns red.
 */
export function useCalmSaveStatus(
  options: UseCalmSaveStatusOptions
): CalmStatusSnapshot {
  const {
    storageMode,
    saveState,
    memoryPending,
    transferring,
    pending,
    localDrafts,
    verifiedAt,
    lastSyncedAt,
    errorCode,
    connectionStatus,
    online: explicitOnline,
    accountLabel,
    showDelayMs = CALM_BUSY_SHOW_DELAY_MS,
    minDwellMs = CALM_BUSY_MIN_DWELL_MS,
  } = options;

  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );

  useEffect(() => {
    if (explicitOnline !== undefined || typeof window === "undefined") return;
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [explicitOnline]);

  const rawKind = useMemo(
    () =>
      resolveRawCalmKind({
        storageMode,
        saveState,
        memoryPending,
        transferring,
        pending,
        localDrafts,
        verifiedAt,
        lastSyncedAt,
        errorCode,
        connectionStatus,
        online: explicitOnline ?? browserOnline,
      }),
    [
      storageMode,
      saveState,
      memoryPending,
      transferring,
      pending,
      localDrafts,
      verifiedAt,
      lastSyncedAt,
      errorCode,
      connectionStatus,
      explicitOnline,
      browserOnline,
    ]
  );

  const [state, setState] = useState<CalmHysteresisState>(() =>
    createCalmStatusState(rawKind)
  );
  const stateRef = useRef(state);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const advance = () => {
      const result = stepCalmStatus(stateRef.current, rawKind, Date.now(), {
        showDelayMs,
        minDwellMs,
      });
      const prev = stateRef.current;
      const changed =
        prev.displayed !== result.state.displayed ||
        prev.busyPendingSince !== result.state.busyPendingSince ||
        prev.busyShownAt !== result.state.busyShownAt ||
        prev.lastSettled !== result.state.lastSettled;
      stateRef.current = result.state;
      if (changed) setState(result.state);
      if (result.nextTickInMs !== null) {
        timer = setTimeout(advance, Math.max(16, result.nextTickInMs));
      }
    };
    advance();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [rawKind, showDelayMs, minDwellMs]);

  const displayed =
    rawKind === "error" ||
    (!isCalmBusyKind(rawKind) && !isCalmBusyKind(state.displayed))
      ? rawKind
      : state.displayed;

  return useMemo(
    () => describeCalmStatus(displayed, accountLabel),
    [displayed, accountLabel]
  );
}
