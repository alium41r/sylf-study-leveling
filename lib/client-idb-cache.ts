// ============================================================================
// Raw IndexedDB cache & optimistic mutation storage (`sylf_web_cache_v1`).
// ============================================================================
// Zero external dependencies (no Dexie). Falls back gracefully to a no-op
// when IndexedDB is unavailable (SSR, Node without polyfill, private mode, or
// quota/security errors) so callers stay memory-only without throwing.
// ============================================================================

export const IDB_CACHE_DB_NAME = "sylf_web_cache_v1";
export const IDB_CACHE_VERSION = 1;

const ENTRIES_STORE = "entries";
const MUTATIONS_STORE = "mutations";

export interface IdbCacheEntryInput {
  data: unknown;
  fetchedAt: number;
  url?: string;
}

export interface IdbCacheEntry extends IdbCacheEntryInput {
  cacheKey: string;
}

interface StoredIdbCacheRow {
  compoundKey: string;
  ownerId: number;
  cacheKey: string;
  data: unknown;
  fetchedAt: number;
  url?: string;
}

export type IdbQueuedMutationStatus = "pending" | "in_flight" | "failed";

export interface IdbQueuedMutation {
  id: string;
  ownerId: number;
  idempotencyKey: string;
  kind: string;
  url: string;
  method: string;
  body: unknown;
  createdAt: number;
  attempts: number;
  lastError: string | null;
  status: IdbQueuedMutationStatus;
}

interface StoredIdbMutationRow extends IdbQueuedMutation {
  compoundKey: string;
}

function compoundKey(ownerId: number, key: string): string {
  return `${ownerId}::${key}`;
}

function getIdbFactory(): IDBFactory | null {
  if (typeof window === "undefined") return null;
  try {
    const candidate =
      typeof indexedDB !== "undefined"
        ? indexedDB
        : (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    return candidate && typeof candidate.open === "function" ? candidate : null;
  } catch {
    return null;
  }
}

let cachedFactory: IDBFactory | null = null;
let cachedDbPromise: Promise<IDBDatabase | null> | null = null;
const brokenFactories = new WeakSet<IDBFactory>();

// Monotonic clear epochs prevent earlier fire-and-forget writes from landing
// after a synchronous clear/logout or owner wipe.
let globalClearEpoch = 0;
const ownerClearEpochs = new Map<number, number>();

// Lightweight serialized queue so fire-and-forget writes followed by reads or
// clears execute in deterministic order without blocking the main thread.
let opTail: Promise<void> = Promise.resolve();

function enqueueOp<T>(work: () => Promise<T>): Promise<T> {
  const run = opTail.then(work, work);
  opTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function getOwnerEpoch(ownerId: number): number {
  return ownerClearEpochs.get(ownerId) ?? 0;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function txToPromise(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(IDB_CACHE_DB_NAME, IDB_CACHE_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRIES_STORE)) {
        const entries = db.createObjectStore(ENTRIES_STORE, { keyPath: "compoundKey" });
        entries.createIndex("ownerId", "ownerId", { unique: false });
      }
      if (!db.objectStoreNames.contains(MUTATIONS_STORE)) {
        const mutations = db.createObjectStore(MUTATIONS_STORE, { keyPath: "compoundKey" });
        mutations.createIndex("ownerId", "ownerId", { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        if (cachedFactory === factory) {
          cachedDbPromise = null;
        }
      };
      db.onclose = () => {
        if (cachedFactory === factory) {
          cachedDbPromise = null;
        }
      };
      resolve(db);
    };

    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });
}

async function getDb(): Promise<IDBDatabase | null> {
  const factory = getIdbFactory();
  if (!factory || brokenFactories.has(factory)) return null;

  if (cachedFactory !== factory) {
    cachedFactory = factory;
    cachedDbPromise = null;
  }

  if (!cachedDbPromise) {
    cachedDbPromise = openDatabase(factory).catch(() => {
      brokenFactories.add(factory);
      if (cachedFactory === factory) {
        cachedDbPromise = null;
      }
      return null;
    });
  }

  return cachedDbPromise;
}

function sanitizeCloneable<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== "object") return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

