// Gentle, cancellable idle prefetch scheduler for warming lazy JS chunks after initial render settles.
// Never fires synchronously, never competes with first paint, and triggers zero extra network data reads.

export type CancelPrefetch = () => void;

interface IdleHost {
  requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
}

/**
 * Schedules `task` after `delayMs` (default 800 ms) and yields to `requestIdleCallback` when available.
 * Returns a cancellation function safe to call on unmount.
 */
export function scheduleIdlePrefetch(task: () => unknown, delayMs = 800): CancelPrefetch {
  let cancelled = false;
  let idleHandle: number | null = null;
  const host = globalThis as unknown as IdleHost;

  const run = () => {
    if (cancelled) return;
    try {
      const result = task();
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        void Promise.resolve(result).catch(() => undefined);
      }
    } catch {
      // Prefetching is strictly opportunistic and never fatal.
    }
  };

  const timer = setTimeout(() => {
    if (cancelled) return;
    if (typeof host.requestIdleCallback === "function") {
      idleHandle = host.requestIdleCallback(
        () => {
          idleHandle = null;
          run();
        },
        { timeout: 1_500 },
      );
    } else {
      run();
    }
  }, Math.max(0, delayMs));

  return () => {
    cancelled = true;
    clearTimeout(timer);
    if (idleHandle !== null && typeof host.cancelIdleCallback === "function") {
      host.cancelIdleCallback(idleHandle);
      idleHandle = null;
    }
  };
}

/**
 * Runs a list of opportunistic prefetch tasks one at a time, spaced apart so they never crowd
 * the main thread or compete with interactive frames.
 */
export function scheduleIdlePrefetchQueue(
  tasks: readonly (() => unknown)[],
  initialDelayMs = 800,
  stepDelayMs = 400,
): CancelPrefetch {
  if (tasks.length === 0) return () => undefined;
  let cancelled = false;
  let cancelCurrent: CancelPrefetch = () => undefined;

  const scheduleAt = (index: number, delay: number) => {
    if (cancelled || index >= tasks.length) return;
    cancelCurrent = scheduleIdlePrefetch(() => {
      if (cancelled) return;
      const result = tasks[index]!();
      const advance = () => {
        if (!cancelled) scheduleAt(index + 1, stepDelayMs);
      };
      if (result && typeof (result as PromiseLike<unknown>).then === "function") {
        void Promise.resolve(result).then(advance, advance);
      } else {
        advance();
      }
    }, delay);
  };

  scheduleAt(0, initialDelayMs);
  return () => {
    cancelled = true;
    cancelCurrent();
  };
}
