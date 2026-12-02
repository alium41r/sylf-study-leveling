import { describe, expect, it, vi } from "vitest";
import {
  LOCAL_CACHE_SCHEMA_VERSION,
  createMemoryCacheAdapter,
  type LocalCacheRecord,
  type QueuedMutationRecord,
} from "./cache-storage";
import { createSqliteCacheAdapter, type SqliteDatabaseLike } from "./cache-storage.native";
import { createIndexedDbCacheAdapter } from "./cache-storage.web";

const record = (ownerId: number, key: string, data: unknown, overrides: Partial<LocalCacheRecord> = {}): LocalCacheRecord => ({
  key,
  ownerId,
  tags: ["today"],
  data,
  updatedAt: 1_700_000_000_000,
  schemaVersion: LOCAL_CACHE_SCHEMA_VERSION,
  ...overrides,
});

const mutation = (ownerId: number, id: string, createdAt: number, overrides: Partial<QueuedMutationRecord> = {}): QueuedMutationRecord => ({
  id,
  ownerId,
  idempotencyKey: `idem-${id}`,
  kind: "quest.complete",
  payload: { questId: Number(id.replace(/\D/g, "")) || 1 },
  createdAt,
  attempts: 0,
  lastError: null,
  status: "pending",
  ...overrides,
});

/** Minimal stateful SQL mock for `SqliteDatabaseLike` covering the exact statements `cache-storage.native.ts` issues. */
function createFakeSqliteDb(initialMeta: Record<string, string> = {}) {
  const execLog: string[] = [];
  const meta = new Map<string, string>(Object.entries(initialMeta));
  const resources = new Map<string, { owner_id: number; key: string; tags_json: string; payload_json: string; updated_at: number; schema_version: number }>();
  const mutations = new Map<string, { id: string; owner_id: number; idempotency_key: string; kind: string; payload_json: string; created_at: number; attempts: number; last_error: string | null; status: string }>();
  let txCount = 0;

  const db: SqliteDatabaseLike = {
    async execAsync(source) {
      execLog.push(source);
      if (source.includes("DROP TABLE IF EXISTS resources")) resources.clear();
      if (source.includes("DROP TABLE IF EXISTS mutation_queue")) mutations.clear();
      if (source.includes("DROP TABLE IF EXISTS cache_meta")) meta.clear();
    },
    async runAsync(source, ...params) {
      if (source.startsWith("INSERT OR REPLACE INTO cache_meta")) {
        meta.set(String(params[0]), String(params[1]));
      } else if (source.startsWith("INSERT OR REPLACE INTO resources")) {
        const [owner_id, key, tags_json, payload_json, updated_at, schema_version] = params as [number, string, string, string, number, number];
        resources.set(`${owner_id}:${key}`, { owner_id, key, tags_json, payload_json, updated_at, schema_version });
      } else if (source.startsWith("DELETE FROM resources WHERE owner_id = ? AND key = ?")) {
        resources.delete(`${params[0]}:${params[1]}`);
      } else if (source.startsWith("DELETE FROM resources WHERE owner_id = ?")) {
        for (const [k, row] of resources) if (row.owner_id === params[0]) resources.delete(k);
      } else if (source === "DELETE FROM resources") {
        resources.clear();
      } else if (source.startsWith("INSERT OR REPLACE INTO mutation_queue")) {
        const [id, owner_id, idempotency_key, kind, payload_json, created_at, attempts, last_error, status] = params as [string, number, string, string, string, number, number, string | null, string];
        mutations.set(`${owner_id}:${id}`, { id, owner_id, idempotency_key, kind, payload_json, created_at, attempts, last_error, status });
      } else if (source.startsWith("UPDATE mutation_queue")) {
        const [idempotency_key, kind, payload_json, created_at, attempts, last_error, status, owner_id, id] = params as [string, string, string, number, number, string | null, string, number, string];
        const existing = mutations.get(`${owner_id}:${id}`);
        if (existing) mutations.set(`${owner_id}:${id}`, { id, owner_id, idempotency_key, kind, payload_json, created_at, attempts, last_error, status });
      } else if (source.startsWith("DELETE FROM mutation_queue WHERE owner_id = ? AND id = ?")) {
        mutations.delete(`${params[0]}:${params[1]}`);
      } else if (source.startsWith("DELETE FROM mutation_queue WHERE owner_id = ?")) {
        for (const [k, row] of mutations) if (row.owner_id === params[0]) mutations.delete(k);
      }
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
      if (source.includes("FROM cache_meta")) {
        const value = meta.get(String(params[0]));
        return (value === undefined ? null : { v: value }) as T | null;
      }
      if (source.includes("FROM resources")) {
        const row = resources.get(`${params[0]}:${params[1]}`);
        return (row ?? null) as T | null;
      }
      return null;
    },
    async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
      if (source.includes("FROM resources")) {
        const ownerId = params[0] as number;
        const keys = new Set(params.slice(1) as string[]);
        return [...resources.values()].filter((row) => row.owner_id === ownerId && keys.has(row.key)) as T[];
      }
      if (source.includes("FROM mutation_queue")) {
        const ownerId = params[0] as number;
        return [...mutations.values()]
          .filter((row) => row.owner_id === ownerId)
          .sort((a, b) => (a.created_at !== b.created_at ? a.created_at - b.created_at : a.id.localeCompare(b.id))) as T[];
      }
      return [];
    },
    async withExclusiveTransactionAsync(task) {
      txCount++;
      await task(db);
    },
  };

  return { db, execLog, meta, resources, mutations, get txCount() { return txCount; } };
}

