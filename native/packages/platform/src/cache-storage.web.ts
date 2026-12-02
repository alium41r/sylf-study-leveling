// Electron and Web persisted read cache & mutation queue: IndexedDB (`sylf-native-cache`, v1) with safe fallback to memory
// when IndexedDB is unavailable or blocked (Node/Vitest, private browsing, or quota/corruption error).
// Keeps its own IndexedDB database, completely separate from Notes (`sylf-native-notes`) and Timer Journal.
import {
  LOCAL_CACHE_IDB_NAME,
  LOCAL_CACHE_SCHEMA_VERSION,
  cloneJsonValue,
  createMemoryCacheAdapter,
  type LocalCacheAdapter,
  type LocalCacheRecord,
  type QueuedMutationRecord,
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

type StoreName = "resources" | "mutations" | "meta";

interface StoredResourceRow extends LocalCacheRecord {
  compoundKey: string;
}

interface StoredMutationRow extends QueuedMutationRecord {
  compoundKey: string;
}

const compoundKey = (ownerId: number, key: string) => `${ownerId}:${key}`;

const txDone = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
  });

const reqResult = <T,>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });

function stripResource(row: StoredResourceRow | undefined): LocalCacheRecord | null {
  if (!row || typeof row.key !== "string" || typeof row.ownerId !== "number" || !Array.isArray(row.tags)) return null;
  return {
    key: row.key,
    ownerId: row.ownerId,
    tags: [...row.tags],
    data: cloneJsonValue(row.data),
    updatedAt: row.updatedAt,
    schemaVersion: row.schemaVersion,
  };
}

function stripMutation(row: StoredMutationRow | undefined): QueuedMutationRecord | null {
  if (!row || typeof row.id !== "string" || typeof row.ownerId !== "number") return null;
  return {
    id: row.id,
    ownerId: row.ownerId,
    idempotencyKey: row.idempotencyKey,
    kind: row.kind,
    payload: cloneJsonValue(row.payload),
    createdAt: row.createdAt,
    attempts: row.attempts,
    lastError: row.lastError ?? null,
    status: row.status === "in_flight" || row.status === "failed" ? row.status : "pending",
  };
}

function deleteIndexMatches(store: IDBObjectStore, ownerId: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cursor = store.index("ownerId").openCursor(IDBKeyRange.only(ownerId));
    cursor.onsuccess = () => {
      const current = cursor.result;
      if (!current) {
        resolve();
        return;
      }
      current.delete();
      current.continue();
    };
    cursor.onerror = () => reject(cursor.error ?? new Error("IndexedDB cursor failed."));
  });
}

export interface IndexedDbCacheAdapterOptions {
  dbName?: string;
  schemaVersion?: number;
}

