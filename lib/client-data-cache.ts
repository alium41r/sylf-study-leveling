// ============================================================================
// Client-side stale-while-revalidate (SWR) fetch cache.
// ============================================================================
// Hot reads/writes use an in-memory Map synchronously (zero blocking
// localStorage JSON.parse on the hot path or during invalidations).
// Persistable entries are backed asynchronously per authenticated ownerId in
// IndexedDB (`lib/client-idb-cache.ts`) and hydrated on sign-in / owner bind.
// ============================================================================

import { resolveApiUrl } from "./api-transport";
import {
  clearAllIdbCache,
  deleteIdbKeys,
  deleteIdbMatchingFragments,
  readIdbEntriesForOwner,
  writeIdbEntry,
} from "./client-idb-cache";
import { invalidateNotesAccess } from "./notes/session";

interface CacheEntry {
  data: unknown;
  fetchedAt: number;
  url?: string;
}

interface InflightTarget {
  cacheKey: string;
  url: string;
  storageKey?: string;
  epoch: number;
  generation: number;
}

interface InflightGroup {
  promise: Promise<unknown>;
  canonicalKey: string | null;
  targets: InflightTarget[];
}

const memoryCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const inflightUrls = new Map<string, string>();
const inflightByCanonicalUrl = new Map<string, InflightGroup>();
const generations = new Map<string, number>();
const subscribers = new Map<string, Set<(data: unknown) => void>>();
const inflightCallbacks = new Map<string, Set<(data: unknown) => void>>();
const clearHooks = new Set<() => void>();

const MAX_MEMORY_ENTRIES = 200;

// S3: never persist these endpoints to IndexedDB — they contain private
// AI content (daily briefings, insights, system chat transcripts) that must not
// outlive the session on a shared device. They still benefit from the in-memory cache.
const NO_PERSIST_FRAGMENTS = [
  "briefing",
  "insights",
  "ai-memory",
  "ai-insight",
  "planner",
  "pixel-creations",
  "sys-msgs",
  "system-messages",
];

let sessionEpoch = 0;
let activeOwnerId: number | null = null;
let legacyLocalStorageCleaned = false;

function isPersistable(key: string): boolean {
  const k = key.toLowerCase();
  return !NO_PERSIST_FRAGMENTS.some((f) => k.includes(f));
}

function canPersistEntry(cacheKey: string, url?: string): boolean {
  return (
    activeOwnerId !== null &&
    isPersistable(cacheKey) &&
    (!url || isPersistable(url))
  );
}

const BOOTSTRAP_PERSIST_FRAGMENTS = [
  "dashboard/bootstrap",
  "dashboard_bootstrap",
  "native/home",
];

function sanitizeEntryForPersistence(cacheKey: string, entry: CacheEntry): CacheEntry {
  const keyLower = cacheKey.toLowerCase();
  const urlLower = (entry.url ?? "").toLowerCase();
  const isBootstrap = BOOTSTRAP_PERSIST_FRAGMENTS.some(
    (f) => keyLower.includes(f) || urlLower.includes(f),
  );
  if (!isBootstrap || !entry.data || typeof entry.data !== "object" || Array.isArray(entry.data)) {
    return entry;
  }

  const record = entry.data as Record<string, unknown>;
  const sanitizedData: Record<string, unknown> = { ...record };
  if ("briefing" in sanitizedData) sanitizedData.briefing = null;
  if ("insights" in sanitizedData) sanitizedData.insights = [];
  if ("systemMessages" in sanitizedData) delete sanitizedData.systemMessages;
  if ("aiMemory" in sanitizedData) delete sanitizedData.aiMemory;

  return {
    ...entry,
    data: sanitizedData,
  };
}