describe("LocalCacheAdapter (memory)", () => {
  it("supports CRUD, bulk ops, owner isolation, deleteByOwner, and clearAll", async () => {
    const cache = createMemoryCacheAdapter();
    expect(cache.backend).toBe("memory");

    await cache.put(record(1, "user-stats", { level: 5 }));
    await cache.putMany([
      record(1, "study-schedule", { dailyGoalMinutes: 60 }),
      record(2, "user-stats", { level: 99 }),
    ]);

    expect(await cache.get(1, "user-stats")).toMatchObject({ ownerId: 1, data: { level: 5 } });
    expect(await cache.get(2, "user-stats")).toMatchObject({ ownerId: 2, data: { level: 99 } });
    expect(await cache.get(2, "study-schedule")).toBeNull();

    const many = await cache.getMany(1, ["user-stats", "study-schedule", "missing"]);
    expect(Object.keys(many).sort()).toEqual(["study-schedule", "user-stats"]);
    expect(many["study-schedule"].data).toEqual({ dailyGoalMinutes: 60 });

    // Mutating returned object does not corrupt stored copy.
    (many["user-stats"].data as { level: number }).level = 1234;
    expect((await cache.get(1, "user-stats"))?.data).toEqual({ level: 5 });

    await cache.delete(1, "study-schedule");
    expect(await cache.get(1, "study-schedule")).toBeNull();

    await cache.deleteByOwner(1);
    expect(await cache.get(1, "user-stats")).toBeNull();
    expect(await cache.get(2, "user-stats")).toMatchObject({ data: { level: 99 } });

    await cache.clearAll();
    expect(await cache.get(2, "user-stats")).toBeNull();
  });

  it("supports durable mutation queue operations isolated per owner", async () => {
    const cache = createMemoryCacheAdapter();
    await cache.enqueueMutation(mutation(1, "m2", 200));
    await cache.enqueueMutation(mutation(1, "m1", 100));
    await cache.enqueueMutation(mutation(2, "m9", 50));

    expect((await cache.listMutations(1)).map((m) => m.id)).toEqual(["m1", "m2"]);
    expect((await cache.listMutations(2)).map((m) => m.id)).toEqual(["m9"]);

    await cache.updateMutation(mutation(1, "m1", 100, { attempts: 2, status: "failed", lastError: "offline" }));
    expect((await cache.listMutations(1))[0]).toMatchObject({ id: "m1", attempts: 2, status: "failed", lastError: "offline" });

    // clearAll resets read cache without dropping queued offline mutations.
    await cache.put(record(1, "home-today", { ok: true }));
    await cache.clearAll();
    expect(await cache.get(1, "home-today")).toBeNull();
    expect(await cache.listMutations(1)).toHaveLength(2);

    await cache.removeMutation(1, "m1");
    expect((await cache.listMutations(1)).map((m) => m.id)).toEqual(["m2"]);

    await cache.clearMutationsByOwner(1);
    expect(await cache.listMutations(1)).toEqual([]);
    expect(await cache.listMutations(2)).toHaveLength(1);
  });
});