function deleteIndexMatches(store: IDBObjectStore, ownerId: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cursorReq = store.index("ownerId").openCursor(IDBKeyRange.only(ownerId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) {
        resolve();
        return;
      }
      cursor.delete();
      cursor.continue();
    };
    cursorReq.onerror = () => reject(cursorReq.error ?? new Error("IndexedDB cursor failed"));
  });
}

// ─── Cache Entry Storage ─────────────────────────────────────────────────────

export function readIdbEntriesForOwner(ownerId: number): Promise<IdbCacheEntry[]> {
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return [];
    try {
      const tx = db.transaction([ENTRIES_STORE], "readonly");
      const rows = (await requestToPromise(
        tx.objectStore(ENTRIES_STORE).index("ownerId").getAll(IDBKeyRange.only(ownerId))
      )) as StoredIdbCacheRow[];
      const out: IdbCacheEntry[] = [];
      for (const row of rows) {
        if (
          row &&
          row.ownerId === ownerId &&
          typeof row.cacheKey === "string" &&
          typeof row.fetchedAt === "number" &&
          "data" in row
        ) {
          out.push({
            cacheKey: row.cacheKey,
            data: row.data,
            fetchedAt: row.fetchedAt,
            ...(typeof row.url === "string" ? { url: row.url } : {}),
          });
        }
      }
      return out;
    } catch {
      return [];
    }
  });
}

export function writeIdbEntry(
  ownerId: number,
  cacheKey: string,
  entry: IdbCacheEntryInput
): Promise<void> {
  const gEpoch = globalClearEpoch;
  const oEpoch = getOwnerEpoch(ownerId);
  return enqueueOp(async () => {
    if (gEpoch !== globalClearEpoch || oEpoch !== getOwnerEpoch(ownerId)) return;
    const db = await getDb();
    if (!db) return;
    if (gEpoch !== globalClearEpoch || oEpoch !== getOwnerEpoch(ownerId)) return;

    const buildRow = (data: unknown): StoredIdbCacheRow => ({
      compoundKey: compoundKey(ownerId, cacheKey),
      ownerId,
      cacheKey,
      data,
      fetchedAt: entry.fetchedAt,
      ...(entry.url !== undefined ? { url: entry.url } : {}),
    });

    try {
      const tx = db.transaction([ENTRIES_STORE], "readwrite");
      const store = tx.objectStore(ENTRIES_STORE);
      try {
        store.put(buildRow(entry.data));
      } catch {
        // Fallback if payload contains non-structured-cloneable values (e.g. functions)
        store.put(buildRow(sanitizeCloneable(entry.data)));
      }
      await txToPromise(tx);
    } catch {
      // Graceful no-op on quota/corruption errors.
    }
  });
}

