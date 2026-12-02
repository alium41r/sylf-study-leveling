// Android and iOS persisted read cache & mutation queue: SQLite in WAL mode via lazy `import("expo-sqlite")`.
// Uses its own database (`sylf-cache.db`), completely separate from Notes (`sylf-notes.db`) and Timer Journal.
// Schema mismatches or corrupt rows are wiped and recreated automatically; if SQLite cannot open, falls back to memory.
import type * as SQLite from "expo-sqlite";
import {
  LOCAL_CACHE_DB_NAME,
  LOCAL_CACHE_SCHEMA_VERSION,
  createMemoryCacheAdapter,
  type LocalCacheAdapter,
  type LocalCacheRecord,
  type QueuedMutationRecord,
  type QueuedMutationStatus,
} from "./cache-storage-core";

export {
  LOCAL_CACHE_DB_NAME,
  LOCAL_CACHE_IDB_NAME,
  LOCAL_CACHE_SCHEMA_VERSION,
  cloneJsonValue,
  createMemoryCacheAdapter,
  type LocalCacheAdapter,
  type LocalCacheBackend,
  type LocalCacheRecord,
  type QueuedMutationRecord,
  type QueuedMutationStatus,
} from "./cache-storage-core";

/** Minimal subset of `expo-sqlite`'s `SQLiteDatabase` needed here (also injectable in tests). */
export interface SqliteDatabaseLike {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: unknown[]): Promise<unknown>;
  getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]>;
  withExclusiveTransactionAsync?(task: (txn: SqliteDatabaseLike) => Promise<void>): Promise<void>;
}