describe("LocalCacheAdapter (sqlite)", () => {
  it("enables WAL mode, performs transactional CRUD, isolates owners, and manages mutations", async () => {
    const fake = createFakeSqliteDb();
    const cache = createSqliteCacheAdapter({ open: async () => fake.db });
    expect(cache.backend).toBe("sqlite");

    await cache.putMany([
      record(10, "home-today", { count: 2 }),
      record(10, "user-stats", { level: 8 }),
      record(20, "user-stats", { level: 3 }),
    ]);

    expect(fake.execLog.some((sql) => sql.includes("PRAGMA journal_mode = WAL"))).toBe(true);
    expect(fake.execLog.some((sql) => sql.includes("PRAGMA synchronous = NORMAL"))).toBe(true);
    expect(fake.txCount).toBe(1);
    expect(fake.meta.get("schema_version")).toBe(String(LOCAL_CACHE_SCHEMA_VERSION));

    const batch = await cache.getMany(10, ["home-today", "user-stats", "nope"]);
    expect(Object.keys(batch).sort()).toEqual(["home-today", "user-stats"]);
    expect(batch["home-today"].data).toEqual({ count: 2 });

    await cache.deleteByOwner(10);
    expect(await cache.get(10, "user-stats")).toBeNull();
    expect(await cache.get(20, "user-stats")).toMatchObject({ data: { level: 3 } });

    await cache.enqueueMutation(mutation(20, "mut-b", 20));
    await cache.enqueueMutation(mutation(20, "mut-a", 10));
    expect((await cache.listMutations(20)).map((m) => m.id)).toEqual(["mut-a", "mut-b"]);
    await cache.updateMutation(mutation(20, "mut-a", 10, { status: "in_flight", attempts: 1 }));
    expect((await cache.listMutations(20))[0]).toMatchObject({ id: "mut-a", status: "in_flight", attempts: 1 });
    await cache.removeMutation(20, "mut-a");
    expect((await cache.listMutations(20)).map((m) => m.id)).toEqual(["mut-b"]);
    await cache.clearMutationsByOwner(20);
    expect(await cache.listMutations(20)).toEqual([]);
  });

  it("wipes and recreates tables automatically when schema version mismatches", async () => {
    const fake = createFakeSqliteDb({ schema_version: "999" });
    fake.resources.set("7:stale-key", {
      owner_id: 7,
      key: "stale-key",
      tags_json: '["today"]',
      payload_json: '{"old":true}',
      updated_at: 100,
      schema_version: 999,
    });

    const cache = createSqliteCacheAdapter({ open: async () => fake.db, schemaVersion: LOCAL_CACHE_SCHEMA_VERSION });
    expect(await cache.get(7, "stale-key")).toBeNull();
    expect(fake.resources.size).toBe(0);
    expect(fake.meta.get("schema_version")).toBe(String(LOCAL_CACHE_SCHEMA_VERSION));
  });

  it("deletes corrupt JSON rows instead of crashing", async () => {
    const fake = createFakeSqliteDb({ schema_version: String(LOCAL_CACHE_SCHEMA_VERSION) });
    fake.resources.set("7:broken", {
      owner_id: 7,
      key: "broken",
      tags_json: '["today"]',
      payload_json: "{not valid json",
      updated_at: 100,
      schema_version: LOCAL_CACHE_SCHEMA_VERSION,
    });

    const cache = createSqliteCacheAdapter({ open: async () => fake.db });
    expect(await cache.get(7, "broken")).toBeNull();
    expect(fake.resources.has("7:broken")).toBe(false);
  });

  it("recovers from a corrupt database open via delete+recreate, and falls back to memory if unavailable", async () => {
    const fresh = createFakeSqliteDb();
    const deleteDatabase = vi.fn(async () => undefined);
    let attempts = 0;
    const recovered = createSqliteCacheAdapter({
      open: async () => {
        attempts++;
        if (attempts === 1) throw new Error("SQLITE_CORRUPT");
        return fresh.db;
      },
      deleteDatabase,
    });
    await recovered.put(record(1, "k", { ok: 1 }));
    expect(deleteDatabase).toHaveBeenCalledTimes(1);
    expect(recovered.backend).toBe("sqlite");
    expect((await recovered.get(1, "k"))?.data).toEqual({ ok: 1 });

    const degraded = createSqliteCacheAdapter({
      open: async () => { throw new Error("SQLite unavailable"); },
      deleteDatabase: async () => undefined,
    });
    await degraded.put(record(1, "k", { ok: 2 }));
    expect(degraded.backend).toBe("memory");
    expect((await degraded.get(1, "k"))?.data).toEqual({ ok: 2 });
  });
});

describe("LocalCacheAdapter (web IndexedDB fallback)", () => {
  it("falls back to memory cleanly when indexedDB is unavailable", async () => {
    const cache = createIndexedDbCacheAdapter(null);
    expect(cache.backend).toBe("memory");
    await cache.put(record(3, "user-stats", { level: 4 }));
    expect((await cache.get(3, "user-stats"))?.data).toEqual({ level: 4 });
  });

  it("falls back to memory when indexedDB.open fails (e.g. private browsing)", async () => {
    const failingFactory = {
      open: () => {
        const req = { error: null as DOMException | null, onerror: null as ((ev: Event) => void) | null };
        setTimeout(() => {
          req.error = new Error("SecurityError") as unknown as DOMException;
          req.onerror?.(new Event("error"));
        }, 0);
        return req as unknown as IDBOpenDBRequest;
      },
      deleteDatabase: () => {
        const req = { error: null as DOMException | null, onerror: null as ((ev: Event) => void) | null };
        setTimeout(() => req.onerror?.(new Event("error")), 0);
        return req as unknown as IDBOpenDBRequest;
      },
    } as unknown as IDBFactory;

    const cache = createIndexedDbCacheAdapter(failingFactory);
    await cache.put(record(4, "home-today", { fallback: true }));
    expect(cache.backend).toBe("memory");
    expect((await cache.get(4, "home-today"))?.data).toEqual({ fallback: true });
  });
});
