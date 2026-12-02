// Shared types, constants, and Hermes-portable in-memory LocalCacheAdapter.
// Kept in its own stem (`cache-storage-core.ts`) so Metro's platform resolution for `cache-storage.{ts,native.ts,web.ts}`
// never resolves an extensionless `./cache-storage` import back to the platform file itself.

export const LOCAL_CACHE_SCHEMA_VERSION = 1;
export const LOCAL_CACHE_DB_NAME = "sylf-cache.db";
export const LOCAL_CACHE_IDB_NAME = "sylf-native-cache";

export type LocalCacheBackend = "sqlite" | "indexeddb" | "memory";

export interface LocalCacheRecord {
  key: string;
  ownerId: number;
  tags: string[];
  data: unknown;
  updatedAt: number;
  schemaVersion: number;
}

export type QueuedMutationStatus = "pending" | "in_flight" | "failed";

export interface QueuedMutationRecord {
  id: string;
  ownerId: number;
  idempotencyKey: string;
  kind: string;
  payload: unknown;
  createdAt: number;
  attempts: number;
  lastError: string | null;
  status: QueuedMutationStatus;
}

export interface LocalCacheAdapter {
  readonly backend: LocalCacheBackend;
  get(ownerId: number, key: string): Promise<LocalCacheRecord | null>;
  getMany(ownerId: number, keys: readonly string[]): Promise<Record<string, LocalCacheRecord>>;
  put(record: LocalCacheRecord): Promise<void>;
  putMany(records: readonly LocalCacheRecord[]): Promise<void>;
  delete(ownerId: number, key: string): Promise<void>;
  deleteByOwner(ownerId: number): Promise<void>;
  clearAll(): Promise<void>;
  enqueueMutation(record: QueuedMutationRecord): Promise<void>;
  listMutations(ownerId: number): Promise<QueuedMutationRecord[]>;
  updateMutation(record: QueuedMutationRecord): Promise<void>;
  removeMutation(ownerId: number, id: string): Promise<void>;
  clearMutationsByOwner(ownerId: number): Promise<void>;
}

/** Deep-clones JSON-compatible payloads without `structuredClone` (Hermes-portable). */
export function cloneJsonValue<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== "object") return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

function cloneRecord(record: LocalCacheRecord): LocalCacheRecord {
  return {
    key: record.key,
    ownerId: record.ownerId,
    tags: [...record.tags],
    data: cloneJsonValue(record.data),
    updatedAt: record.updatedAt,
    schemaVersion: record.schemaVersion,
  };
}

function cloneMutation(record: QueuedMutationRecord): QueuedMutationRecord {
  return {
    id: record.id,
    ownerId: record.ownerId,
    idempotencyKey: record.idempotencyKey,
    kind: record.kind,
    payload: cloneJsonValue(record.payload),
    createdAt: record.createdAt,
    attempts: record.attempts,
    lastError: record.lastError,
    status: record.status,
  };
}

export function createMemoryCacheAdapter(): LocalCacheAdapter {
  const resources = new Map<number, Map<string, LocalCacheRecord>>();
  const mutations = new Map<number, Map<string, QueuedMutationRecord>>();

  const ownerResources = (ownerId: number) => {
    let bucket = resources.get(ownerId);
    if (!bucket) {
      bucket = new Map();
      resources.set(ownerId, bucket);
    }
    return bucket;
  };

  const ownerMutations = (ownerId: number) => {
    let bucket = mutations.get(ownerId);
    if (!bucket) {
      bucket = new Map();
      mutations.set(ownerId, bucket);
    }
    return bucket;
  };

  return {
    backend: "memory",
    async get(ownerId, key) {
      const record = resources.get(ownerId)?.get(key);
      return record ? cloneRecord(record) : null;
    },
    async getMany(ownerId, keys) {
      const out: Record<string, LocalCacheRecord> = {};
      const bucket = resources.get(ownerId);
      if (!bucket || keys.length === 0) return out;
      for (const key of keys) {
        const record = bucket.get(key);
        if (record) out[key] = cloneRecord(record);
      }
      return out;
    },
    async put(record) {
      ownerResources(record.ownerId).set(record.key, cloneRecord(record));
    },
    async putMany(records) {
      for (const record of records) {
        ownerResources(record.ownerId).set(record.key, cloneRecord(record));
      }
    },
    async delete(ownerId, key) {
      resources.get(ownerId)?.delete(key);
    },
    async deleteByOwner(ownerId) {
      resources.delete(ownerId);
    },
    async clearAll() {
      resources.clear();
    },
    async enqueueMutation(record) {
      ownerMutations(record.ownerId).set(record.id, cloneMutation(record));
    },
    async listMutations(ownerId) {
      const bucket = mutations.get(ownerId);
      if (!bucket) return [];
      return [...bucket.values()]
        .sort((a, b) => (a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id.localeCompare(b.id)))
        .map(cloneMutation);
    },
    async updateMutation(record) {
      const bucket = mutations.get(record.ownerId);
      if (!bucket || !bucket.has(record.id)) return;
      bucket.set(record.id, cloneMutation(record));
    },
    async removeMutation(ownerId, id) {
      mutations.get(ownerId)?.delete(id);
    },
    async clearMutationsByOwner(ownerId) {
      mutations.delete(ownerId);
    },
  };
}