function isSamePayload(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function isGetRequest(init?: RequestInit): boolean {
  const method = init?.method ? init.method.toUpperCase() : "GET";
  return method === "GET" && init?.body === undefined;
}

function notifySubscribers(keyOrUrl: string, data: unknown, url?: string): void {
  const keysToNotify = !url || keyOrUrl === url ? [keyOrUrl] : [keyOrUrl, url];
  for (const notifyKey of keysToNotify) {
    const subs = subscribers.get(notifyKey);
    if (!subs) continue;
    for (const sub of subs) {
      try {
        sub(data);
      } catch {
        // ignore listener error
      }
    }
  }
}

function invalidateInflightKey(key: string): void {
  generations.set(key, (generations.get(key) ?? 0) + 1);
  inflight.delete(key);
  const url = inflightUrls.get(key);
  inflightUrls.delete(key);
  inflightCallbacks.delete(key);
  if (url) {
    const canonical = resolveApiUrl(url);
    const group = inflightByCanonicalUrl.get(canonical);
    if (group) {
      group.targets = group.targets.filter((t) => t.cacheKey !== key);
      if (group.targets.length === 0) {
        inflightByCanonicalUrl.delete(canonical);
      }
    }
  }
}

function resetMemoryAndInflight(): void {
  memoryCache.clear();
  for (const key of inflight.keys()) {
    generations.set(key, (generations.get(key) ?? 0) + 1);
  }
  inflight.clear();
  inflightUrls.clear();
  inflightByCanonicalUrl.clear();
  inflightCallbacks.clear();
}

function cleanupLegacyLocalStorageOnce(): void {
  if (legacyLocalStorageCleaned || typeof window === "undefined") return;
  legacyLocalStorageCleaned = true;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith("sylf_cache:")) {
        doomed.push(key);
      }
    }
    for (const key of doomed) window.localStorage.removeItem(key);
  } catch {
    // Quota/corruption — nothing critical.
  }
}

function pruneMemory(): void {
  if (memoryCache.size <= MAX_MEMORY_ENTRIES) return;
  const entries = [...memoryCache.entries()].sort(
    (a, b) => a[1].fetchedAt - b[1].fetchedAt
  );
  for (const [key] of entries.slice(0, memoryCache.size - MAX_MEMORY_ENTRIES)) {
    memoryCache.delete(key);
  }
}

export function onClientCacheClear(listener: () => void): () => void {
  clearHooks.add(listener);
  return () => {
    clearHooks.delete(listener);
  };
}

export function getClientSessionEpoch(): number {
  return sessionEpoch;
}

export function getClientCacheOwner(): number | null {
  return activeOwnerId;
}

/**
 * Bind the cache to the active authenticated owner (`ownerId`) or `null` when signed out.
 * Switching owners synchronously clears `memoryCache` and bumps `sessionEpoch`, then
 * asynchronously hydrates persistable IndexedDB entries for the new owner.
 */
export async function setClientCacheOwner(ownerId: number | null): Promise<void> {
  if (ownerId === activeOwnerId) return;

  activeOwnerId = ownerId;
  sessionEpoch++;
  resetMemoryAndInflight();

  if (ownerId === null) return;

  cleanupLegacyLocalStorageOnce();
  const epoch = sessionEpoch;
  const targetOwner = ownerId;

  const entries = await readIdbEntriesForOwner(targetOwner);
  if (sessionEpoch !== epoch || activeOwnerId !== targetOwner) return;

  const hydratedKeys: Array<{ cacheKey: string; data: unknown; url?: string }> = [];
  for (const item of entries) {
    if (!isPersistable(item.cacheKey) || (item.url && !isPersistable(item.url))) {
      continue;
    }
    const existing = memoryCache.get(item.cacheKey);
    if (existing && existing.fetchedAt >= item.fetchedAt) {
      continue;
    }
    memoryCache.set(item.cacheKey, {
      data: item.data,
      fetchedAt: item.fetchedAt,
      ...(item.url ? { url: item.url } : {}),
    });
    if (!existing || !isSamePayload(existing.data, item.data)) {
      hydratedKeys.push({ cacheKey: item.cacheKey, data: item.data, url: item.url });
    }
  }
  pruneMemory();

  for (const loaded of hydratedKeys) {
    notifySubscribers(loaded.cacheKey, loaded.data, loaded.url);
  }
}

