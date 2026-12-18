// ============================================================================
// Idle & intent-triggered route prefetching for Sylf Web.
// ============================================================================
// Respects `document.hidden` and `navigator.connection.saveData`, and schedules
// via `requestIdleCallback` (with `setTimeout(fn, 250)` fallback) so prefetch
// never competes with active paint or user input.
// ============================================================================

import { fetchCachedJSON } from "./client-data-cache";

export interface IdlePrefetchOptions {
  ttlMs?: number;
  staleMs?: number;
  storageKey?: string;
}

type IdleHandle =
  | { kind: "idle"; id: number }
  | { kind: "timeout"; id: number };

const pendingHandles = new Map<string, IdleHandle>();

function shouldSkipPrefetch(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof document !== "undefined" && document.hidden) return true;
  if (typeof navigator !== "undefined") {
    const conn = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (conn?.saveData === true) return true;
  }
  return false;
}

function cancelHandle(handle: IdleHandle): void {
  if (typeof window === "undefined") return;
  if (handle.kind === "idle") {
    if (typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(handle.id);
    }
  } else {
    window.clearTimeout(handle.id);
  }
}

/**
 * Schedule an idle prefetch for `url` into the client SWR cache.
 * Returns a cancel callback. Skips automatically on SSR, hidden tabs, or Save-Data.
 */
export function scheduleIdlePrefetch(
  key: string,
  url: string,
  opts?: IdlePrefetchOptions
): () => void {
  if (shouldSkipPrefetch()) {
    return () => {};
  }

  const existing = pendingHandles.get(key);
  if (existing) {
    return () => {
      const current = pendingHandles.get(key);
      if (current === existing) {
        pendingHandles.delete(key);
        cancelHandle(existing);
      }
    };
  }

  const run = () => {
    pendingHandles.delete(key);
    if (shouldSkipPrefetch()) return;
    void fetchCachedJSON(url, {}, {
      ttlMs: opts?.ttlMs ?? 15_000,
      staleMs: opts?.staleMs ?? 120_000,
      storageKey: opts?.storageKey,
    });
  };

  let handle: IdleHandle;
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run);
    handle = { kind: "idle", id };
  } else {
    const id = window.setTimeout(run, 250);
    handle = { kind: "timeout", id };
  }

  pendingHandles.set(key, handle);

  return () => {
    const current = pendingHandles.get(key);
    if (current === handle) {
      pendingHandles.delete(key);
      cancelHandle(handle);
    }
  };
}

/**
 * Warm the primary API payloads for a target route on hover/focus intent.
 * Skips when explicitly signed out (`ownerId === null`), hidden, or Save-Data.
 */
export function prefetchRouteData(
  pathname: string,
  ownerId?: number | null
): void {
  if (ownerId === null || shouldSkipPrefetch()) return;

  const cleanPath = pathname.split("?")[0]?.split("#")[0] ?? "";
  const ownerSuffix = ownerId ? `:${ownerId}` : "";

  switch (cleanPath) {
    case "/dashboard":
      scheduleIdlePrefetch(
        `route:/dashboard${ownerSuffix}`,
        "/api/dashboard/bootstrap",
        {
          ttlMs: 15_000,
          staleMs: 120_000,
          storageKey: ownerId ? `dashboard_bootstrap:${ownerId}` : undefined,
        }
      );
      break;
    case "/goals":
    case "/quests":
      scheduleIdlePrefetch(`route:/goals:goals${ownerSuffix}`, "/api/goals", {
        ttlMs: 15_000,
        staleMs: 120_000,
      });
      scheduleIdlePrefetch(
        `route:/goals:quests${ownerSuffix}`,
        "/api/quests?all=true",
        { ttlMs: 15_000, staleMs: 120_000 }
      );
      break;
    case "/timer":
      scheduleIdlePrefetch(
        `route:/timer:subjects${ownerSuffix}`,
        "/api/subjects",
        { ttlMs: 30_000, staleMs: 120_000 }
      );
      scheduleIdlePrefetch(`route:/timer:quests${ownerSuffix}`, "/api/quests", {
        ttlMs: 15_000,
        staleMs: 120_000,
      });
      break;
    case "/inventory":
    case "/shop":
      if (ownerId) {
        scheduleIdlePrefetch(`route:/shop:${ownerId}`, "/api/shop", {
          ttlMs: 30_000,
          staleMs: 300_000,
          storageKey: `shop:data:${ownerId}`,
        });
      }
      break;
    case "/social":
      scheduleIdlePrefetch(`route:/social:friends${ownerSuffix}`, "/api/friends", {
        ttlMs: 15_000,
        staleMs: 120_000,
      });
      scheduleIdlePrefetch(
        `route:/social:conversations${ownerSuffix}`,
        "/api/conversations",
        { ttlMs: 15_000, staleMs: 120_000 }
      );
      break;
    case "/canvas":
    case "/notes":
      scheduleIdlePrefetch(
        `route:/notes:subjects${ownerSuffix}`,
        "/api/subjects",
        { ttlMs: 30_000, staleMs: 120_000 }
      );
      break;
    case "/calendar":
      scheduleIdlePrefetch(
        `route:/calendar:prefs${ownerSuffix}`,
        "/api/calendar/preferences",
        { ttlMs: 30_000, staleMs: 120_000 }
      );
      break;
    case "/settings/achievements":
      scheduleIdlePrefetch(
        `route:/settings/achievements${ownerSuffix}`,
        "/api/achievements",
        { ttlMs: 30_000, staleMs: 120_000 }
      );
      break;
    case "/settings/rankings":
      if (ownerId) {
        scheduleIdlePrefetch(
          `route:/settings/rankings:${ownerId}`,
          "/api/user/rankings?sortBy=level",
          {
            ttlMs: 30_000,
            staleMs: 120_000,
            storageKey: `rankings:${ownerId}:level`,
          }
        );
      }
      break;
    default:
      break;
  }
}
