import { describe, expect, it, vi } from "vitest";
import { BackendError } from "./errors";
import { createBackend } from "./compose";
import { createConnectivity } from "./connectivity";
import type { AuthGateway } from "./gateway";
import { createPerfCollector } from "./perf";
import { createResourceStore, type CachedResourceRecord, type ResourceCachePort } from "./resources";

function createTestCache(options: { getDelayMs?: number } = {}): ResourceCachePort & {
  putMany(records: readonly CachedResourceRecord[]): Promise<void>;
  dump(): CachedResourceRecord[];
} {
  const rows = new Map<string, CachedResourceRecord>();
  const keyOf = (ownerId: number, key: string) => `${ownerId}:${key}`;
  const delay = () => (options.getDelayMs ? new Promise<void>((r) => setTimeout(r, options.getDelayMs)) : Promise.resolve());
  return {
    backend: "memory",
    async get(ownerId, key) {
      await delay();
      const row = rows.get(keyOf(ownerId, key));
      return row ? JSON.parse(JSON.stringify(row)) : null;
    },
    async getMany(ownerId, keys) {
      await delay();
      const out: Record<string, CachedResourceRecord> = {};
      for (const key of keys) {
        const row = rows.get(keyOf(ownerId, key));
        if (row) out[key] = JSON.parse(JSON.stringify(row));
      }
      return out;
    },
    async put(record) {
      rows.set(keyOf(record.ownerId, record.key), JSON.parse(JSON.stringify(record)));
    },
    async putMany(records) {
      for (const record of records) rows.set(keyOf(record.ownerId, record.key), JSON.parse(JSON.stringify(record)));
    },
    async delete(ownerId, key) {
      rows.delete(keyOf(ownerId, key));
    },
    async deleteByOwner(ownerId) {
      for (const [k, row] of rows) if (row.ownerId === ownerId) rows.delete(k);
    },
    async clearAll() {
      rows.clear();
    },
    dump() {
      return [...rows.values()];
    },
  };
}

const settle = () => new Promise((done) => setTimeout(done, 0));
const offline = () => new BackendError("offline", "Offline.");

