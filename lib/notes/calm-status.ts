import type { NotesStorageMode } from "./contracts";
import type { SaveState } from "./engine";

/** Delay before showing a busy ("Saving…" / "Syncing…") indicator so fast local commits stay calm. */
export const CALM_BUSY_SHOW_DELAY_MS = 1000;
/** Minimum time a busy indicator stays visible once shown so it never flickers for a single frame. */
export const CALM_BUSY_MIN_DWELL_MS = 700;

export type CalmStatusKind =
  | "saved-local"
  | "synced"
  | "saving"
  | "syncing"
  | "offline"
  | "reconnect"
  | "error";

export interface CalmStatusInput {
  storageMode: NotesStorageMode;
  saveState?: SaveState;
  memoryPending?: number;
  /** True only while actively transferring changes with Drive (not during silent no-op polls). */
  transferring?: boolean;
  pending?: number;
  localDrafts?: number;
  verifiedAt?: string;
  lastSyncedAt?: string;
  errorCode?: string;
  connectionStatus?: string;
  online?: boolean;
}

export interface CalmStatusSnapshot {
  kind: CalmStatusKind;
  label: string;
  detail: string;
  tone: "saved" | "busy" | "warning" | "error";
  busy: boolean;
  actionable: boolean;
}

export interface CalmHysteresisState {
  displayed: CalmStatusKind;
  busyPendingSince: number | null;
  busyShownAt: number | null;
  lastSettled: CalmStatusKind;
}

export interface CalmHysteresisStep {
  state: CalmHysteresisState;
  nextTickInMs: number | null;
}

export function isCalmBusyKind(kind: CalmStatusKind): boolean {
  return kind === "saving" || kind === "syncing";
}

/**
 * Derive the raw (pre-hysteresis) user-facing status from engine/library state.
 * Never returns "error" merely because Google Drive is disconnected or offline —
 * only on genuine local save failure (`saveState === "failed"` or retained memory recovery).
 */
export function resolveRawCalmKind(input: CalmStatusInput): CalmStatusKind {
  if (input.saveState === "failed" || (input.memoryPending ?? 0) > 0) {
    return "error";
  }

  const localWriting =
    input.saveState === "saving" || input.saveState === "pausing";

  if (input.storageMode === "local") {
    return localWriting ? "saving" : "saved-local";
  }

  if (localWriting) {
    return "saving";
  }

  if (input.connectionStatus === "RECONNECT" || input.errorCode === "AUTH") {
    return "reconnect";
  }

  if (
    input.online === false ||
    input.errorCode === "NETWORK" ||
    input.errorCode === "THROTTLE"
  ) {
    return "offline";
  }

  if (input.transferring) {
    return "syncing";
  }

  if (
    input.errorCode &&
    ["QUOTA", "CORRUPT", "OWNERSHIP", "UNSUPPORTED"].includes(input.errorCode)
  ) {
    return "reconnect";
  }

  const nonDraftPending = Math.max(
    0,
    (input.pending ?? 0) - (input.localDrafts ?? 0)
  );
  if (nonDraftPending === 0 && (input.lastSyncedAt || input.verifiedAt)) {
    return "synced";
  }

  return "saved-local";
}

export function createCalmStatusState(
  initialKind: CalmStatusKind = "saved-local"
): CalmHysteresisState {
  const settled = isCalmBusyKind(initialKind) ? "saved-local" : initialKind;
  return {
    displayed: settled,
    busyPendingSince: null,
    busyShownAt: null,
    lastSettled: settled,
  };
}

/**
 * Pure timestamp-driven hysteresis reducer:
 * - Genuine local failures ("error") surface immediately.
 * - Busy states ("saving" / "syncing") wait `showDelayMs` (1000ms) before appearing.
 * - Once shown, busy states dwell at least `minDwellMs` (700ms) before settling.
 */
export function stepCalmStatus(
  prev: CalmHysteresisState,
  rawKind: CalmStatusKind,
  now: number,
  options: { showDelayMs?: number; minDwellMs?: number } = {}
): CalmHysteresisStep {
  const showDelayMs = options.showDelayMs ?? CALM_BUSY_SHOW_DELAY_MS;
  const minDwellMs = options.minDwellMs ?? CALM_BUSY_MIN_DWELL_MS;

  if (rawKind === "error") {
    return {
      state: {
        displayed: "error",
        busyPendingSince: null,
        busyShownAt: null,
        lastSettled: "error",
      },
      nextTickInMs: null,
    };
  }

  if (isCalmBusyKind(rawKind)) {
    if (isCalmBusyKind(prev.displayed)) {
      return {
        state: {
          ...prev,
          displayed: rawKind,
          busyPendingSince: null,
        },
        nextTickInMs: null,
      };
    }

    const since = prev.busyPendingSince ?? now;
    const elapsed = now - since;
    if (elapsed >= showDelayMs) {
      return {
        state: {
          displayed: rawKind,
          busyPendingSince: null,
          busyShownAt: now,
          lastSettled: prev.lastSettled,
        },
        nextTickInMs: null,
      };
    }

    return {
      state: {
        ...prev,
        busyPendingSince: since,
      },
      nextTickInMs: Math.max(0, showDelayMs - elapsed),
    };
  }

  // Non-busy settled state ("saved-local", "synced", "offline", "reconnect").
  if (isCalmBusyKind(prev.displayed) && prev.busyShownAt !== null) {
    const dwellElapsed = now - prev.busyShownAt;
    if (dwellElapsed < minDwellMs) {
      return {
        state: {
          ...prev,
          busyPendingSince: null,
          lastSettled: rawKind,
        },
        nextTickInMs: Math.max(0, minDwellMs - dwellElapsed),
      };
    }
  }

  return {
    state: {
      displayed: rawKind,
      busyPendingSince: null,
      busyShownAt: null,
      lastSettled: rawKind,
    },
    nextTickInMs: null,
  };
}

export function describeCalmStatus(
  kind: CalmStatusKind,
  accountLabel?: string
): CalmStatusSnapshot {
  switch (kind) {
    case "saved-local":
      return {
        kind,
        label: "Saved on device",
        detail: "Saved in this browser",
        tone: "saved",
        busy: false,
        actionable: false,
      };
    case "synced":
      return {
        kind,
        label: "Synced",
        detail: accountLabel
          ? `Synced to ${accountLabel}`
          : "Synced to Google Drive",
        tone: "saved",
        busy: false,
        actionable: false,
      };
    case "saving":
      return {
        kind,
        label: "Saving…",
        detail: "Saving changes on this device",
        tone: "busy",
        busy: true,
        actionable: false,
      };
    case "syncing":
      return {
        kind,
        label: "Syncing…",
        detail: accountLabel
          ? `Syncing with ${accountLabel}`
          : "Syncing with Google Drive",
        tone: "busy",
        busy: true,
        actionable: false,
      };
    case "offline":
      return {
        kind,
        label: "Saved on device",
        detail: "Offline — changes will sync when you reconnect",
        tone: "saved",
        busy: false,
        actionable: false,
      };
    case "reconnect":
      return {
        kind,
        label: "Sync paused",
        detail: accountLabel
          ? `Reconnect ${accountLabel} to resume Google Drive backup`
          : "Reconnect Google Drive to resume backup",
        tone: "warning",
        busy: false,
        actionable: true,
      };
    case "error":
      return {
        kind,
        label: "Not saved",
        detail: "A local save needs attention; a recovery copy is available",
        tone: "error",
        busy: false,
        actionable: true,
      };
  }
}
