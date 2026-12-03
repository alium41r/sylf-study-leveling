"use client";

import { useEffect, useState } from "react";

/** Wait before showing a skeleton so fast local/cached reads never flash. */
export const LOADING_DELAY_MS = 150;
/** Once a skeleton enters, keep it visible at least this long so it never flickers. */
export const LOADING_MIN_SHOW_MS = 300;
/** Threshold past which a wait is considered slow and may surface a calm hint or retry affordance. */
export const LOADING_SLOW_MS = 1500;
/** Alias for Native parity. */
export const LOADING_LONG_WAIT_MS = LOADING_SLOW_MS;

export type DeferredLoadingPhase = "idle" | "skeleton" | "ready";

export interface DeferredLoadingOptions {
  delayMs?: number;
  minShowMs?: number;
  slowMs?: number;
  /** Alias for slowMs (Native parity). */
  longWaitMs?: number;
  /**
   * When true, cached or ready content is already present on screen so the loading
   * skeleton must never appear and content renders immediately with 0 delay.
   */
  hasData?: boolean;
  /**
   * When true, once content has been revealed ("ready"), subsequent loading
   * transitions treat content as already settled (`isRefreshing = true`, no skeleton).
   */
  stickyReady?: boolean;
  /** Changing this value resets `stickyReady` back to cold-load tracking. */
  resetKey?: unknown;
}

export interface DeferredLoadingSnapshot {
  phase: DeferredLoadingPhase;
  visible: boolean;
  slow: boolean;
  refreshing: boolean;
}

export interface UseDeferredLoadingResult {
  phase: DeferredLoadingPhase;
  showSkeleton: boolean;
  showContent: boolean;
  slow: boolean;
  isRefreshing: boolean;
  /** Native parity alias for `showSkeleton`. */
  visible: boolean;
}

export interface DeferredLoadingClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): ReturnType<typeof setTimeout>;
  clearTimeout(timer: ReturnType<typeof setTimeout>): void;
}

export interface DeferredLoadingController {
  getSnapshot(): DeferredLoadingSnapshot;
  subscribe(listener: () => void): () => void;
  update(loading: boolean, options?: DeferredLoadingOptions): void;
  dispose(): void;
}

const DEFAULT_CLOCK: DeferredLoadingClock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (timer) => clearTimeout(timer),
};

function computeInitialSnapshot(
  initialLoading: boolean,
  initialOptions: DeferredLoadingOptions = {}
): DeferredLoadingSnapshot {
  if (initialOptions.hasData || !initialLoading) {
    return { phase: "ready", visible: false, slow: false, refreshing: Boolean(initialOptions.hasData && initialLoading) };
  }
  return { phase: "idle", visible: false, slow: false, refreshing: false };
}

/**
 * Pure timer-driven state machine for deferred loading visibility and slow-wait detection.
 * - Never shows for reads finishing before `delayMs` (default 150 ms).
 * - Holds a visible skeleton for at least `minShowMs` (default 300 ms) once shown, unless `hasData` is true.
 * - `hasData: true` always keeps `visible` false and `phase` `"ready"` so ready content is never held back.
 * - Sets `slow: true` once loading continues past `slowMs` / `longWaitMs` (default 1500 ms).
 */