describe("resources", () => {
  it("does nothing until someone watches, and cancels when they leave", async () => {
    const seen: AbortSignal[] = [];
    const load = vi.fn((signal: AbortSignal) => { seen.push(signal); return new Promise<string>(() => undefined); });
    const item = createResourceStore().resource({ key: "x", load });
    expect(load).not.toHaveBeenCalled();
    const stop = item.subscribe(() => undefined);
    expect(load).toHaveBeenCalledTimes(1);
    expect(item.getSnapshot().status).toBe("loading");
    stop();
    expect(seen[0].aborted).toBe(true);
    expect(item.getSnapshot().status).toBe("idle");
  });

  it("gives every key one object", () => {
    const store = createResourceStore();
    expect(store.resource({ key: "x", load: async () => 1 })).toBe(store.resource({ key: "x", load: async () => 2 }));
  });

  it("moves through loading to ready", async () => {
    const item = createResourceStore().resource({ key: "x", load: async () => ["a"] });
    const states: string[] = [];
    item.subscribe(() => states.push(item.getSnapshot().status));
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "ready", data: ["a"], error: null, stale: false });
    expect(states.at(-1)).toBe("ready");
  });

  it("says empty when the data is empty", async () => {
    const item = createResourceStore().resource({ key: "x", load: async () => [] as string[], isEmpty: (data) => data.length === 0 });
    item.subscribe(() => undefined);
    await settle();
    expect(item.getSnapshot().status).toBe("empty");
  });

  it("keeps the same snapshot when a refresh brings the same data, so nothing re-renders", async () => {
    const item = createResourceStore().resource({ key: "x", load: async () => ({ a: 1 }) });
    const listener = vi.fn();
    item.subscribe(listener);
    await settle();
    const data = item.getSnapshot().data;
    item.refresh();
    await settle();
    expect(item.getSnapshot().data).toBe(data);
  });

  it("keeps showing what it has while refreshing, and through a failure", async () => {
    let fail = false;
    const item = createResourceStore().resource({ key: "x", load: async () => { if (fail) throw new BackendError("server", "No."); return "good"; } });
    item.subscribe(() => undefined);
    await settle();
    fail = true;
    item.refresh();
    expect(item.getSnapshot()).toMatchObject({ data: "good", stale: true });
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "failed", data: "good", stale: true });
    expect(item.getSnapshot().error?.kind).toBe("server");
  });

  it("does not hit the network again for a fresh value", async () => {
    const load = vi.fn(async () => 1);
    const item = createResourceStore().resource({ key: "x", load, ttlMs: 10_000 });
    item.subscribe(() => undefined)();
    await settle();
    const stop = item.subscribe(() => undefined);
    await settle();
    expect(load.mock.calls.length).toBeLessThanOrEqual(2);
    stop();
  });

  it("re-reads on return to the foreground, only past its age", async () => {
    let clock = 0;
    const load = vi.fn(async () => 1);
    const store = createResourceStore({ now: () => clock });
    store.resource({ key: "x", load, ttlMs: 1000 }).subscribe(() => undefined);
    await settle();
    store.wake();
    expect(load).toHaveBeenCalledTimes(1);
    clock = 5000;
    store.wake();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("drops an older answer that arrives after a newer request", async () => {
    const answers: ((value: string) => void)[] = [];
    const item = createResourceStore().resource({ key: "x", load: () => new Promise<string>((resolve) => answers.push(resolve)) });
    item.subscribe(() => undefined);
    item.refresh();
    answers[1]("new");
    await settle();
    answers[0]("old");
    await settle();
    expect(item.getSnapshot().data).toBe("new");
  });

  it("invalidates by tag, and only what is watched reloads now", async () => {
    const watched = vi.fn(async () => 1); const unwatched = vi.fn(async () => 1); const other = vi.fn(async () => 1);
    const store = createResourceStore();
    store.resource({ key: "a", load: watched, tags: ["stats"] }).subscribe(() => undefined);
    store.resource({ key: "b", load: unwatched, tags: ["stats"] });
    store.resource({ key: "c", load: other, tags: ["quests"] }).subscribe(() => undefined);
    await settle();
    store.invalidate("stats");
    await settle();
    expect(watched).toHaveBeenCalledTimes(2);
    expect(unwatched).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledTimes(1);
  });

  it("reads again for its next watcher after an invalidation it slept through", async () => {
    const load = vi.fn(async () => 1);
    const store = createResourceStore();
    const item = store.resource({ key: "a", load, tags: ["stats"], ttlMs: 60_000 });
    const stop = item.subscribe(() => undefined);
    await settle();
    stop();
    store.invalidate("stats");
    item.subscribe(() => undefined);
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("marks a signed-out failure so a screen can say so", async () => {
    const item = createResourceStore().resource({ key: "x", load: async () => { throw new BackendError("signed-out", "Sign in."); } });
    item.subscribe(() => undefined);
    await settle();
    expect(item.getSnapshot().status).toBe("signed-out");
  });

  it("goes offline, keeps its value, and recovers by itself when the network returns", async () => {
    let down = false;
    const connectivity = createConnectivity(async () => true);
    const store = createResourceStore({ connectivity });
    const load = vi.fn(async () => { if (down) { connectivity.report(false); throw offline(); } return "value"; });
    const item = store.resource({ key: "x", load });
    item.subscribe(() => undefined);
    await settle();
    down = true;
    item.refresh();
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "offline", data: "value", stale: true });
    down = false;
    connectivity.report(true);
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "ready", stale: false });
  });

  it("forgets everything at sign-out, including an answer still on its way", async () => {
    let answer: (value: string) => void = () => undefined;
    const store = createResourceStore();
    const item = store.resource({ key: "private", load: () => new Promise<string>((resolve) => { answer = resolve; }) });
    item.subscribe(() => undefined);
    store.clear();
    answer("someone's data");
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "idle", data: null });
    expect(store.size()).toBe(0);
  });

  it("stops growing with unwatched keys, and keeps what is on screen", () => {
    const store = createResourceStore();
    const first = store.resource({ key: "seen", load: () => new Promise(() => undefined) });
    first.subscribe(() => undefined);
    for (let day = 0; day < 200; day++) store.resource({ key: `day-${day}`, load: async () => day });
    expect(store.size()).toBeLessThanOrEqual(64);
    expect(store.resource({ key: "seen", load: async () => 0 })).toBe(first);
  });

  it("turns anything thrown into a failure screens can show", async () => {
    const item = createResourceStore().resource({ key: "x", load: async () => { throw new Error("boom"); } });
    item.subscribe(() => undefined);
    await settle();
    expect(item.getSnapshot().error?.kind).toBe("server");
  });

  it("hydrates stale data from disk immediately on subscribe, records disk SWR perf, then replaces with fresh network data", async () => {
    const cache = createTestCache();
    await cache.put({ key: "home-today", ownerId: 7, tags: ["today"], data: { count: 1 }, updatedAt: 100, schemaVersion: 1 });
    const perf = createPerfCollector({ enabled: true });
    let resolveNet!: (value: { count: number }) => void;
    const store = createResourceStore({ cache, getOwnerId: () => 7, perf, now: () => 500 });
    const item = store.resource({ key: "home-today", tags: ["today"], load: () => new Promise<{ count: number }>((r) => { resolveNet = r; }) });

    item.subscribe(() => undefined);
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "ready", data: { count: 1 }, stale: true, updatedAt: 100 });

    const diskEvents = perf.snapshot().resources.filter((e) => e.cacheHit === "disk" && e.staleServe);
    expect(diskEvents).toHaveLength(1);

    resolveNet({ count: 2 });
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "ready", data: { count: 2 }, stale: false, updatedAt: 500 });
    expect((await cache.get(7, "home-today"))?.data).toEqual({ count: 2 });
  });

  it("never lets a slow disk read overwrite fresh network data that already arrived", async () => {
    const cache = createTestCache({ getDelayMs: 25 });
    await cache.put({ key: "stats", ownerId: 7, tags: ["progress"], data: { level: 1 }, updatedAt: 10, schemaVersion: 1 });
    const store = createResourceStore({ cache, getOwnerId: () => 7, now: () => 200 });
    const item = store.resource({ key: "stats", load: async () => ({ level: 9 }) });
    item.subscribe(() => undefined);
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "ready", data: { level: 9 }, stale: false });
    await new Promise((r) => setTimeout(r, 40));
    expect(item.getSnapshot()).toMatchObject({ status: "ready", data: { level: 9 }, stale: false });
  });

  it("ignores disk records whose schemaVersion does not match", async () => {
    const cache = createTestCache();
    await cache.put({ key: "stats", ownerId: 7, tags: ["progress"], data: { old: true }, updatedAt: 10, schemaVersion: 99 });
    const store = createResourceStore({ cache, getOwnerId: () => 7, schemaVersion: 1 });
    const item = store.resource({ key: "stats", load: () => new Promise(() => undefined) });
    item.subscribe(() => undefined);
    await settle();
    expect(item.getSnapshot()).toMatchObject({ status: "loading", data: null });
  });

  it("pre-hydrates hot keys via hydrate() before components subscribe so first snapshot is synchronous", async () => {
    const cache = createTestCache();
    await cache.putMany([
      { key: "home-today", ownerId: 7, tags: ["today"], data: { quests: 3 }, updatedAt: 100, schemaVersion: 1 },
      { key: "user-stats", ownerId: 7, tags: ["progress"], data: { level: 5 }, updatedAt: 100, schemaVersion: 1 },
      { key: "home-today", ownerId: 9, tags: ["today"], data: { quests: 99 }, updatedAt: 100, schemaVersion: 1 },
    ]);
    const perf = createPerfCollector({ enabled: true });
    let resolveNet!: (value: { quests: number }) => void;
    const store = createResourceStore({ cache, getOwnerId: () => 7, perf, now: () => 1000 });

    const count = await store.hydrate(7, ["home-today", "user-stats"]);
    expect(count).toBe(2);

    const today = store.resource({ key: "home-today", tags: ["today"], load: () => new Promise<{ quests: number }>((r) => { resolveNet = r; }) });
    // Synchronous snapshot already has persisted disk data before subscribing!
    expect(today.getSnapshot()).toMatchObject({ status: "ready", data: { quests: 3 }, stale: true, updatedAt: 100 });

    today.subscribe(() => undefined);
    expect(perf.snapshot().resources.some((e) => e.key === "home-today" && e.cacheHit === "disk" && e.staleServe)).toBe(true);
    resolveNet({ quests: 4 });
    await settle();
    expect(today.getSnapshot()).toMatchObject({ status: "ready", data: { quests: 4 }, stale: false, updatedAt: 1000 });
  });

  it("seeds multiple resources atomically without triggering redundant fetches and writes through to disk", async () => {
    const cache = createTestCache();
    const store = createResourceStore({ cache, getOwnerId: () => 7, now: () => 5000 });
    const existingLoad = vi.fn(async () => ({ level: 1 }));
    const laterLoad = vi.fn(async () => ({ dailyGoalMinutes: 30 }));

    const statsRes = store.resource({ key: "user-stats", tags: ["progress"], ttlMs: 60_000, load: existingLoad });
    statsRes.subscribe(() => undefined);
    store.seedMany([
      { key: "user-stats", data: { level: 12 }, tags: ["progress"] },
      { key: "study-schedule", data: { dailyGoalMinutes: 90 }, tags: ["plan"] },
    ]);

    expect(statsRes.getSnapshot()).toMatchObject({ status: "ready", data: { level: 12 }, stale: false, updatedAt: 5000 });
    const schedRes = store.resource({ key: "study-schedule", tags: ["plan"], ttlMs: 60_000, load: laterLoad });
    schedRes.subscribe(() => undefined);
    await settle();
    expect(schedRes.getSnapshot()).toMatchObject({ status: "ready", data: { dailyGoalMinutes: 90 }, stale: false });
    expect(laterLoad).not.toHaveBeenCalled();

    expect((await cache.get(7, "user-stats"))?.data).toEqual({ level: 12 });
    expect((await cache.get(7, "study-schedule"))?.data).toEqual({ dailyGoalMinutes: 90 });
  });

  it("patches entries optimistically in memory and on disk, and deletes when updater returns null", async () => {
    const cache = createTestCache();
    const store = createResourceStore({ cache, getOwnerId: () => 7, now: () => 2000 });
    store.seed("study-schedule", { dailyGoalMinutes: 60, restDays: [0] }, { tags: ["plan"] });
    const res = store.resource<{ dailyGoalMinutes: number; restDays: number[] }>({ key: "study-schedule", tags: ["plan"], load: async () => ({ dailyGoalMinutes: 60, restDays: [0] }) });

    store.patch<{ dailyGoalMinutes: number; restDays: number[] }>("study-schedule", (curr) => (curr ? { ...curr, dailyGoalMinutes: 120 } : null));
    expect(res.getSnapshot().data).toEqual({ dailyGoalMinutes: 120, restDays: [0] });
    await settle();
    expect((await cache.get(7, "study-schedule"))?.data).toEqual({ dailyGoalMinutes: 120, restDays: [0] });

    store.patch("study-schedule", () => null);
    expect(res.getSnapshot()).toMatchObject({ status: "idle", data: null });
    await settle();
    expect(await cache.get(7, "study-schedule")).toBeNull();
  });

  it("wipes only the departing owner's persisted cache on clear(), and wipes all read cache on resetLocalCache()", async () => {
    const cache = createTestCache();
    await cache.putMany([
      { key: "user-stats", ownerId: 1, tags: ["progress"], data: { level: 1 }, updatedAt: 10, schemaVersion: 1 },
      { key: "user-stats", ownerId: 2, tags: ["progress"], data: { level: 2 }, updatedAt: 10, schemaVersion: 1 },
    ]);
    let owner: number | null = 1;
    const store = createResourceStore({ cache, getOwnerId: () => owner });
    store.clear(1);
    await settle();
    expect(await cache.get(1, "user-stats")).toBeNull();
    expect((await cache.get(2, "user-stats"))?.data).toEqual({ level: 2 });

    owner = 2;
    const load = vi.fn(async () => ({ level: 22 }));
    const res = store.resource({ key: "user-stats", load });
    res.subscribe(() => undefined);
    await settle();
    expect(load).toHaveBeenCalledTimes(1);

    await store.resetLocalCache();
    await settle();
    // Active watcher refreshes after reset, while previous stale disk data was cleared cleanly.
    expect(load).toHaveBeenCalledTimes(2);
    expect(res.getSnapshot().data).toEqual({ level: 22 });
  });

  it("wires pre-hydration, sign-out wipe, and resetLocalCache through createBackend", async () => {
    const cache = createTestCache();
    await cache.put({ key: "home-today", ownerId: 42, tags: ["today"], data: { cached: true }, updatedAt: 100, schemaVersion: 1 });
    await cache.put({ key: "home-today", ownerId: 99, tags: ["today"], data: { other: true }, updatedAt: 100, schemaVersion: 1 });
    const gateway: AuthGateway = {
      transport: async () => new Response("{}"),
      restore: async () => ({ userId: 42 }),
      signIn: async () => { throw new Error("unused"); },
      register: async () => { throw new Error("unused"); },
      signInWithProvider: async () => { throw new Error("unused"); },
      requestPasswordReset: async () => undefined,
      signOut: async () => undefined,
      ping: async () => true,
    };
    const prefs = { getItem: () => null, setItem: () => undefined };
    const backend = createBackend({ gateway, preferences: prefs, cache, hydrateKeys: ["home-today"] });

    await backend.start();
    const res = backend.resources.resource({ key: "home-today", load: () => new Promise(() => undefined) });
    expect(res.getSnapshot()).toMatchObject({ status: "ready", data: { cached: true }, stale: true });

    await backend.auth.signOut();
    await settle();
    expect(await cache.get(42, "home-today")).toBeNull();
    expect((await cache.get(99, "home-today"))?.data).toEqual({ other: true });

    await backend.resetLocalCache();
    expect(await cache.get(99, "home-today")).toBeNull();
  });

  it("invalidates only the named keys via invalidateKeys without storming sibling resources sharing the same tag", async () => {
    const todayLoad = vi.fn(async () => ({ v: 1 }));
    const statsLoad = vi.fn(async () => ({ xp: 10 }));
    const summaryLoad = vi.fn(async () => ({ minutes: 20 }));
    const scheduleLoad = vi.fn(async () => ({ dailyGoalMinutes: 60 }));
    const unwatchedLoad = vi.fn(async () => ({ quests: 1 }));
    const store = createResourceStore();

    store.resource({ key: "home-today", load: todayLoad, tags: ["today", "plan"], ttlMs: 60_000 }).subscribe(() => undefined);
    store.resource({ key: "user-stats", load: statsLoad, tags: ["progress", "traveller"], ttlMs: 60_000 }).subscribe(() => undefined);
    store.resource({ key: "study-summary", load: summaryLoad, tags: ["progress", "today"], ttlMs: 60_000 }).subscribe(() => undefined);
    store.resource({ key: "study-schedule", load: scheduleLoad, tags: ["plan", "today", "progress"], ttlMs: 60_000 }).subscribe(() => undefined);
    const unwatched = store.resource({ key: "plan-quests", load: unwatchedLoad, tags: ["plan", "today"], ttlMs: 60_000 });
    const stopUnwatched = unwatched.subscribe(() => undefined);
    await settle();
    stopUnwatched();

    // Also stage a seeded key that should be dropped when explicitly invalidated.
    store.seed("quests-all", [{ id: 1 }], { tags: ["plan", "today"] });

    store.invalidateKeys(["home-today", "user-stats", "plan-quests", "quests-all", "home-today"]);
    await settle();

    // Only watched keys listed in invalidateKeys reload; sibling resources sharing "today"/"progress" stay untouched.
    expect(todayLoad).toHaveBeenCalledTimes(2);
    expect(statsLoad).toHaveBeenCalledTimes(2);
    expect(summaryLoad).toHaveBeenCalledTimes(1);
    expect(scheduleLoad).toHaveBeenCalledTimes(1);
    // Unwatched key is marked stale for its next watcher rather than fetched while idle.
    expect(unwatchedLoad).toHaveBeenCalledTimes(1);
    unwatched.subscribe(() => undefined);
    await settle();
    expect(unwatchedLoad).toHaveBeenCalledTimes(2);
    // Staged seed for quests-all was cleared, so subscribing triggers a fresh load instead of consuming stale seed.
    const questsAllLoad = vi.fn(async () => [{ id: 2 }]);
    store.resource({ key: "quests-all", load: questsAllLoad, tags: ["plan", "today"], ttlMs: 60_000 }).subscribe(() => undefined);
    await settle();
    expect(questsAllLoad).toHaveBeenCalledTimes(1);
  });

  it("stays Hermes-portable without structuredClone when hydrating and seeding disk cache", async () => {
    const original = globalThis.structuredClone;
    Reflect.deleteProperty(globalThis, "structuredClone");
    try {
      const cache = createTestCache();
      const store = createResourceStore({ cache, getOwnerId: () => 5, now: () => 300 });
      store.seedMany([{ key: "user-stats", data: { level: 3 }, tags: ["progress"] }]);
      await settle();
      const store2 = createResourceStore({ cache, getOwnerId: () => 5, now: () => 400 });
      expect(await store2.hydrate(5, ["user-stats"])).toBe(1);
      const res = store2.resource({ key: "user-stats", load: async () => ({ level: 4 }) });
      expect(res.getSnapshot()).toMatchObject({ status: "ready", data: { level: 3 }, stale: true });
    } finally {
      globalThis.structuredClone = original;
    }
  });
});