export function deleteIdbKeys(ownerId: number, cacheKeys: string[]): Promise<void> {
  if (cacheKeys.length === 0) return Promise.resolve();
  const keys = [...cacheKeys];
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([ENTRIES_STORE], "readwrite");
      const store = tx.objectStore(ENTRIES_STORE);
      for (const key of keys) {
        store.delete(compoundKey(ownerId, key));
      }
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function deleteIdbMatchingFragments(
  ownerId: number,
  fragments: readonly string[]
): Promise<void> {
  if (fragments.length === 0) return Promise.resolve();
  const list = [...fragments];
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([ENTRIES_STORE], "readwrite");
      const store = tx.objectStore(ENTRIES_STORE);
      await new Promise<void>((resolve, reject) => {
        const cursorReq = store.index("ownerId").openCursor(IDBKeyRange.only(ownerId));
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve();
            return;
          }
          const row = cursor.value as StoredIdbCacheRow | undefined;
          const key = row?.cacheKey ?? "";
          const url = row?.url ?? "";
          if (list.some((f) => key.includes(f) || url.includes(f))) {
            cursor.delete();
          }
          cursor.continue();
        };
        cursorReq.onerror = () => reject(cursorReq.error ?? new Error("IndexedDB cursor failed"));
      });
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function clearIdbOwner(ownerId: number): Promise<void> {
  ownerClearEpochs.set(ownerId, getOwnerEpoch(ownerId) + 1);
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([ENTRIES_STORE], "readwrite");
      await deleteIndexMatches(tx.objectStore(ENTRIES_STORE), ownerId);
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function clearAllIdbCache(): Promise<void> {
  globalClearEpoch++;
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([ENTRIES_STORE, MUTATIONS_STORE], "readwrite");
      tx.objectStore(ENTRIES_STORE).clear();
      tx.objectStore(MUTATIONS_STORE).clear();
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

// ─── Optimistic Queue Storage Helpers ────────────────────────────────────────

function stripMutationRow(row: StoredIdbMutationRow | undefined): IdbQueuedMutation | null {
  if (
    !row ||
    typeof row.id !== "string" ||
    typeof row.ownerId !== "number" ||
    typeof row.kind !== "string" ||
    typeof row.url !== "string" ||
    typeof row.method !== "string"
  ) {
    return null;
  }
  return {
    id: row.id,
    ownerId: row.ownerId,
    idempotencyKey: row.idempotencyKey,
    kind: row.kind,
    url: row.url,
    method: row.method,
    body: row.body,
    createdAt: row.createdAt,
    attempts: row.attempts,
    lastError: row.lastError ?? null,
    status:
      row.status === "in_flight" || row.status === "failed" ? row.status : "pending",
  };
}

export function enqueueIdbMutation(record: IdbQueuedMutation): Promise<void> {
  const gEpoch = globalClearEpoch;
  const oEpoch = getOwnerEpoch(record.ownerId);
  return enqueueOp(async () => {
    if (gEpoch !== globalClearEpoch || oEpoch !== getOwnerEpoch(record.ownerId)) return;
    const db = await getDb();
    if (!db) return;
    if (gEpoch !== globalClearEpoch || oEpoch !== getOwnerEpoch(record.ownerId)) return;
    try {
      const tx = db.transaction([MUTATIONS_STORE], "readwrite");
      const store = tx.objectStore(MUTATIONS_STORE);
      const row: StoredIdbMutationRow = {
        ...record,
        compoundKey: compoundKey(record.ownerId, record.id),
        body: sanitizeCloneable(record.body),
      };
      store.put(row);
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function listIdbMutationsForOwner(ownerId: number): Promise<IdbQueuedMutation[]> {
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return [];
    try {
      const tx = db.transaction([MUTATIONS_STORE], "readonly");
      const rows = (await requestToPromise(
        tx.objectStore(MUTATIONS_STORE).index("ownerId").getAll(IDBKeyRange.only(ownerId))
      )) as StoredIdbMutationRow[];
      return rows
        .map(stripMutationRow)
        .filter((r): r is IdbQueuedMutation => r !== null)
        .sort((a, b) => (a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id.localeCompare(b.id)));
    } catch {
      return [];
    }
  });
}

export function updateIdbMutation(record: IdbQueuedMutation): Promise<void> {
  const gEpoch = globalClearEpoch;
  const oEpoch = getOwnerEpoch(record.ownerId);
  return enqueueOp(async () => {
    if (gEpoch !== globalClearEpoch || oEpoch !== getOwnerEpoch(record.ownerId)) return;
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([MUTATIONS_STORE], "readwrite");
      const store = tx.objectStore(MUTATIONS_STORE);
      const key = compoundKey(record.ownerId, record.id);
      const existing = await requestToPromise(store.get(key));
      if (existing) {
        const row: StoredIdbMutationRow = {
          ...record,
          compoundKey: key,
          body: sanitizeCloneable(record.body),
        };
        store.put(row);
      }
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function removeIdbMutation(ownerId: number, id: string): Promise<void> {
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([MUTATIONS_STORE], "readwrite");
      tx.objectStore(MUTATIONS_STORE).delete(compoundKey(ownerId, id));
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function clearIdbMutationsForOwner(ownerId: number): Promise<void> {
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([MUTATIONS_STORE], "readwrite");
      await deleteIndexMatches(tx.objectStore(MUTATIONS_STORE), ownerId);
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}

export function clearAllIdbMutations(): Promise<void> {
  return enqueueOp(async () => {
    const db = await getDb();
    if (!db) return;
    try {
      const tx = db.transaction([MUTATIONS_STORE], "readwrite");
      tx.objectStore(MUTATIONS_STORE).clear();
      await txToPromise(tx);
    } catch {
      // Graceful no-op.
    }
  });
}