export function createDeferredLoadingController(
  initialOptions: DeferredLoadingOptions = {},
  clock: DeferredLoadingClock = DEFAULT_CLOCK,
  initialLoading = true
): DeferredLoadingController {
  let state: DeferredLoadingSnapshot = computeInitialSnapshot(
    initialLoading,
    initialOptions
  );
  let hasSettled = Boolean(
    initialOptions.stickyReady && (initialOptions.hasData || !initialLoading)
  );
  let lastResetKey = initialOptions.resetKey;
  let shownAt: number | null = null;
  let loadStartedAt: number | null = null;
  let delayTimer: ReturnType<typeof setTimeout> | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let lastOptions: DeferredLoadingOptions = initialOptions;
  const listeners = new Set<() => void>();

  const emit = (next: DeferredLoadingSnapshot) => {
    if (
      next.phase === state.phase &&
      next.visible === state.visible &&
      next.slow === state.slow &&
      next.refreshing === state.refreshing
    ) {
      return;
    }
    state = next;
    listeners.forEach((listener) => listener());
  };

  const clearDelay = () => {
    if (delayTimer !== null) {
      clock.clearTimeout(delayTimer);
      delayTimer = null;
    }
  };

  const clearHold = () => {
    if (holdTimer !== null) {
      clock.clearTimeout(holdTimer);
      holdTimer = null;
    }
  };

  const clearSlow = () => {
    if (slowTimer !== null) {
      clock.clearTimeout(slowTimer);
      slowTimer = null;
    }
  };

  const clearAllTimers = () => {
    clearDelay();
    clearHold();
    clearSlow();
  };

  const update = (
    loading: boolean,
    options: DeferredLoadingOptions = lastOptions
  ) => {
    lastOptions = options;
    const delayMs = Math.max(0, options.delayMs ?? LOADING_DELAY_MS);
    const minShowMs = Math.max(0, options.minShowMs ?? LOADING_MIN_SHOW_MS);
    const slowMs = Math.max(
      0,
      options.slowMs ?? options.longWaitMs ?? LOADING_SLOW_MS
    );

    if (options.resetKey !== lastResetKey) {
      lastResetKey = options.resetKey;
      hasSettled = false;
    }

    const stickyReady = Boolean(options.stickyReady);
    const hasData = Boolean(options.hasData) || (stickyReady && hasSettled);

    // Ready/cached content is never held back behind a skeleton.
    if (hasData) {
      clearAllTimers();
      shownAt = null;
      loadStartedAt = null;
      if (stickyReady) hasSettled = true;
      emit({
        phase: "ready",
        visible: false,
        slow: false,
        refreshing: Boolean(loading),
      });
      return;
    }

    if (loading) {
      clearHold();
      const now = clock.now();
      if (loadStartedAt === null) loadStartedAt = now;

      if (!state.visible) {
        if (state.phase === "ready") {
          emit({ phase: "idle", visible: false, slow: false, refreshing: false });
        }
        if (delayTimer === null) {
          const elapsed = now - loadStartedAt;
          const remainingDelay = delayMs - elapsed;
          if (remainingDelay <= 0) {
            shownAt = now;
            emit({
              phase: "skeleton",
              visible: true,
              slow: state.slow,
              refreshing: false,
            });
          } else {
            delayTimer = clock.setTimeout(() => {
              delayTimer = null;
              shownAt = clock.now();
              emit({
                phase: "skeleton",
                visible: true,
                slow: state.slow,
                refreshing: false,
              });
            }, remainingDelay);
          }
        }
      }

      if (!state.slow && slowTimer === null) {
        const elapsed = now - loadStartedAt;
        const remainingSlow = slowMs - elapsed;
        if (remainingSlow <= 0) {
          emit({
            phase: state.phase,
            visible: state.visible,
            slow: true,
            refreshing: false,
          });
        } else {
          slowTimer = clock.setTimeout(() => {
            slowTimer = null;
            emit({
              phase: state.phase,
              visible: state.visible,
              slow: true,
              refreshing: false,
            });
          }, remainingSlow);
        }
      }
      return;
    }

    // Loading ended (without hasData override).
    clearDelay();
    clearSlow();
    loadStartedAt = null;

    if (!state.visible) {
      clearHold();
      shownAt = null;
      if (stickyReady) hasSettled = true;
      emit({ phase: "ready", visible: false, slow: false, refreshing: false });
      return;
    }

    // Skeleton is currently visible: honor minShowMs so it never flickers off immediately.
    const elapsedShown = shownAt === null ? minShowMs : clock.now() - shownAt;
    const remainingHold = minShowMs - elapsedShown;

    if (remainingHold <= 0) {
      clearHold();
      shownAt = null;
      if (stickyReady) hasSettled = true;
      emit({ phase: "ready", visible: false, slow: false, refreshing: false });
      return;
    }

    if (state.slow) {
      emit({ phase: "skeleton", visible: true, slow: false, refreshing: false });
    }
    if (holdTimer === null) {
      holdTimer = clock.setTimeout(() => {
        holdTimer = null;
        shownAt = null;
        if (stickyReady) hasSettled = true;
        emit({ phase: "ready", visible: false, slow: false, refreshing: false });
      }, remainingHold);
    }
  };

  const dispose = () => {
    clearAllTimers();
    shownAt = null;
    loadStartedAt = null;
    listeners.clear();
  };

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update,
    dispose,
  };
}

/**
 * Defers skeleton visibility by `LOADING_DELAY_MS` (150 ms), holds a shown skeleton
 * for at least `LOADING_MIN_SHOW_MS` (300 ms), and flags `slow` at `LOADING_SLOW_MS` (1500 ms).
 * `hasData: true` always reveals content immediately with 0 delay and exposes `isRefreshing`.
 */
export function useDeferredLoading(
  isLoading: boolean,
  options?: DeferredLoadingOptions
): UseDeferredLoadingResult {
  const delayMs = options?.delayMs;
  const minShowMs = options?.minShowMs;
  const slowMs = options?.slowMs ?? options?.longWaitMs;
  const hasData = Boolean(options?.hasData);
  const stickyReady = Boolean(options?.stickyReady);
  const resetKey = options?.resetKey;

  const [controller] = useState(() =>
    createDeferredLoadingController(
      { delayMs, minShowMs, slowMs, hasData, stickyReady, resetKey },
      DEFAULT_CLOCK,
      isLoading
    )
  );

  const [state, setState] = useState<DeferredLoadingSnapshot>(() =>
    controller.getSnapshot()
  );

  useEffect(() => {
    const unsubscribe = controller.subscribe(() => {
      setState(controller.getSnapshot());
    });
    return () => {
      unsubscribe();
      controller.dispose();
    };
  }, [controller]);

  useEffect(() => {
    controller.update(isLoading, {
      delayMs,
      minShowMs,
      slowMs,
      hasData,
      stickyReady,
      resetKey,
    });
  }, [controller, isLoading, delayMs, minShowMs, slowMs, hasData, stickyReady, resetKey]);

  if (hasData) {
    return {
      phase: "ready",
      showSkeleton: false,
      showContent: true,
      slow: false,
      isRefreshing: Boolean(isLoading),
      visible: false,
    };
  }

  return {
    phase: state.phase,
    showSkeleton: state.visible,
    showContent: state.phase === "ready",
    slow: state.slow,
    isRefreshing: state.refreshing,
    visible: state.visible,
  };
}

export default useDeferredLoading;