/** Clear every client-side cache key that carries user data (S3 logout hygiene). */
export function clearClientCache(): void {
  sessionEpoch++;
  activeOwnerId = null;
  resetMemoryAndInflight();
  invalidateNotesAccess();

  for (const hook of clearHooks) {
    try {
      hook();
    } catch {
      // ignore hook failure
    }
  }

  void clearAllIdbCache();

  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("calendar-session-ended"));
  try {
    const doomed: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith("sylf_cache:") ||
          key === "sylf_cached_weekly_quest" ||
          key.startsWith("focus_scratchpad") ||
          key.startsWith("focus_notes") ||
          key.startsWith("pixel_studio:") ||
          key.startsWith("sylf_calendar_") ||
          key.startsWith("sylf.web.workspace.") ||
          key.startsWith("sylf.web.sylvie."))
      ) {
        doomed.push(key);
      }
    }
    for (const key of doomed) window.localStorage.removeItem(key);
  } catch {
    // Quota/corruption — nothing critical.
  }
}

export interface FetchCachedOptions<T = unknown> {
  /** Responses younger than this are returned without any network request. */
  ttlMs?: number;
  /** Responses older than `ttlMs` but younger than this are replayed instantly and revalidated in the background. */
  staleMs?: number;
  /** Optional cache key override (e.g., owner-scoped key) so the first paint is instant after hydration. */
  storageKey?: string;
  /** Bypass the cache completely and fetch fresh from network. */
  forceFresh?: boolean;
  /** Optional callback invoked if a background stale-while-revalidate refresh produces updated data. */
  onUpdate?: (data: T) => void;
}

/**
 * Subscribe to cache updates for a given cacheKey (`storageKey || url`).
 * Returns an unsubscribe function.
 */
export function subscribeClientCache<T = unknown>(
  keyOrUrl: string,
  listener: (data: T) => void
): () => void {
  let set = subscribers.get(keyOrUrl);
  if (!set) {
    set = new Set();
    subscribers.set(keyOrUrl, set);
  }
  const wrapped = listener as (data: unknown) => void;
  set.add(wrapped);
  return () => {
    const current = subscribers.get(keyOrUrl);
    if (!current) return;
    current.delete(wrapped);
    if (current.size === 0) subscribers.delete(keyOrUrl);
  };
}

/**
 * Synchronously read a warm cached entry (including staleness metadata) from
 * `memoryCache` without starting a network request or touching `localStorage`.
 */
export function readCachedEntry<T = unknown>(
  url: string,
  opts: Pick<FetchCachedOptions<T>, "ttlMs" | "staleMs" | "storageKey"> = {}
): { data: T; stale: boolean; fetchedAt: number } | null {
  const { ttlMs = 10_000, staleMs = 60_000, storageKey } = opts;
  const cacheKey = storageKey || url;
  const entry = memoryCache.get(cacheKey);
  if (!entry) return null;
  const age = Date.now() - entry.fetchedAt;
  if (age >= staleMs) return null;
  return {
    data: entry.data as T,
    stale: age >= ttlMs,
    fetchedAt: entry.fetchedAt,
  };
}

/**
 * Synchronously read a warm cached value from `memoryCache` without starting
 * a network request. Useful for seeding initial component state.
 */
export function readCachedJSON<T = unknown>(
  url: string,
  opts: Pick<FetchCachedOptions<T>, "staleMs" | "storageKey"> = {}
): T | null {
  const { staleMs = 60_000, storageKey } = opts;
  const cacheKey = storageKey || url;
  const entry = memoryCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt < staleMs) {
    return entry.data as T;
  }
  return null;
}

/**
 * Populate a cache key in `memoryCache` (and IndexedDB if persistable & bound to an owner)
 * without triggering a network request, notifying subscribers if changed.
 */
