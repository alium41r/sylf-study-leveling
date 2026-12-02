// Cached server data, and the states a screen shows for it. One object per read, created once, watched through useSyncExternalStore.
//
// What it guarantees. A read runs only while someone is watching, and walking away cancels it. What was loaded stays on screen while a
// fresher copy arrives, and stays through a failure, marked stale. A refresh that returns the same data keeps the same snapshot, so nothing
// re-renders. Nothing polls: reads repeat on invalidation, on reconnection and on return to the foreground, and only once they are older
// than their `ttlMs`. When a `cache` port is attached, successful reads persist per `ownerId` and hydrate immediately (stale-while-revalidate)
// on cold launch, while `clear` drops both memory and that owner's persisted cache at sign-out or account change.
import { BackendError } from "./errors";
import type { Connectivity } from "./connectivity";
import type { PerfCollector, ResourceCacheHit } from "./perf";

export type ResourceStatus = "idle" | "loading" | "ready" | "empty" | "offline" | "failed" | "signed-out";

export interface ResourceState<T> {
  status: ResourceStatus;
  /** The last good value, kept through refreshes and failures. */
  data: T | null;
  error: BackendError | null;
  /** True while `data` is older than what the server may hold: a refresh is running, disk SWR is revalidating, or the last refresh failed. */
  stale: boolean;
  updatedAt: number | null;
}

export interface Resource<T> {
  getSnapshot(): ResourceState<T>;
  subscribe(listener: () => void): () => void;
  /** Forces a read now, if someone is watching. Otherwise the next watcher gets one. */
  refresh(): void;
}

export interface ResourceDefinition<T> {
  key: string;
  load(signal: AbortSignal): Promise<T>;
  /** How long a value counts as fresh. */
  ttlMs?: number;
  isEmpty?(data: T): boolean;
  /** Mutations invalidate by tag. */
  tags?: readonly string[];
}

export interface CachedResourceRecord {
  key: string;
  ownerId: number;
  tags: string[];
  data: unknown;
  updatedAt: number;
  schemaVersion: number;
}

/** Platform-free persistence port structurally compatible with `@sylf/platform`'s `LocalCacheAdapter`. */
export interface ResourceCachePort {
  readonly backend?: "sqlite" | "indexeddb" | "memory";
  get(ownerId: number, key: string): Promise<CachedResourceRecord | null>;
  getMany(ownerId: number, keys: readonly string[]): Promise<Record<string, CachedResourceRecord>>;
  put(record: CachedResourceRecord): Promise<void>;
  putMany?(records: readonly CachedResourceRecord[]): Promise<void>;
  delete(ownerId: number, key: string): Promise<void>;
  deleteByOwner(ownerId: number): Promise<void>;
  clearAll(): Promise<void>;
}

export interface SeedResourceOptions {
  updatedAt?: number;
  tags?: readonly string[];
  persist?: boolean;
}

export interface SeedResourceItem {
  key: string;
  data: unknown;
  tags?: readonly string[];
  updatedAt?: number;
}

export interface ResourceStoreOptions {
  connectivity?: Connectivity;
  now?: () => number;
  perf?: PerfCollector;
  cache?: ResourceCachePort | null;
  getOwnerId?: () => number | null;
  schemaVersion?: number;
}

export interface ResourceStore {
  resource<T>(definition: ResourceDefinition<T>): Resource<T>;
  /** Loads hot keys from persisted local storage in a single batch so entries have data before components subscribe. */
  hydrate(ownerId: number, keys: readonly string[]): Promise<number>;
  /** Populates a single resource in memory (and optionally disk) without triggering a redundant fetch. */
  seed<T>(key: string, data: T, options?: SeedResourceOptions): void;
  /** Populates multiple resources atomically in memory and persists them in one batch transaction. */
  seedMany(items: readonly SeedResourceItem[], options?: { persist?: boolean }): void;
  /** Optimistically updates a resource in memory and writes through to persisted cache. */
  patch<T>(key: string, updater: (current: T | null) => T | null, options?: { tags?: readonly string[]; persist?: boolean }): void;
  invalidate(tag: string): void;
  /** Refreshes only the specifically named resource keys without triggering broad tag invalidation storms. */
  invalidateKeys(keys: readonly string[]): void;
  /** The app came back to the front. */
  wake(): void;
  /** Sign-out, or another account. Everything goes (memory + departing owner's persisted cache), and answers in flight are dropped. */
  clear(ownerIdToWipe?: number | null): void;
  /** Wipes persisted read cache cleanly without touching Notes or Timer Journal. */
  resetLocalCache(): Promise<void>;
  size(): number;
}