export function createIndexedDbCacheAdapter(
  factory: IDBFactory | null | undefined = typeof indexedDB === "undefined" ? null : indexedDB,
  options: IndexedDbCacheAdapterOptions = {},
): LocalCacheAdapter {
  if (!factory) return createMemoryCacheAdapter();

  const dbName = options.dbName ?? LOCAL_CACHE_IDB_NAME;
  const schemaVersion = options.schemaVersion ?? LOCAL_CACHE_SCHEMA_VERSION;
  const fallback = createMemoryCacheAdapter();
  let useFallback = false;
  let database: Promise<IDBDatabase | null> | undefined;

  const openDb = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(dbName, schemaVersion);
      request.onupgradeneeded = () => {
        const d = request.result;
        for (const name of ["resources", "mutations", "meta"] as StoreName[]) {
          if (d.objectStoreNames.contains(name)) d.deleteObjectStore(name);
        }
        d.createObjectStore("resources", { keyPath: "compoundKey" }).createIndex("ownerId", "ownerId");
        d.createObjectStore("mutations", { keyPath: "compoundKey" }).createIndex("ownerId", "ownerId");
        d.createObjectStore("meta", { keyPath: "k" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB cache unavailable."));
      request.onblocked = () => reject(new Error("IndexedDB cache upgrade blocked."));
    });

  const db = (): Promise<IDBDatabase | null> => {
    if (useFallback) return Promise.resolve(null);
    return (database ??= openDb()
      .then(async (d) => {
        const metaTx = d.transaction(["meta", "resources"], "readwrite");
        const metaStore = metaTx.objectStore("meta");
        const existing = (await reqResult(metaStore.get("schemaVersion"))) as { k: string; v: number } | undefined;
        if (existing && existing.v !== schemaVersion) {
          metaTx.objectStore("resources").clear();
        }
        if (!existing || existing.v !== schemaVersion) {
          metaStore.put({ k: "schemaVersion", v: schemaVersion });
        }
        await txDone(metaTx);
        return d;
      })
      .catch(async () => {
        try {
          if (typeof factory.deleteDatabase === "function") {
            await new Promise<void>((resolve) => {
              const del = factory.deleteDatabase(dbName);
              del.onsuccess = () => resolve();
              del.onerror = () => resolve();
              del.onblocked = () => resolve();
            });
          }
          const fresh = await openDb();
          const metaTx = fresh.transaction(["meta"], "readwrite");
          metaTx.objectStore("meta").put({ k: "schemaVersion", v: schemaVersion });
          await txDone(metaTx);
          return fresh;
        } catch {
          useFallback = true;
          return null;
        }
      }));
  };

  return {
    get backend() {
      return useFallback ? "memory" : "indexeddb";
    },
    async get(ownerId, key) {
      const d = await db();
      if (!d) return fallback.get(ownerId, key);
      try {
        const tx = d.transaction(["resources"], "readonly");
        const row = (await reqResult(tx.objectStore("resources").get(compoundKey(ownerId, key)))) as StoredResourceRow | undefined;
        return stripResource(row);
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
        const tx = d.transaction(["resources"], "readonly");
        const store = tx.objectStore("resources");
        const rows = await Promise.all(
          keys.map((key) => reqResult(store.get(compoundKey(ownerId, key))) as Promise<StoredResourceRow | undefined>),
        );
        for (const row of rows) {
          const parsed = stripResource(row);
          if (parsed) out[parsed.key] = parsed;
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
        const tx = d.transaction(["resources"], "readwrite");
        tx.objectStore("resources").put({
          compoundKey: compoundKey(record.ownerId, record.key),
          key: record.key,
          ownerId: record.ownerId,
          tags: [...record.tags],
          data: cloneJsonValue(record.data),
          updatedAt: record.updatedAt,
          schemaVersion: record.schemaVersion,
        });
        await txDone(tx);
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
        const tx = d.transaction(["resources"], "readwrite");
        const store = tx.objectStore("resources");
        for (const record of records) {
          store.put({
            compoundKey: compoundKey(record.ownerId, record.key),
            key: record.key,
            ownerId: record.ownerId,
            tags: [...record.tags],
            data: cloneJsonValue(record.data),
            updatedAt: record.updatedAt,
            schemaVersion: record.schemaVersion,
          });
        }
        await txDone(tx);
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
      try {
        const tx = d.transaction(["resources"], "readwrite");
        tx.objectStore("resources").delete(compoundKey(ownerId, key));
        await txDone(tx);
      } catch {
        /* Ignored. */
      }
    },
    async deleteByOwner(ownerId) {
      const d = await db();
      if (!d) {
        await fallback.deleteByOwner(ownerId);
        return;
      }
      try {
        const tx = d.transaction(["resources"], "readwrite");
        await deleteIndexMatches(tx.objectStore("resources"), ownerId);
        await txDone(tx);
      } catch {
        /* Ignored. */
      }
    },
    async clearAll() {
      const d = await db();
      if (!d) {
        await fallback.clearAll();
        return;
      }
      try {
        const tx = d.transaction(["resources"], "readwrite");
        tx.objectStore("resources").clear();
        await txDone(tx);
      } catch {
        /* Ignored. */
      }
    },
    async enqueueMutation(record) {
      const d = await db();
      if (!d) {
        await fallback.enqueueMutation(record);
        return;
      }
      const tx = d.transaction(["mutations"], "readwrite");
      tx.objectStore("mutations").put({
        compoundKey: compoundKey(record.ownerId, record.id),
        id: record.id,
        ownerId: record.ownerId,
        idempotencyKey: record.idempotencyKey,
        kind: record.kind,
        payload: cloneJsonValue(record.payload),
        createdAt: record.createdAt,
        attempts: record.attempts,
        lastError: record.lastError,
        status: record.status,
      });
      await txDone(tx);
    },
    async listMutations(ownerId) {
      const d = await db();
      if (!d) return fallback.listMutations(ownerId);
      const tx = d.transaction(["mutations"], "readonly");
      const rows = (await reqResult(
        tx.objectStore("mutations").index("ownerId").getAll(IDBKeyRange.only(ownerId)),
      )) as StoredMutationRow[];
      return rows
        .map(stripMutation)
        .filter((row): row is QueuedMutationRecord => row !== null)
        .sort((a, b) => (a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id.localeCompare(b.id)));
    },
    async updateMutation(record) {
      const d = await db();
      if (!d) {
        await fallback.updateMutation(record);
        return;
      }
      const tx = d.transaction(["mutations"], "readwrite");
      const store = tx.objectStore("mutations");
      const key = compoundKey(record.ownerId, record.id);
      const existing = await reqResult(store.get(key));
      if (existing) {
        store.put({
          compoundKey: key,
          id: record.id,
          ownerId: record.ownerId,
          idempotencyKey: record.idempotencyKey,
          kind: record.kind,
          payload: cloneJsonValue(record.payload),
          createdAt: record.createdAt,
          attempts: record.attempts,
          lastError: record.lastError,
          status: record.status,
        });
      }
      await txDone(tx);
    },
    async removeMutation(ownerId, id) {
      const d = await db();
      if (!d) {
        await fallback.removeMutation(ownerId, id);
        return;
      }
      const tx = d.transaction(["mutations"], "readwrite");
      tx.objectStore("mutations").delete(compoundKey(ownerId, id));
      await txDone(tx);
    },
    async clearMutationsByOwner(ownerId) {
      const d = await db();
      if (!d) {
        await fallback.clearMutationsByOwner(ownerId);
        return;
      }
      const tx = d.transaction(["mutations"], "readwrite");
      await deleteIndexMatches(tx.objectStore("mutations"), ownerId);
      await txDone(tx);
    },
  };
}

export function createLocalCacheAdapter(): LocalCacheAdapter {
  return createIndexedDbCacheAdapter();
}