const PRAGMAS = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
`;

const CREATE_SCHEMA = `
CREATE TABLE IF NOT EXISTS cache_meta (
  k TEXT PRIMARY KEY NOT NULL,
  v TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS resources (
  owner_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  schema_version INTEGER NOT NULL,
  PRIMARY KEY (owner_id, key)
);
CREATE INDEX IF NOT EXISTS resources_owner ON resources (owner_id);
CREATE TABLE IF NOT EXISTS mutation_queue (
  id TEXT NOT NULL,
  owner_id INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  last_error TEXT,
  status TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS mutation_queue_owner ON mutation_queue (owner_id, created_at);
`;

const DROP_SCHEMA = `
DROP TABLE IF EXISTS resources;
DROP TABLE IF EXISTS mutation_queue;
DROP TABLE IF EXISTS cache_meta;
`;

interface ResourceRow {
  owner_id: number;
  key: string;
  tags_json: string;
  payload_json: string;
  updated_at: number;
  schema_version: number;
}

interface MutationRow {
  id: string;
  owner_id: number;
  idempotency_key: string;
  kind: string;
  payload_json: string;
  created_at: number;
  attempts: number;
  last_error: string | null;
  status: string;
}

const CHUNK_SIZE = 100;

function parseResourceRow(row: ResourceRow): LocalCacheRecord | null {
  try {
    const tags = JSON.parse(row.tags_json);
    const data = JSON.parse(row.payload_json);
    if (!Array.isArray(tags)) return null;
    return {
      key: row.key,
      ownerId: row.owner_id,
      tags: tags.filter((tag): tag is string => typeof tag === "string"),
      data,
      updatedAt: row.updated_at,
      schemaVersion: row.schema_version,
    };
  } catch {
    return null;
  }
}

function parseMutationRow(row: MutationRow): QueuedMutationRecord | null {
  try {
    const payload = JSON.parse(row.payload_json);
    const status: QueuedMutationStatus =
      row.status === "in_flight" || row.status === "failed" ? row.status : "pending";
    return {
      id: row.id,
      ownerId: row.owner_id,
      idempotencyKey: row.idempotency_key,
      kind: row.kind,
      payload,
      createdAt: row.created_at,
      attempts: row.attempts,
      lastError: row.last_error,
      status,
    };
  } catch {
    return null;
  }
}

export interface SqliteCacheAdapterOptions {
  dbName?: string;
  schemaVersion?: number;
  open?: () => Promise<SqliteDatabaseLike>;
  deleteDatabase?: () => Promise<void>;
}

export function createSqliteCacheAdapter(options: SqliteCacheAdapterOptions = {}): LocalCacheAdapter {
  const dbName = options.dbName ?? LOCAL_CACHE_DB_NAME;
  const schemaVersion = options.schemaVersion ?? LOCAL_CACHE_SCHEMA_VERSION;
  const fallback = createMemoryCacheAdapter();
  let useFallback = false;
  let database: Promise<SqliteDatabaseLike | null> | undefined;

  const openNative = async (): Promise<SqliteDatabaseLike> => {
    if (options.open) return options.open();
    const sqlite = (await import("expo-sqlite")) as typeof SQLite;
    return (await sqlite.openDatabaseAsync(dbName)) as unknown as SqliteDatabaseLike;
  };

  const deleteNative = async (): Promise<void> => {
    if (options.deleteDatabase) {
      await options.deleteDatabase();
      return;
    }
    const sqlite = (await import("expo-sqlite")) as typeof SQLite;
    if (typeof sqlite.deleteDatabaseAsync === "function") {
      await sqlite.deleteDatabaseAsync(dbName);
    }
  };

  const initialize = async (d: SqliteDatabaseLike): Promise<SqliteDatabaseLike> => {
    await d.execAsync(PRAGMAS);
    await d.execAsync(CREATE_SCHEMA);
    const versionRow = await d.getFirstAsync<{ v: string }>(
      "SELECT v FROM cache_meta WHERE k = ?",
      "schema_version",
    );
    if (versionRow && versionRow.v !== String(schemaVersion)) {
      await d.execAsync(DROP_SCHEMA);
      await d.execAsync(CREATE_SCHEMA);
    }
    if (!versionRow || versionRow.v !== String(schemaVersion)) {
      await d.runAsync(
        "INSERT OR REPLACE INTO cache_meta (k, v) VALUES (?, ?)",
        "schema_version",
        String(schemaVersion),
      );
    }
    return d;
  };

  const db = (): Promise<SqliteDatabaseLike | null> => {
    if (useFallback) return Promise.resolve(null);
    return (database ??= openNative()
      .then((d) => initialize(d))
      .catch(async () => {
        // Attempt one safe wipe/recreate on corruption before falling back to memory.
        try {
          await deleteNative().catch(() => undefined);
          const fresh = await openNative();
          await fresh.execAsync(DROP_SCHEMA).catch(() => undefined);
          return await initialize(fresh);
        } catch {
          useFallback = true;
          return null;
        }
      }));
  };

  const insertResource = (target: SqliteDatabaseLike, record: LocalCacheRecord) =>
    target.runAsync(
      "INSERT OR REPLACE INTO resources (owner_id, key, tags_json, payload_json, updated_at, schema_version) VALUES (?, ?, ?, ?, ?, ?)",
      record.ownerId,
      record.key,
      JSON.stringify(record.tags),
      JSON.stringify(record.data),
      record.updatedAt,
      record.schemaVersion,
    );

  return {
    get backend() {
      return useFallback ? "memory" : "sqlite";
    },
    async get(ownerId, key) {
      const d = await db();
      if (!d) return fallback.get(ownerId, key);
      try {
        const row = await d.getFirstAsync<ResourceRow>(
          "SELECT owner_id, key, tags_json, payload_json, updated_at, schema_version FROM resources WHERE owner_id = ? AND key = ?",
          ownerId,
          key,
        );
        if (!row) return null;
        const parsed = parseResourceRow(row);
        if (!parsed) {
          await d.runAsync("DELETE FROM resources WHERE owner_id = ? AND key = ?", ownerId, key).catch(() => undefined);
          return null;
        }
        return parsed;
      } catch {
        return null;
      }
    },
    async getMany(ownerId, keys) {
      if (keys.length === 0) return {};
      const d = await db();
      if (!d) return fallback.getMany(ownerId, keys);
      const out: Record<string, LocalCacheRecord> = {};
      try {
        for (let i = 0; i < keys.length; i += CHUNK_SIZE) {
          const chunk = keys.slice(i, i + CHUNK_SIZE);
          const placeholders = chunk.map(() => "?").join(", ");
          const rows = await d.getAllAsync<ResourceRow>(
            `SELECT owner_id, key, tags_json, payload_json, updated_at, schema_version FROM resources WHERE owner_id = ? AND key IN (${placeholders})`,
            ownerId,
            ...chunk,
          );
          for (const row of rows) {
            const parsed = parseResourceRow(row);
            if (parsed) {
              out[parsed.key] = parsed;
            } else {
              await d.runAsync("DELETE FROM resources WHERE owner_id = ? AND key = ?", ownerId, row.key).catch(() => undefined);
            }
          }
        }
      } catch {
        return out;
      }
      return out;
    },
    async put(record) {
      const d = await db();
      if (!d) {
        await fallback.put(record);
        return;
      }
      try {
        await insertResource(d, record);
      } catch {
        /* Never block rendering on cache write failure. */
      }
    },
    async putMany(records) {
      if (records.length === 0) return;
      const d = await db();
      if (!d) {
        await fallback.putMany(records);
        return;
      }
      try {
        if (typeof d.withExclusiveTransactionAsync === "function") {
          await d.withExclusiveTransactionAsync(async (txn) => {
            for (const record of records) await insertResource(txn, record);
          });
        } else {
          for (const record of records) await insertResource(d, record);
        }
      } catch {
        /* Never block rendering on cache write failure. */
      }
    },
    async delete(ownerId, key) {
      const d = await db();
      if (!d) {
        await fallback.delete(ownerId, key);
        return;
      }
      await d.runAsync("DELETE FROM resources WHERE owner_id = ? AND key = ?", ownerId, key).catch(() => undefined);
    },
    async deleteByOwner(ownerId) {
      const d = await db();
      if (!d) {
        await fallback.deleteByOwner(ownerId);
        return;
      }
      await d.runAsync("DELETE FROM resources WHERE owner_id = ?", ownerId).catch(() => undefined);
    },
    async clearAll() {
      const d = await db();
      if (!d) {
        await fallback.clearAll();
        return;
      }
      await d.runAsync("DELETE FROM resources").catch(() => undefined);
    },
    async enqueueMutation(record) {
      const d = await db();
      if (!d) {
        await fallback.enqueueMutation(record);
        return;
      }
      await d.runAsync(
        "INSERT OR REPLACE INTO mutation_queue (id, owner_id, idempotency_key, kind, payload_json, created_at, attempts, last_error, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        record.id,
        record.ownerId,
        record.idempotencyKey,
        record.kind,
        JSON.stringify(record.payload),
        record.createdAt,
        record.attempts,
        record.lastError,
        record.status,
      );
    },
    async listMutations(ownerId) {
      const d = await db();
      if (!d) return fallback.listMutations(ownerId);
      const rows = await d.getAllAsync<MutationRow>(
        "SELECT id, owner_id, idempotency_key, kind, payload_json, created_at, attempts, last_error, status FROM mutation_queue WHERE owner_id = ? ORDER BY created_at ASC, id ASC",
        ownerId,
      );
      const out: QueuedMutationRecord[] = [];
      for (const row of rows) {
        const parsed = parseMutationRow(row);
        if (parsed) out.push(parsed);
      }
      return out;
    },
    async updateMutation(record) {
      const d = await db();
      if (!d) {
        await fallback.updateMutation(record);
        return;
      }
      await d.runAsync(
        "UPDATE mutation_queue SET idempotency_key = ?, kind = ?, payload_json = ?, created_at = ?, attempts = ?, last_error = ?, status = ? WHERE owner_id = ? AND id = ?",
        record.idempotencyKey,
        record.kind,
        JSON.stringify(record.payload),
        record.createdAt,
        record.attempts,
        record.lastError,
        record.status,
        record.ownerId,
        record.id,
      );
    },
    async removeMutation(ownerId, id) {
      const d = await db();
      if (!d) {
        await fallback.removeMutation(ownerId, id);
        return;
      }
      await d.runAsync("DELETE FROM mutation_queue WHERE owner_id = ? AND id = ?", ownerId, id);
    },
    async clearMutationsByOwner(ownerId) {
      const d = await db();
      if (!d) {
        await fallback.clearMutationsByOwner(ownerId);
        return;
      }
      await d.runAsync("DELETE FROM mutation_queue WHERE owner_id = ?", ownerId);
    },
  };
}

export function createLocalCacheAdapter(): LocalCacheAdapter {
  return createSqliteCacheAdapter();
}