export function seedClientCache<T>(
  keyOrUrl: string,
  data: T,
  opts?: { url?: string; fetchedAt?: number; persist?: boolean }
): void {
  const fetchedAt = opts?.fetchedAt ?? Date.now();
  const url = opts?.url;
  const previous = memoryCache.get(keyOrUrl);
  const changed = !previous || !isSamePayload(previous.data, data);

  const entry: CacheEntry = {
    data,
    fetchedAt,
    ...(url !== undefined ? { url } : previous?.url !== undefined ? { url: previous.url } : {}),
  };
  memoryCache.set(keyOrUrl, entry);
  pruneMemory();

  if (opts?.persist !== false && canPersistEntry(keyOrUrl, entry.url)) {
    void writeIdbEntry(activeOwnerId!, keyOrUrl, sanitizeEntryForPersistence(keyOrUrl, entry));
  }

  if (changed) {
    notifySubscribers(keyOrUrl, data, entry.url);
  }
}

/**
 * Synchronously patch a cached value in `memoryCache` (and IDB if persistable),
 * notify subscribers, and return a safe `rollback()` restoring the previous value
 * (or deleting if it was previously absent).
 */
export function patchClientCache<T>(
  keyOrUrl: string,
  updater: (current: T | undefined) => T
): { previous: T | undefined; rollback: () => void } {
  const epochAtPatch = sessionEpoch;
  const ownerAtPatch = activeOwnerId;
  const previousEntry = memoryCache.get(keyOrUrl);
  const hadEntry = previousEntry !== undefined;
  const previous = hadEntry ? (previousEntry.data as T) : undefined;
  const nextData = updater(previous);

  const nextEntry: CacheEntry = {
    data: nextData,
    fetchedAt: Date.now(),
    ...(previousEntry?.url !== undefined ? { url: previousEntry.url } : {}),
  };
  memoryCache.set(keyOrUrl, nextEntry);
  pruneMemory();

  if (canPersistEntry(keyOrUrl, nextEntry.url)) {
    void writeIdbEntry(activeOwnerId!, keyOrUrl, sanitizeEntryForPersistence(keyOrUrl, nextEntry));
  }

  if (!hadEntry || !isSamePayload(previous, nextData)) {
    notifySubscribers(keyOrUrl, nextData, nextEntry.url);
  }

  let rolledBack = false;
  const rollback = () => {
    if (rolledBack) return;
    rolledBack = true;
    if (sessionEpoch !== epochAtPatch || activeOwnerId !== ownerAtPatch) return;

    if (hadEntry && previousEntry) {
      memoryCache.set(keyOrUrl, previousEntry);
      if (canPersistEntry(keyOrUrl, previousEntry.url)) {
        void writeIdbEntry(
          activeOwnerId!,
          keyOrUrl,
          sanitizeEntryForPersistence(keyOrUrl, previousEntry),
        );
      }
      notifySubscribers(keyOrUrl, previousEntry.data, previousEntry.url);
    } else {
      memoryCache.delete(keyOrUrl);
      if (activeOwnerId !== null && isPersistable(keyOrUrl)) {
        void deleteIdbKeys(activeOwnerId, [keyOrUrl]);
      }
    }
  };

  return { previous, rollback };
}

/** Share only an outstanding read, retaining neither a stale value nor storage.
 * Reuses the same logout/invalidation generations as cached application reads. */