const DEFAULT_TTL_MS = 60_000;
const DEFAULT_SCHEMA_VERSION = 1;
const IDLE: ResourceState<never> = { status: "idle", data: null, error: null, stale: false, updatedAt: null };
/** Definitions nobody is watching are dropped oldest first past this, so the store cannot grow with every date a calendar visits. */
const MAX_UNWATCHED = 64;

const sameData = (left: unknown, right: unknown) => {
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
};

export function createResourceStore({
  connectivity,
  now = Date.now,
  perf,
  cache = null,
  getOwnerId,
  schemaVersion = DEFAULT_SCHEMA_VERSION,
}: ResourceStoreOptions = {}): ResourceStore {
  interface Entry {
    refresh(force: boolean, fromSubscribe?: boolean): void;
    reset(): void;
    applyHydrated(record: CachedResourceRecord): void;
    applySeed(data: unknown, updatedAt: number): void;
    applyPatch(updater: (current: unknown) => unknown): { changed: boolean; next: unknown; tags: readonly string[] };
    tags: readonly string[];
    watched(): boolean;
    touched: number;
    api: Resource<unknown>;
  }

  const entries = new Map<string, Entry>();
  /** Pre-hydrated disk records awaiting first `resource()` creation (stale-while-revalidate). */
  const hydrated = new Map<string, CachedResourceRecord>();
  /** Freshly seeded records awaiting first `resource()` creation (e.g. from `/api/native/home`). */
  const seeded = new Map<string, { data: unknown; updatedAt: number; tags: readonly string[] }>();
  let generation = 0;
  let touch = 0;
  let lastKnownOwnerId: number | null = getOwnerId?.() ?? null;

  const resolveOwnerId = (): number | null => {
    const owner = getOwnerId?.() ?? null;
    if (owner !== null) lastKnownOwnerId = owner;
    return owner;
  };

  const persistOne = (key: string, tags: readonly string[], data: unknown, updatedAt: number, ownerId: number | null) => {
    if (!cache || ownerId === null) return;
    void cache
      .put({
        key,
        ownerId,
        tags: [...tags],
        data,
        updatedAt,
        schemaVersion,
      })
      .catch(() => undefined);
  };

  const prune = () => {
    if (entries.size <= MAX_UNWATCHED) return;
    const idle = [...entries.entries()].filter(([, entry]) => !entry.watched()).sort((a, b) => a[1].touched - b[1].touched);
    for (const [key] of idle.slice(0, entries.size - MAX_UNWATCHED)) entries.delete(key);
  };

  function resource<T>(definition: ResourceDefinition<T>): Resource<T> {
    const existing = entries.get(definition.key);
    if (existing) {
      existing.touched = ++touch;
      return existing.api as Resource<T>;
    }

    const ttl = definition.ttlMs ?? DEFAULT_TTL_MS;
    const tags = definition.tags ?? [];
    let state: ResourceState<T> = IDLE;
    let flight: AbortController | null = null;
    let endWait: (() => void) | null = null;
    let networkGeneration = 0;
    let diskReadStarted = false;
    let pendingDiskPerf = false;
    const listeners = new Set<() => void>();

    const statusFor = (data: T): ResourceStatus => (definition.isEmpty?.(data) ? "empty" : "ready");
    const set = (next: ResourceState<T>) => {
      state = next;
      listeners.forEach((listener) => listener());
    };
    const stopWaiting = () => {
      endWait?.();
      endWait = null;
    };

    // Consume freshly seeded data first (wins over older pre-hydrated disk data).
    const preSeeded = seeded.get(definition.key);
    if (preSeeded) {
      seeded.delete(definition.key);
      hydrated.delete(definition.key);
      const data = preSeeded.data as T;
      state = { status: statusFor(data), data, error: null, stale: false, updatedAt: preSeeded.updatedAt };
      networkGeneration++;
    } else {
      const preHydrated = hydrated.get(definition.key);
      if (preHydrated && preHydrated.schemaVersion === schemaVersion) {
        const currentOwner = resolveOwnerId();
        if (currentOwner === null || preHydrated.ownerId === currentOwner) {
          hydrated.delete(definition.key);
          const data = preHydrated.data as T;
          state = { status: statusFor(data), data, error: null, stale: true, updatedAt: preHydrated.updatedAt };
          diskReadStarted = true;
          pendingDiskPerf = true;
        }
      }
    }

    const hydrateFromDisk = (ownerId: number) => {
      if (!cache || diskReadStarted || state.data !== null) return;
      diskReadStarted = true;
      const started = generation;
      const startedNetGen = networkGeneration;
      const diskStart = perf?.enabled ? perf.now() : null;
      void cache
        .get(ownerId, definition.key)
        .then((record) => {
          if (!record || record.schemaVersion !== schemaVersion) return;
          if (started !== generation || startedNetGen !== networkGeneration) return;
          if (state.data !== null) return;
          if (getOwnerId && getOwnerId() !== ownerId) return;
          const fromStatus = state.status;
          const data = record.data as T;
          const status = statusFor(data);
          set({ status, data, error: null, stale: true, updatedAt: record.updatedAt });
          if (diskStart !== null && perf?.enabled) {
            perf.recordResource({
              key: definition.key,
              tags,
              startMs: diskStart,
              subscribeToFirstDataMs: perf.now() - diskStart,
              cacheHit: "disk",
              staleServe: true,
              networkRefreshMs: null,
              fromStatus,
              toStatus: status,
            });
          }
        })
        .catch(() => undefined);
    };

    const run = async (staleServe: boolean, initialHit: ResourceCacheHit) => {
      flight?.abort();
      const controller = new AbortController();
      flight = controller;
      const started = generation;
      const ownerAtStart = resolveOwnerId();
      const fromStatus = state.status;
      const hadData = state.data !== null;
      const perfStart = perf?.enabled ? perf.now() : null;
      if (state.data === null && state.status !== "loading") set({ ...state, status: "loading", error: null });
      else if (state.data !== null && !state.stale) set({ ...state, stale: true });
      try {
        const data = await definition.load(controller.signal);
        if (started !== generation || flight !== controller) return;
        flight = null;
        stopWaiting();
        networkGeneration++;
        const updatedAt = now();
        const status = statusFor(data);
        const unchanged = state.data !== null && state.status === status && sameData(state.data, data);
        set({ status, data: unchanged ? state.data : data, error: null, stale: false, updatedAt });
        const ownerAtFinish = resolveOwnerId() ?? ownerAtStart;
        persistOne(definition.key, tags, data, updatedAt, ownerAtFinish);
        if (perfStart !== null && perf?.enabled) {
          const elapsed = perf.now() - perfStart;
          const hit: ResourceCacheHit = hadData ? initialHit : "none";
          perf.recordResource({
            key: definition.key,
            tags,
            startMs: perfStart,
            subscribeToFirstDataMs: hadData ? 0 : elapsed,
            cacheHit: hit,
            staleServe,
            networkRefreshMs: elapsed,
            fromStatus,
            toStatus: status,
          });
        }
      } catch (thrown) {
        if (started !== generation || flight !== controller) return;
        flight = null;
        const error = thrown instanceof BackendError ? thrown : new BackendError("server", "Sylf had a problem. Try again shortly.");
        if (error.kind === "cancelled") {
          const nextStatus = state.data === null ? "idle" : state.status;
          set({ ...state, status: nextStatus, stale: false });
          if (perfStart !== null && perf?.enabled) {
            perf.recordResource({
              key: definition.key,
              tags,
              startMs: perfStart,
              subscribeToFirstDataMs: hadData ? 0 : null,
              cacheHit: hadData ? initialHit : "none",
              staleServe,
              networkRefreshMs: perf.now() - perfStart,
              fromStatus,
              toStatus: nextStatus,
            });
          }
          return;
        }
        const status: ResourceStatus = error.kind === "signed-out" ? "signed-out" : error.kind === "offline" ? "offline" : "failed";
        set({ ...state, status, error, stale: state.data !== null });
        if (perfStart !== null && perf?.enabled) {
          perf.recordResource({
            key: definition.key,
            tags,
            startMs: perfStart,
            subscribeToFirstDataMs: hadData ? 0 : null,
            cacheHit: hadData ? initialHit : "none",
            staleServe,
            networkRefreshMs: perf.now() - perfStart,
            fromStatus,
            toStatus: status,
          });
        }
        if (status === "offline" && listeners.size && connectivity && !endWait) endWait = connectivity.wait();
      }
    };

    const entry: Entry = {
      tags,
      touched: ++touch,
      watched: () => listeners.size > 0,
      applyHydrated(record) {
        if (state.data !== null || networkGeneration > 0 || record.schemaVersion !== schemaVersion) return;
        diskReadStarted = true;
        const fromStatus = state.status;
        const data = record.data as T;
        const status = statusFor(data);
        set({ status, data, error: null, stale: true, updatedAt: record.updatedAt });
        if (listeners.size === 0) {
          pendingDiskPerf = true;
        } else if (perf?.enabled) {
          perf.recordResource({
            key: definition.key,
            tags,
            startMs: perf.now(),
            subscribeToFirstDataMs: 0,
            cacheHit: "disk",
            staleServe: true,
            networkRefreshMs: null,
            fromStatus,
            toStatus: status,
          });
        }
      },
      applySeed(raw, updatedAt) {
        flight?.abort();
        flight = null;
        stopWaiting();
        networkGeneration++;
        pendingDiskPerf = false;
        const fromStatus = state.status;
        const hadData = state.data !== null;
        const data = raw as T;
        const status = statusFor(data);
        const unchanged = state.data !== null && state.status === status && sameData(state.data, data);
        set({ status, data: unchanged ? state.data : data, error: null, stale: false, updatedAt });
        if (perf?.enabled && (listeners.size > 0 || !hadData)) {
          perf.recordResource({
            key: definition.key,
            tags,
            startMs: perf.now(),
            subscribeToFirstDataMs: 0,
            cacheHit: hadData ? "memory" : "none",
            staleServe: false,
            networkRefreshMs: 0,
            fromStatus,
            toStatus: status,
          });
        }
      },
      applyPatch(updater) {
        const next = updater(state.data);
        if (next === null) {
          flight?.abort();
          flight = null;
          stopWaiting();
          networkGeneration++;
          pendingDiskPerf = false;
          if (state !== IDLE) set(IDLE);
          return { changed: true, next: null, tags };
        }
        networkGeneration++;
        pendingDiskPerf = false;
        const data = next as T;
        const status = statusFor(data);
        const updatedAt = now();
        set({ status, data, error: null, stale: state.stale, updatedAt });
        return { changed: true, next: data, tags };
      },
      refresh(force, fromSubscribe = false) {
        if (!listeners.size) {
          if (force) {
            state = state.data === null ? state : { ...state, updatedAt: 0 };
          }
          return;
        }
        if (fromSubscribe && pendingDiskPerf) {
          pendingDiskPerf = false;
          if (perf?.enabled) {
            perf.recordResource({
              key: definition.key,
              tags,
              startMs: perf.now(),
              subscribeToFirstDataMs: 0,
              cacheHit: "disk",
              staleServe: true,
              networkRefreshMs: null,
              fromStatus: "idle",
              toStatus: state.status,
            });
          }
        }
        if (state.data === null) {
          const ownerId = resolveOwnerId();
          if (ownerId !== null) hydrateFromDisk(ownerId);
        }
        const fresh = !state.stale && state.updatedAt !== null && now() - state.updatedAt < ttl;
        if (force || !fresh) {
          const initialHit: ResourceCacheHit = state.data !== null ? (state.stale && networkGeneration === 0 ? "disk" : "memory") : "none";
          void run(state.data !== null, initialHit);
        } else if (fromSubscribe && state.data !== null && perf?.enabled) {
          perf.recordResource({
            key: definition.key,
            tags,
            startMs: perf.now(),
            subscribeToFirstDataMs: 0,
            cacheHit: "memory",
            staleServe: false,
            networkRefreshMs: null,
            fromStatus: state.status,
            toStatus: state.status,
          });
        }
      },
      reset() {
        flight?.abort();
        flight = null;
        stopWaiting();
        diskReadStarted = false;
        pendingDiskPerf = false;
        if (state !== IDLE) set(IDLE);
      },
      api: {
        getSnapshot: () => state as ResourceState<unknown>,
        subscribe(listener) {
          listeners.add(listener);
          if (listeners.size === 1) {
            entry.refresh(false, true);
          } else if (state.data !== null && perf?.enabled) {
            perf.recordResource({
              key: definition.key,
              tags,
              startMs: perf.now(),
              subscribeToFirstDataMs: 0,
              cacheHit: state.stale && networkGeneration === 0 ? "disk" : "memory",
              staleServe: state.stale,
              networkRefreshMs: null,
              fromStatus: state.status,
              toStatus: state.status,
            });
          }
          return () => {
            listeners.delete(listener);
            if (listeners.size) return;
            // Walking away cancels the read, and stops asking whether the network came back on this one's behalf.
            stopWaiting();
            if (flight) {
              flight.abort();
              flight = null;
              if (state.status === "loading") state = { ...state, status: "idle" };
              else if (state.stale && networkGeneration > 0) state = { ...state, stale: false };
            }
          };
        },
        refresh() {
          entry.refresh(true);
        },
      },
    };
    entries.set(definition.key, entry);
    prune();
    return entry.api as Resource<T>;
  }

  // Coming back online re-reads whatever was left waiting, however fresh its last good value looks.
  let online = connectivity?.state() !== "offline";
  connectivity?.subscribe(() => {
    const back = connectivity.state() === "online";
    if (back && !online) entries.forEach((entry) => entry.refresh(true));
    online = back;
  });

  return {
    resource,
    async hydrate(ownerId, keys) {
      if (!cache || keys.length === 0) return 0;
      lastKnownOwnerId = ownerId;
      const started = generation;
      try {
        const records = await cache.getMany(ownerId, keys);
        if (started !== generation) return 0;
        const currentOwner = getOwnerId?.() ?? null;
        if (currentOwner !== null && currentOwner !== ownerId) return 0;
        let loaded = 0;
        for (const key of Object.keys(records)) {
          const rec = records[key];
          if (!rec || rec.schemaVersion !== schemaVersion || rec.ownerId !== ownerId) continue;
          if (seeded.has(key)) continue;
          const existing = entries.get(key);
          if (existing) {
            existing.applyHydrated(rec);
          } else {
            hydrated.set(key, rec);
          }
          loaded++;
        }
        return loaded;
      } catch {
        return 0;
      }
    },
    seed(key, data, options = {}) {
      const updatedAt = options.updatedAt ?? now();
      const tags = options.tags ?? [];
      hydrated.delete(key);
      const existing = entries.get(key);
      if (existing) {
        existing.applySeed(data, updatedAt);
      } else {
        seeded.set(key, { data, updatedAt, tags });
      }
      if (options.persist !== false) {
        const effectiveTags = tags.length > 0 ? tags : existing?.tags ?? [];
        persistOne(key, effectiveTags, data, updatedAt, resolveOwnerId());
      }
    },
    seedMany(items, options = {}) {
      if (items.length === 0) return;
      const defaultTime = now();
      const ownerId = resolveOwnerId();
      const toPersist: CachedResourceRecord[] = [];
      for (const item of items) {
        const updatedAt = item.updatedAt ?? defaultTime;
        const tags = item.tags ?? [];
        hydrated.delete(item.key);
        const existing = entries.get(item.key);
        if (existing) {
          existing.applySeed(item.data, updatedAt);
        } else {
          seeded.set(item.key, { data: item.data, updatedAt, tags });
        }
        if (options.persist !== false && cache && ownerId !== null) {
          const effectiveTags = tags.length > 0 ? tags : existing?.tags ?? [];
          toPersist.push({
            key: item.key,
            ownerId,
            tags: [...effectiveTags],
            data: item.data,
            updatedAt,
            schemaVersion,
          });
        }
      }
      if (toPersist.length > 0 && cache) {
        if (typeof cache.putMany === "function") {
          void cache.putMany(toPersist).catch(() => undefined);
        } else {
          for (const rec of toPersist) void cache.put(rec).catch(() => undefined);
        }
      }
    },
    patch(key, updater, options = {}) {
      const ownerId = resolveOwnerId();
      const existing = entries.get(key);
      if (existing) {
        const { next, tags } = existing.applyPatch(updater as (current: unknown) => unknown);
        if (options.persist !== false && cache && ownerId !== null) {
          if (next === null) {
            void cache.delete(ownerId, key).catch(() => undefined);
          } else {
            const effectiveTags = options.tags?.length ? options.tags : tags;
            persistOne(key, effectiveTags, next, now(), ownerId);
          }
        }
        return;
      }
      const currentEntry = seeded.get(key) ?? hydrated.get(key) ?? null;
      const currentData = (currentEntry ? currentEntry.data : null) as never;
      const next = updater(currentData);
      hydrated.delete(key);
      if (next === null) {
        seeded.delete(key);
        if (options.persist !== false && cache && ownerId !== null) {
          void cache.delete(ownerId, key).catch(() => undefined);
        }
        return;
      }
      const updatedAt = now();
      const effectiveTags = options.tags?.length ? options.tags : currentEntry?.tags ?? [];
      seeded.set(key, { data: next, updatedAt, tags: effectiveTags });
      if (options.persist !== false) {
        persistOne(key, effectiveTags, next, updatedAt, ownerId);
      }
    },
    invalidate(tag) {
      entries.forEach((entry) => {
        if (entry.tags.includes(tag)) entry.refresh(true);
      });
      // Drop matching staged seeds so a later subscriber won't consume a stale pre-seed.
      seeded.forEach((value, key) => {
        if (value.tags.includes(tag)) seeded.delete(key);
      });
    },
    invalidateKeys(keys) {
      if (keys.length === 0) return;
      const unique = new Set(keys);
      for (const key of unique) {
        const entry = entries.get(key);
        if (entry) entry.refresh(true);
        seeded.delete(key);
        hydrated.delete(key);
      }
    },
    wake() {
      connectivity?.wake();
      entries.forEach((entry) => entry.refresh(false));
    },
    clear(ownerIdToWipe) {
      generation++;
      const ownerToWipe = ownerIdToWipe !== undefined ? ownerIdToWipe : (getOwnerId?.() ?? lastKnownOwnerId);
      lastKnownOwnerId = null;
      hydrated.clear();
      seeded.clear();
      entries.forEach((entry) => entry.reset());
      entries.clear();
      if (cache && ownerToWipe !== null && ownerToWipe !== undefined) {
        void cache.deleteByOwner(ownerToWipe).catch(() => undefined);
      }
    },
    async resetLocalCache() {
      generation++;
      hydrated.clear();
      seeded.clear();
      const watchedEntries: Entry[] = [];
      for (const [key, entry] of entries) {
        entry.reset();
        if (entry.watched()) watchedEntries.push(entry);
        else entries.delete(key);
      }
      if (cache) await cache.clearAll().catch(() => undefined);
      for (const entry of watchedEntries) entry.refresh(true);
    },
    size: () => entries.size,
  };
}
