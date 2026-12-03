import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllIdbCache,
  deleteIdbKeys,
  listIdbMutationsForOwner,
  readIdbEntriesForOwner,
  writeIdbEntry,
} from "@/lib/client-idb-cache";
import {
  clearClientCache,
  fetchCachedJSON,
  getClientSessionEpoch,
  invalidateClientCaches,
  invalidateClientKeys,
  patchClientCache,
  readCachedEntry,
  readCachedJSON,
  seedClientCache,
  setClientCacheOwner,
  subscribeClientCache,
} from "@/lib/client-data-cache";
import {
  clearOptimisticQueue,
  flushOptimisticQueue,
  runOptimisticMutation,
  USER_OWNED_OPTIMISTIC_KINDS,
} from "@/lib/client-optimistic-queue";
import { prefetchRouteData, scheduleIdlePrefetch } from "@/lib/client-prefetch";

describe("client-idb-cache, client-data-cache, optimistic-queue, and client-prefetch", () => {
  beforeEach(async () => {
    clearClientCache();
    await clearAllIdbCache();
    await clearOptimisticQueue();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    Object.defineProperty(navigator, "connection", { value: undefined, configurable: true });
  });

  afterEach(async () => {
    vi.useRealTimers();
    clearClientCache();
    await clearAllIdbCache();
    await clearOptimisticQueue();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("(a) persists entries in IndexedDB and hydrates them on setClientCacheOwner after memory clear", async () => {
    await setClientCacheOwner(1);

    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ quests: [{ id: 1, title: "Study" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetcher);

    const loaded = await fetchCachedJSON("/api/quests", undefined, {
      ttlMs: 30_000,
      staleMs: 120_000,
    });
    expect(loaded).toEqual({ quests: [{ id: 1, title: "Study" }] });

    const idbBefore = await readIdbEntriesForOwner(1);
    expect(idbBefore.some((e) => e.cacheKey === "/api/quests")).toBe(true);

    // Simulate memory clear / cold reload without wiping IDB
    await setClientCacheOwner(null);
    expect(readCachedJSON("/api/quests")).toBeNull();

    const subCalls: unknown[] = [];
    const unsub = subscribeClientCache("/api/quests", (d) => subCalls.push(d));

    // Re-bind owner 1 -> hydrates memoryCache from IDB & notifies subscribers
    await setClientCacheOwner(1);
    expect(readCachedJSON("/api/quests", { staleMs: 120_000 })).toEqual({
      quests: [{ id: 1, title: "Study" }],
    });
    expect(subCalls).toEqual([{ quests: [{ id: 1, title: "Study" }] }]);

    // Warm read does not re-fetch
    const warm = await fetchCachedJSON("/api/quests", undefined, {
      ttlMs: 30_000,
      staleMs: 120_000,
    });
    expect(warm).toEqual({ quests: [{ id: 1, title: "Study" }] });
    expect(fetcher).toHaveBeenCalledTimes(1);
    unsub();
  });

  it("(b) enforces strict per-owner isolation and wipes memory + IDB + localStorage on clearClientCache()", async () => {
    await setClientCacheOwner(1);
    seedClientCache("/api/quests", { owner: 1 });
    expect((await readIdbEntriesForOwner(1)).length).toBe(1);

    // Switch to owner 2 -> owner 1's memory and IDB entries must never leak
    await setClientCacheOwner(2);
    expect(readCachedJSON("/api/quests")).toBeNull();
    seedClientCache("/api/quests", { owner: 2 });

    expect(await readIdbEntriesForOwner(1)).toMatchObject([
      { cacheKey: "/api/quests", data: { owner: 1 } },
    ]);
    expect(await readIdbEntriesForOwner(2)).toMatchObject([
      { cacheKey: "/api/quests", data: { owner: 2 } },
    ]);

    // Legacy localStorage keys should be wiped by clearClientCache()
    window.localStorage.setItem("sylf_cache:old", "1");
    window.localStorage.setItem("sylf_cached_weekly_quest", "2");
    window.localStorage.setItem("focus_scratchpad:1", "3");
    window.localStorage.setItem("focus_notes:1", "4");
    window.localStorage.setItem("pixel_studio:1", "5");
    window.localStorage.setItem("sylf_calendar_draft:1", "6");

    const epochBefore = getClientSessionEpoch();
    clearClientCache();
    expect(getClientSessionEpoch()).toBe(epochBefore + 1);
    expect(readCachedJSON("/api/quests")).toBeNull();

    expect(window.localStorage.getItem("sylf_cache:old")).toBeNull();
    expect(window.localStorage.getItem("sylf_cached_weekly_quest")).toBeNull();
    expect(window.localStorage.getItem("focus_scratchpad:1")).toBeNull();
    expect(window.localStorage.getItem("focus_notes:1")).toBeNull();
    expect(window.localStorage.getItem("pixel_studio:1")).toBeNull();
    expect(window.localStorage.getItem("sylf_calendar_draft:1")).toBeNull();

    expect(await readIdbEntriesForOwner(1)).toEqual([]);
    expect(await readIdbEntriesForOwner(2)).toEqual([]);
  });

  it("(c) never persists NO_PERSIST_FRAGMENTS to IndexedDB", async () => {
    await setClientCacheOwner(1);

    const sensitive = [
      "/api/system-messages?type=DAILY_BRIEFING",
      "/api/insights",
      "/api/ai-memory",
      "/api/ai-insight",
      "/api/planner/v2/workspace",
      "/api/pixel-creations",
      "/api/sys-msgs/1",
    ];
    for (const url of sensitive) {
      seedClientCache(url, { secret: url }, { url });
      expect(readCachedJSON(url)).toEqual({ secret: url });
    }
    seedClientCache("opaque-key", { secret: "planner" }, { url: "/api/planner/private" });

    const idbEntries = await readIdbEntriesForOwner(1);
    expect(idbEntries).toEqual([]);
  });

  it("(d) performs zero synchronous localStorage.getItem or JSON.parse inside readCachedJSON, fetchCachedJSON, and invalidateClientCaches", async () => {
    await setClientCacheOwner(1);
    seedClientCache("/api/goals", { goals: [{ id: 1 }] }, { url: "/api/goals" });

    const getItemSpy = vi.spyOn(window.localStorage, "getItem");
    const protoGetItemSpy = vi.spyOn(Storage.prototype, "getItem");
    const jsonParseSpy = vi.spyOn(JSON, "parse");

    expect(readCachedJSON("/api/goals")).toEqual({ goals: [{ id: 1 }] });

    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", fetcher);

    // Warm hit
    expect(await fetchCachedJSON("/api/goals", undefined, { ttlMs: 30_000 })).toEqual({
      goals: [{ id: 1 }],
    });
    // Cold fetch (mocked json() avoids Response.json() calling global JSON.parse)
    expect(await fetchCachedJSON("/api/subjects")).toEqual({ ok: true });

    invalidateClientCaches(["/api/goals"]);
    expect(readCachedJSON("/api/goals")).toBeNull();

    expect(getItemSpy).not.toHaveBeenCalled();
    expect(protoGetItemSpy).not.toHaveBeenCalled();
    expect(jsonParseSpy).not.toHaveBeenCalled();
  });

  it("(e) supports seedClientCache, readCachedEntry, invalidateClientKeys, and canonical alias in-flight deduplication", async () => {
    await setClientCacheOwner(1);

    let resolveFetch!: (res: Response) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal("fetch", fetcher);

    // Concurrent calls with storageKey and raw url share one fetch
    const p1 = fetchCachedJSON("/api/quests", undefined, { storageKey: "quests:1" });
    const p2 = fetchCachedJSON("/api/quests");
    expect(fetcher).toHaveBeenCalledTimes(1);

    resolveFetch(
      new Response(JSON.stringify([{ id: 10 }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual([{ id: 10 }]);
    expect(r2).toEqual([{ id: 10 }]);

    const entry = readCachedEntry("/api/quests", {
      ttlMs: 30_000,
      staleMs: 60_000,
      storageKey: "quests:1",
    });
    expect(entry).toMatchObject({ data: [{ id: 10 }], stale: false });
    expect(typeof entry?.fetchedAt).toBe("number");

    // Seed and verify narrow exact-key invalidation leaves unrelated keys untouched
    seedClientCache("/api/other", { untouched: true });
    invalidateClientKeys(["quests:1"]);
    expect(readCachedJSON("/api/quests", { storageKey: "quests:1" })).toBeNull();
    expect(readCachedJSON("/api/other")).toEqual({ untouched: true });
  });

  it("(f) supports patchClientCache rollback, runOptimisticMutation rollback on server error, allowlist rejection, and offline queue flush", async () => {
    await setClientCacheOwner(1);
    seedClientCache("/api/quests", [{ id: 1, status: "PENDING" }]);

    // Direct patchClientCache + rollback
    const patch = patchClientCache<Array<{ id: number; status: string }>>(
      "/api/quests",
      (cur) => (cur ?? []).map((q) => (q.id === 1 ? { ...q, status: "COMPLETED" } : q))
    );
    expect(patch.previous).toEqual([{ id: 1, status: "PENDING" }]);
    expect(readCachedJSON("/api/quests")).toEqual([{ id: 1, status: "COMPLETED" }]);
    patch.rollback();
    expect(readCachedJSON("/api/quests")).toEqual([{ id: 1, status: "PENDING" }]);

    // Server error rollback via runOptimisticMutation
    const onError = vi.fn();
    const res = await runOptimisticMutation<Array<{ id: number; status: string }>, void>({
      kind: "complete_quest",
      ownerId: 1,
      cacheKey: "/api/quests",
      patch: (cur) => (cur ?? []).map((q) => (q.id === 1 ? { ...q, status: "COMPLETED" } : q)),
      execute: async () => {
        throw new Error("HTTP 500");
      },
      onError,
    });
    expect(res.ok).toBe(false);
    expect(res.rolledBack).toBe(true);
    expect(onError).toHaveBeenCalledOnce();
    expect(readCachedJSON("/api/quests")).toEqual([{ id: 1, status: "PENDING" }]);

    // Strictly reject server-authoritative mutation kinds
    const forbidden = [
      "claim_reward",
      "claim_achievement",
      "settle_session",
      "purchase_shop_item",
      "unlock_skill",
      "focus_party",
      "ai_generate",
    ];
    for (const kind of forbidden) {
      await expect(
        runOptimisticMutation({
          kind: kind as (typeof USER_OWNED_OPTIMISTIC_KINDS)[number],
          ownerId: 1,
          cacheKey: "/api/quests",
          patch: (cur) => cur,
          execute: async () => ({}),
        })
      ).rejects.toThrow("SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN");
    }

    // Offline idempotentRetry queues in IDB and flushes when back online
    Object.defineProperty(navigator, "onLine", { value: false, configurable: true });
    const queuedRes = await runOptimisticMutation<Array<{ id: number; status: string }>, void>({
      kind: "create_calendar_event",
      ownerId: 1,
      cacheKey: "/api/calendar/personal",
      patch: () => [{ id: 99, status: "PENDING" }],
      execute: async () => {
        throw new TypeError("Failed to fetch");
      },
      idempotentRetry: {
        idempotencyKey: "cal-99",
        url: "/api/calendar/personal",
        method: "POST",
        body: { title: "Exam" },
      },
    });
    expect(queuedRes.ok).toBe(false);
    expect(queuedRes.rolledBack).toBe(false);
    expect((await listIdbMutationsForOwner(1)).length).toBe(1);

    Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    await flushOptimisticQueue(1);
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect((await listIdbMutationsForOwner(1)).length).toBe(0);
  });

  it("(g) scheduleIdlePrefetch respects document.hidden, navigator.connection.saveData, and cancellation", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetcher);

    // Ensure fallback setTimeout path works when requestIdleCallback is absent
    const originalRic = window.requestIdleCallback;
    Object.defineProperty(window, "requestIdleCallback", {
      value: undefined,
      configurable: true,
    });

    try {
      // Hidden document skips prefetch
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      scheduleIdlePrefetch("k1", "/api/goals");
      await vi.advanceTimersByTimeAsync(300);
      expect(fetcher).not.toHaveBeenCalled();

      // saveData skips prefetch
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      Object.defineProperty(navigator, "connection", {
        value: { saveData: true },
        configurable: true,
      });
      scheduleIdlePrefetch("k2", "/api/goals");
      await vi.advanceTimersByTimeAsync(300);
      expect(fetcher).not.toHaveBeenCalled();

      // Cancel prevents fetch
      Object.defineProperty(navigator, "connection", { value: undefined, configurable: true });
      const cancel = scheduleIdlePrefetch("k3", "/api/goals");
      cancel();
      await vi.advanceTimersByTimeAsync(300);
      expect(fetcher).not.toHaveBeenCalled();

      // Normal idle prefetch runs after 250ms fallback
      prefetchRouteData("/dashboard", 1);
      await vi.advanceTimersByTimeAsync(300);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher.mock.calls[0][0]).toBe("/api/dashboard/bootstrap");
    } finally {
      Object.defineProperty(window, "requestIdleCallback", {
        value: originalRic,
        configurable: true,
      });
    }
  });

  it("gracefully no-ops in IDB adapter when indexedDB throws or is unavailable", async () => {
    const originalIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", {
      value: {
        open: () => {
          throw new DOMException("SecurityError", "SecurityError");
        },
      },
      configurable: true,
    });

    try {
      await expect(
        writeIdbEntry(1, "/api/quests", { data: [1], fetchedAt: Date.now() })
      ).resolves.toBeUndefined();
      await expect(readIdbEntriesForOwner(1)).resolves.toEqual([]);
      await expect(deleteIdbKeys(1, ["/api/quests"])).resolves.toBeUndefined();
    } finally {
      Object.defineProperty(globalThis, "indexedDB", {
        value: originalIdb,
        configurable: true,
      });
    }
  });

  it("strips private briefing/insights from dashboard bootstrap IDB persistence across fetch, seed, and patch", async () => {
    await setClientCacheOwner(1);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          stats: { xp: 420 },
          briefing: { summary: "Secret AI plan", mood: "focused" },
          insights: [{ id: "i1", text: "Private AI insight" }],
          systemMessages: [{ id: 9, text: "Private chat" }],
          aiMemory: { token: "secret" },
        }),
      }))
    );

    const payload = await fetchCachedJSON<{
      stats: { xp: number };
      briefing: unknown;
      insights: unknown[];
    }>("/api/dashboard/bootstrap", undefined, {
      storageKey: "dashboard_bootstrap:1",
    });

    expect(payload?.briefing).toEqual({ summary: "Secret AI plan", mood: "focused" });
    expect(payload?.insights).toHaveLength(1);
    expect(
      readCachedJSON<NonNullable<typeof payload>>("dashboard_bootstrap:1")?.briefing
    ).toEqual({ summary: "Secret AI plan", mood: "focused" });

    // Wait a tick for async IDB write completion
    await new Promise((r) => setTimeout(r, 20));
    let idbEntries = await readIdbEntriesForOwner(1);
    const bootEntry = idbEntries.find((e) => e.cacheKey === "dashboard_bootstrap:1");
    expect(bootEntry).toBeDefined();
    expect(bootEntry?.data).toEqual({
      stats: { xp: 420 },
      briefing: null,
      insights: [],
    });

    // Also verify seedClientCache and patchClientCache sanitize before IDB persistence
    seedClientCache(
      "dashboard_bootstrap:1",
      {
        stats: { xp: 500 },
        briefing: { summary: "Seeded secret" },
        insights: [{ id: "i2" }],
      },
      { url: "/api/dashboard/bootstrap" }
    );
    patchClientCache("dashboard_bootstrap:1", (prev) => ({
      ...(prev as Record<string, unknown>),
      stats: { xp: 550 },
      briefing: { summary: "Patched secret" },
      insights: [{ id: "i3" }],
    }));

    await new Promise((r) => setTimeout(r, 20));
    idbEntries = await readIdbEntriesForOwner(1);
    const updatedBoot = idbEntries.find((e) => e.cacheKey === "dashboard_bootstrap:1");
    expect(updatedBoot?.data).toEqual({
      stats: { xp: 550 },
      briefing: null,
      insights: [],
    });
  });

  it("clears active owner memory and IDB caches when fetchCachedJSON receives 401", async () => {
    await setClientCacheOwner(1);
    seedClientCache("user_stats:1", { xp: 100 }, { url: "/api/user/stats" });
    await new Promise((r) => setTimeout(r, 20));
    expect((await readIdbEntriesForOwner(1)).length).toBeGreaterThan(0);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: "Unauthorized" }),
      }))
    );

    const result = await fetchCachedJSON("/api/user/stats", undefined, {
      storageKey: "user_stats:1",
      forceFresh: true,
    });
    expect(result).toBeNull();

    expect(readCachedJSON("user_stats:1")).toBeNull();
    await new Promise((r) => setTimeout(r, 20));
    expect(await readIdbEntriesForOwner(1)).toEqual([]);
  });
});