export function shareClientRead<T>(key: string, load: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const epoch = sessionEpoch;
  const generation = generations.get(key) ?? 0;
  const request = Promise.resolve()
    .then(load)
    .then((value) => {
      if (sessionEpoch !== epoch || (generations.get(key) ?? 0) !== generation) {
        throw new Error("CLIENT_READ_INVALIDATED");
      }
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

/** Narrow invalidation for exact cache keys (deletes from memory + IDB and bumps generations). */
export function invalidateClientKeys(exactKeys: readonly string[]): void {
  if (exactKeys.length === 0) return;
  const keys = [...new Set(exactKeys)];
  for (const key of keys) {
    memoryCache.delete(key);
    invalidateInflightKey(key);
  }
  if (activeOwnerId !== null) {
    void deleteIdbKeys(activeOwnerId, keys);
  }
}

/** Invalidate client-side cache entries matching a URL or key fragment. */
export function invalidateClientCache(urlOrPrefix: string): void {
  invalidateClientCaches([urlOrPrefix]);
}

/** One invalidation pass; never starts a fetch. Ignore stale in-flight responses. */
export function invalidateClientCaches(fragments: readonly string[]): void {
  if (fragments.length === 0) return;
  const matchedKeys: string[] = [];
  for (const key of new Set([...memoryCache.keys(), ...inflight.keys()])) {
    const associatedUrl = memoryCache.get(key)?.url ?? inflightUrls.get(key) ?? "";
    if (
      fragments.some(
        (fragment) => key.includes(fragment) || associatedUrl.includes(fragment)
      )
    ) {
      matchedKeys.push(key);
      memoryCache.delete(key);
      invalidateInflightKey(key);
    }
  }
  if (activeOwnerId !== null) {
    if (matchedKeys.length > 0) {
      void deleteIdbKeys(activeOwnerId, matchedKeys);
    }
    void deleteIdbMatchingFragments(activeOwnerId, fragments);
  }
}

/**
 * Fetch JSON with a stale-while-revalidate cache. Returns the cached payload
 * immediately when available (and revalidates in the background), otherwise
 * waits for the network. Returns `null` only when the request fails and there
 * is no cached fallback — callers should keep their previous state in that case.
 */
export async function fetchCachedJSON<T = unknown>(
  url: string,
  init?: RequestInit,
  opts: FetchCachedOptions<T> = {}
): Promise<T | null> {
  const { ttlMs = 10_000, staleMs = 60_000, storageKey, forceFresh = false, onUpdate } = opts;
  const now = Date.now();
  const cacheKey = storageKey || url;

  if (!forceFresh) {
    const entry = memoryCache.get(cacheKey);
    if (entry) {
      if (!entry.url) entry.url = url;
      const age = now - entry.fetchedAt;
      if (age < ttlMs) {
        return entry.data as T;
      }
      if (age < staleMs) {
        // Stale but usable: paint now, refresh in the background and notify if changed.
        void doFetch(url, init, storageKey, onUpdate as ((data: unknown) => void) | undefined);
        return entry.data as T;
      }
    }
  } else {
    if (inflight.has(cacheKey)) {
      invalidateInflightKey(cacheKey);
    }
    if (isGetRequest(init)) {
      const canonical = resolveApiUrl(url);
      const existingGroup = inflightByCanonicalUrl.get(canonical);
      if (existingGroup) {
        for (const target of [...existingGroup.targets]) {
          invalidateInflightKey(target.cacheKey);
        }
        inflightByCanonicalUrl.delete(canonical);
      }
    }
  }

  return (await doFetch(url, init, storageKey)) as T | null;
}

function registerInflightCallback(cacheKey: string, cb?: (data: unknown) => void) {
  if (!cb) return;
  let set = inflightCallbacks.get(cacheKey);
  if (!set) {
    set = new Set();
    inflightCallbacks.set(cacheKey, set);
  }
  set.add(cb);
}

function doFetch(
  url: string,
  init?: RequestInit,
  storageKey?: string,
  onBackgroundUpdate?: (data: unknown) => void
): Promise<unknown> {
  const cacheKey = storageKey || url;
  const canDedupeCanonical = isGetRequest(init);
  const canonicalKey = canDedupeCanonical ? resolveApiUrl(url) : null;

  registerInflightCallback(cacheKey, onBackgroundUpdate);

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  if (canonicalKey) {
    const existingGroup = inflightByCanonicalUrl.get(canonicalKey);
    if (existingGroup) {
      const targetAlreadyTracked = existingGroup.targets.some(
        (t) => t.cacheKey === cacheKey
      );
      if (!targetAlreadyTracked) {
        existingGroup.targets.push({
          cacheKey,
          url,
          storageKey,
          epoch: sessionEpoch,
          generation: generations.get(cacheKey) ?? 0,
        });
      }
      inflight.set(cacheKey, existingGroup.promise);
      inflightUrls.set(cacheKey, url);
      return existingGroup.promise;
    }
  }

  const initialTarget: InflightTarget = {
    cacheKey,
    url,
    storageKey,
    epoch: sessionEpoch,
    generation: generations.get(cacheKey) ?? 0,
  };

  const group: InflightGroup = {
    promise: Promise.resolve(null),
    canonicalKey,
    targets: [initialTarget],
  };

  const previousByKey = new Map<string, CacheEntry | undefined>();
  previousByKey.set(cacheKey, memoryCache.get(cacheKey));

  inflightUrls.set(cacheKey, url);

  const request = (async () => {
    try {
      const resolvedUrl = canonicalKey ?? resolveApiUrl(url);
      // Do not attach a single caller's AbortSignal to a shared/deduplicated GET request;
      // otherwise React StrictMode unmount cleanup aborts the in-flight fetch for the remounted caller.
      const fetchInit: RequestInit = canDedupeCanonical && init?.signal
        ? (() => {
            const rest: RequestInit = { ...init };
            delete rest.signal;
            return rest;
          })()
        : (init ?? {});
      const res = await fetch(resolvedUrl, { credentials: "include", ...fetchInit, cache: "no-store" });
      if (!res.ok) {
        if (res.status === 401 && activeOwnerId !== null) {
          clearClientCache();
        }
        throw new Error(`Request failed with status ${res.status}`);
      }
      const data = await res.json();
      const fetchedAt = Date.now();
      let anyValidTarget = false;

      for (const target of group.targets) {
        if (
          sessionEpoch !== target.epoch ||
          (generations.get(target.cacheKey) ?? 0) !== target.generation
        ) {
          continue;
        }
        anyValidTarget = true;
        const previousEntry = previousByKey.has(target.cacheKey)
          ? previousByKey.get(target.cacheKey)
          : memoryCache.get(target.cacheKey);
        const entry: CacheEntry = { data, fetchedAt, url: target.url };
        memoryCache.set(target.cacheKey, entry);

        // S3: sensitive endpoints stay memory-only even when a storageKey was requested;
        // bootstrap responses also strip briefing/insights before writing to IDB.
        if (canPersistEntry(target.cacheKey, target.url) && isGetRequest(init)) {
          void writeIdbEntry(
            activeOwnerId!,
            target.cacheKey,
            sanitizeEntryForPersistence(target.cacheKey, entry),
          );
        }

        const changed = !previousEntry || !isSamePayload(previousEntry.data, data);
        const callbacks = inflightCallbacks.get(target.cacheKey);
        inflightCallbacks.delete(target.cacheKey);
        if (changed && callbacks) {
          for (const cb of callbacks) {
            try {
              cb(data);
            } catch {
              // ignore listener error
            }
          }
        }
        if (changed) {
          notifySubscribers(target.cacheKey, data, target.url);
        }
      }

      if (!anyValidTarget) return null;
      pruneMemory();
      return data;
    } catch {
      // Errors are never cached. Callers fall back to their previous state.
      return null;
    } finally {
      for (const target of group.targets) {
        if (
          sessionEpoch === target.epoch &&
          (generations.get(target.cacheKey) ?? 0) === target.generation
        ) {
          if (inflight.get(target.cacheKey) === group.promise) {
            inflight.delete(target.cacheKey);
          }
          inflightUrls.delete(target.cacheKey);
          inflightCallbacks.delete(target.cacheKey);
        }
      }
      if (group.canonicalKey && inflightByCanonicalUrl.get(group.canonicalKey) === group) {
        inflightByCanonicalUrl.delete(group.canonicalKey);
      }
    }
  })();

  group.promise = request;
  inflight.set(cacheKey, request);
  if (canonicalKey) {
    inflightByCanonicalUrl.set(canonicalKey, group);
  }
  return request;
}
