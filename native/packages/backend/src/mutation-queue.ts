// Durable offline mutation queue for user-owned data edits only (Phase 5).
//
// Safety invariant: ONLY explicit user-owned mutations in `USER_OWNED_MUTATION_KINDS` may enter this queue.
// Server-authoritative actions (reward/XP claims, session settlement/ledgers, Focus Parties/Realtime, AI/Sylvie & Planner generation)
// are strictly rejected at the boundary and never queued or computed locally.
//
// Platform-free & Hermes-portable: no `structuredClone`, no `window`, no `AbortSignal.prototype.throwIfAborted`.
import type { AuthModel } from "./auth-model";
import type { Connectivity } from "./connectivity";
import type { Quest } from "./contracts";
import { BackendError, describeFailure, type BackendErrorKind } from "./errors";
import type { EventData } from "./plan";
import type { NewCalendarEvent, Reads } from "./reads";
import type { ResourceStore } from "./resources";

/** Explicit allowlist of user-owned mutations allowed in the durable offline queue. */
export const USER_OWNED_MUTATION_KINDS = [
  "complete_quest",
  "create_event",
  "save_schedule",
] as const;

export type UserOwnedMutationKind = (typeof USER_OWNED_MUTATION_KINDS)[number];

const ALLOWED_KINDS = new Set<string>(USER_OWNED_MUTATION_KINDS);

export function isUserOwnedMutationKind(kind: string): kind is UserOwnedMutationKind {
  return ALLOWED_KINDS.has(kind);
}

export type QueuedMutationStatus = "pending" | "in_flight" | "failed";

/** Structurally compatible with `@sylf/platform`'s `QueuedMutationRecord`. */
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

/** Platform-free persistence port structurally compatible with `@sylf/platform`'s `LocalCacheAdapter` mutation methods. */
export interface MutationQueuePort {
  enqueueMutation(record: QueuedMutationRecord): Promise<void>;
  listMutations(ownerId: number): Promise<QueuedMutationRecord[]>;
  updateMutation(record: QueuedMutationRecord): Promise<void>;
  removeMutation(ownerId: number, id: string): Promise<void>;
  clearMutationsByOwner(ownerId: number): Promise<void>;
}

export type CompleteQuestMutationPayload = Pick<Quest, "id" | "plannedMinutes" | "executionVersion"> & {
  /** Optional quest title used for clearer conflict notices. */
  title?: string;
};

export type CreateEventMutationPayload = NewCalendarEvent | { id: string; data: EventData };

export interface SaveScheduleMutationPayload {
  dailyGoalMinutes?: number;
  restDays?: number[];
}

export interface MutationPayloadMap {
  complete_quest: CompleteQuestMutationPayload;
  create_event: CreateEventMutationPayload;
  save_schedule: SaveScheduleMutationPayload;
}

export interface EnqueueMutationOptions {
  idempotencyKey?: string;
  /** Called if the server refuses (409/404/400/403) or a non-idempotent write times out with unknown outcome. */
  onRollback?: (error: BackendError) => void;
  /** Additional narrow resource keys to invalidate alongside the kind's defaults. */
  narrowKeys?: readonly string[];
}

export interface MutationConflictNotice {
  id: string;
  kind: UserOwnedMutationKind;
  message: string;
  reason: BackendErrorKind;
  at: number;
}

export interface MutationQueueState {
  ownerId: number | null;
  pending: number;
  syncing: boolean;
  offline: boolean;
  lastError: string | null;
  recentConflict: MutationConflictNotice | null;
  items: readonly QueuedMutationRecord[];
}

export interface MutationQueue {
  enqueue<K extends UserOwnedMutationKind>(
    kind: K,
    payload: MutationPayloadMap[K],
    options?: EnqueueMutationOptions,
  ): Promise<QueuedMutationRecord>;
  /** Single-flighted serial FIFO drain for the active signed-in owner. */
  drain(): Promise<void>;
  /** Foreground wake or manual nudge. */
  wake(): void;
  /** Clears last transient error, resets backoff, and attempts a drain now. */
  retry(): void;
  /** Clears visible error and conflict notice. */
  clearError(): void;
  /** Permanently wipes a deleted account's queued mutations without touching other owners. */
  forgetOwner(ownerId: number): Promise<void>;
  state(): MutationQueueState;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

export interface CreateMutationQueueOptions {
  auth: AuthModel;
  reads: Reads;
  resources: ResourceStore;
  connectivity: Connectivity;
  storage?: MutationQueuePort | null;
  now?: () => number;
  timers?: { set: (work: () => void, ms: number) => unknown; clear: (handle: unknown) => void };
}

export const MUTATION_BACKOFF_MS = [2_000, 5_000, 15_000, 30_000] as const;

const NARROW_KEYS_BY_KIND: Record<UserOwnedMutationKind, readonly string[]> = {
  complete_quest: ["user-stats", "home-today", "plan-quests", "quests-all", "quests-today"],
  create_event: ["home-today"],
  save_schedule: ["study-schedule", "home-today"],
};

const NARROW_TAGS_BY_KIND: Partial<Record<UserOwnedMutationKind, readonly string[]>> = {
  // Only `plan-month-*` carries the `calendar` tag, avoiding broad invalidation storms.
  create_event: ["calendar"],
};

function isIdempotentKind(kind: UserOwnedMutationKind): boolean {
  return kind === "create_event" || kind === "save_schedule";
}

/** Deep-clones JSON-compatible payloads without `structuredClone` (Hermes-portable). */
function cloneJson<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== "object") return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

function cloneRecord(record: QueuedMutationRecord): QueuedMutationRecord {
  return {
    id: record.id,
    ownerId: record.ownerId,
    idempotencyKey: record.idempotencyKey,
    kind: record.kind,
    payload: cloneJson(record.payload),
    createdAt: record.createdAt,
    attempts: record.attempts,
    lastError: record.lastError,
    status: record.status,
  };
}

function createMemoryMutationPort(): MutationQueuePort {
  const buckets = new Map<number, Map<string, QueuedMutationRecord>>();
  const bucketFor = (ownerId: number) => {
    let map = buckets.get(ownerId);
    if (!map) {
      map = new Map();
      buckets.set(ownerId, map);
    }
    return map;
  };
  return {
    async enqueueMutation(record) {
      bucketFor(record.ownerId).set(record.id, cloneRecord(record));
    },
    async listMutations(ownerId) {
      const map = buckets.get(ownerId);
      if (!map) return [];
      return [...map.values()]
        .sort((a, b) => (a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id.localeCompare(b.id)))
        .map(cloneRecord);
    },
    async updateMutation(record) {
      const map = buckets.get(record.ownerId);
      if (!map || !map.has(record.id)) return;
      map.set(record.id, cloneRecord(record));
    },
    async removeMutation(ownerId, id) {
      buckets.get(ownerId)?.delete(id);
    },
    async clearMutationsByOwner(ownerId) {
      buckets.delete(ownerId);
    },
  };
}

function defaultIdempotencyKey<K extends UserOwnedMutationKind>(
  ownerId: number,
  kind: K,
  payload: MutationPayloadMap[K],
  stamp: number,
): string {
  if (kind === "complete_quest") {
    const p = payload as CompleteQuestMutationPayload;
    return `complete_quest:${ownerId}:${p.id}`;
  }
  if (kind === "create_event") {
    const p = payload as CreateEventMutationPayload;
    return `create_event:${ownerId}:${p.id}`;
  }
  return `save_schedule:${ownerId}:${stamp}`;
}

function mergeSchedulePayloads(
  records: readonly QueuedMutationRecord[],
  extra?: SaveScheduleMutationPayload,
): SaveScheduleMutationPayload {
  const merged: SaveScheduleMutationPayload = {};
  for (const record of records) {
    const p = (record.payload ?? {}) as SaveScheduleMutationPayload;
    if (p.dailyGoalMinutes !== undefined) merged.dailyGoalMinutes = p.dailyGoalMinutes;
    if (p.restDays !== undefined) merged.restDays = [...p.restDays];
  }
  if (extra) {
    if (extra.dailyGoalMinutes !== undefined) merged.dailyGoalMinutes = extra.dailyGoalMinutes;
    if (extra.restDays !== undefined) merged.restDays = [...extra.restDays];
  }
  return merged;
}

function conflictMessageFor(record: QueuedMutationRecord, error: BackendError): string {
  if (record.kind === "complete_quest") {
    const title = (record.payload as CompleteQuestMutationPayload | null)?.title;
    const label = title ? `"${title}"` : "That quest";
    if (error.kind === "timeout") {
      return `Timed out saving ${label}. Refreshed latest status from Sylf.`;
    }
    if (error.kind === "conflict") {
      return `${label} changed elsewhere and was refreshed from Sylf.`;
    }
    if (error.kind === "not-found") {
      return `${label} no longer exists on Sylf.`;
    }
    return describeFailure(error);
  }
  if (record.kind === "create_event") {
    if (error.kind === "invalid") return `Event was not saved: ${describeFailure(error)}`;
    return describeFailure(error);
  }
  if (record.kind === "save_schedule") {
    return `Schedule update was not saved: ${describeFailure(error)}`;
  }
  return describeFailure(error);
}

export function createMutationQueue({
  auth,
  reads,
  resources,
  connectivity,
  storage: providedStorage = null,
  now = Date.now,
  timers = { set: (work, ms) => setTimeout(work, ms), clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>) },
}: CreateMutationQueueOptions): MutationQueue {
  const storage = providedStorage ?? createMemoryMutationPort();
  const listeners = new Set<() => void>();

  interface RuntimeMeta {
    rollbacks: ((error: BackendError) => void)[];
    narrowKeys: string[];
  }
  const metaById = new Map<string, RuntimeMeta>();

  let activeOwnerId: number | null = null;
  let generation = 0;
  let idSeq = 0;
  let backoffIndex = 0;
  let retryHandle: unknown;
  let endOfflineWait: (() => void) | undefined;
  let activeDrain: Promise<void> | null = null;
  let drainRequestedAgain = false;
  let backoffPending = false;
  let disposed = false;

  let snapshot: MutationQueueState = {
    ownerId: null,
    pending: 0,
    syncing: false,
    offline: connectivity.state() === "offline",
    lastError: null,
    recentConflict: null,
    items: [],
  };

  const nextId = () => {
    idSeq += 1;
    const uuid = typeof globalThis.crypto?.randomUUID === "function" ? globalThis.crypto.randomUUID() : null;
    return uuid ? `mut_${uuid}` : `mut_${now()}_${idSeq}`;
  };

  const publish = (changes: Partial<MutationQueueState>) => {
    const next: MutationQueueState = { ...snapshot, ...changes };
    if (
      next.ownerId === snapshot.ownerId &&
      next.pending === snapshot.pending &&
      next.syncing === snapshot.syncing &&
      next.offline === snapshot.offline &&
      next.lastError === snapshot.lastError &&
      next.recentConflict === snapshot.recentConflict &&
      next.items === snapshot.items
    ) {
      return;
    }
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  const stopRetryTimer = () => {
    if (retryHandle !== undefined) {
      timers.clear(retryHandle);
      retryHandle = undefined;
    }
  };

  const stopOfflineWait = () => {
    endOfflineWait?.();
    endOfflineWait = undefined;
  };

  const ensureOfflineWait = () => {
    if (!endOfflineWait && !disposed) {
      endOfflineWait = connectivity.wait();
    }
  };

  const registerMeta = (id: string, options?: EnqueueMutationOptions) => {
    let meta = metaById.get(id);
    if (!meta) {
      meta = { rollbacks: [], narrowKeys: [] };
      metaById.set(id, meta);
    }
    if (options?.onRollback) meta.rollbacks.push(options.onRollback);
    if (options?.narrowKeys?.length) {
      for (const key of options.narrowKeys) {
        if (!meta.narrowKeys.includes(key)) meta.narrowKeys.push(key);
      }
    }
  };

  const mergeMetaInto = (targetId: string, sourceIds: readonly string[]) => {
    let target = metaById.get(targetId);
    if (!target) {
      target = { rollbacks: [], narrowKeys: [] };
      metaById.set(targetId, target);
    }
    for (const sourceId of sourceIds) {
      if (sourceId === targetId) continue;
      const source = metaById.get(sourceId);
      if (!source) continue;
      for (const cb of source.rollbacks) target.rollbacks.push(cb);
      for (const key of source.narrowKeys) {
        if (!target.narrowKeys.includes(key)) target.narrowKeys.push(key);
      }
      metaById.delete(sourceId);
    }
  };

  const invalidateFor = (kind: UserOwnedMutationKind, id: string) => {
    const extraKeys = metaById.get(id)?.narrowKeys ?? [];
    const keys = [...NARROW_KEYS_BY_KIND[kind], ...extraKeys];
    if (keys.length > 0) resources.invalidateKeys(keys);
    const tags = NARROW_TAGS_BY_KIND[kind];
    if (tags) {
      for (const tag of tags) resources.invalidate(tag);
    }
  };

  const runRollbacks = (id: string, error: BackendError) => {
    const meta = metaById.get(id);
    if (!meta) return;
    for (const rollback of meta.rollbacks) {
      try {
        rollback(error);
      } catch {
        /* Never let a screen rollback callback break queue draining. */
      }
    }
  };

  const executeRecord = async (kind: UserOwnedMutationKind, payload: unknown): Promise<void> => {
    if (kind === "complete_quest") {
      const p = payload as CompleteQuestMutationPayload;
      await reads.completeQuest({
        id: p.id,
        plannedMinutes: p.plannedMinutes,
        executionVersion: p.executionVersion,
      });
      return;
    }
    if (kind === "create_event") {
      const p = payload as CreateEventMutationPayload;
      if (p && typeof p === "object" && "data" in p) {
        await reads.plan.createEvent(p.id, p.data);
      } else {
        await reads.createEvent(p);
      }
      return;
    }
    if (kind === "save_schedule") {
      const p = payload as SaveScheduleMutationPayload;
      await reads.saveSchedule(p);
      return;
    }
  };

  const syncItemsFromStorage = async (ownerId: number, runGen: number): Promise<QueuedMutationRecord[]> => {
    const items = await storage.listMutations(ownerId).catch(() => [] as QueuedMutationRecord[]);
    if (disposed || runGen !== generation || activeOwnerId !== ownerId) return [];
    publish({ items, pending: items.length, offline: connectivity.state() === "offline" });
    return items;
  };

  const scheduleBackoffRetry = (ownerId: number, runGen: number, retryAfterMs?: number) => {
    stopRetryTimer();
    if (disposed || runGen !== generation || activeOwnerId !== ownerId) return;
    backoffPending = true;
    if (connectivity.state() === "offline") {
      ensureOfflineWait();
      return;
    }
    const delayMs =
      retryAfterMs !== undefined && Number.isFinite(retryAfterMs) && retryAfterMs > 0
        ? retryAfterMs
        : MUTATION_BACKOFF_MS[Math.min(backoffIndex, MUTATION_BACKOFF_MS.length - 1)];
    backoffIndex = Math.min(backoffIndex + 1, MUTATION_BACKOFF_MS.length - 1);
    retryHandle = timers.set(() => {
      retryHandle = undefined;
      backoffPending = false;
      if (disposed || runGen !== generation || activeOwnerId !== ownerId) return;
      void drain();
    }, delayMs);
  };

  const runDrain = async (): Promise<void> => {
    const ownerId = activeOwnerId;
    const runGen = generation;
    if (disposed || ownerId === null) return;

    stopRetryTimer();

    if (connectivity.state() === "offline") {
      const items = await syncItemsFromStorage(ownerId, runGen);
      if (items.length > 0 && runGen === generation && activeOwnerId === ownerId) {
        ensureOfflineWait();
      }
      publish({ syncing: false, offline: true });
      return;
    }

    let items = await syncItemsFromStorage(ownerId, runGen);
    if (disposed || runGen !== generation || activeOwnerId !== ownerId) return;
    if (items.length === 0) {
      backoffIndex = 0;
      stopOfflineWait();
      publish({ syncing: false, items: [], pending: 0 });
      return;
    }

    publish({ syncing: true, offline: false });

    while (!disposed && runGen === generation && activeOwnerId === ownerId) {
      items = await syncItemsFromStorage(ownerId, runGen);
      if (disposed || runGen !== generation || activeOwnerId !== ownerId) break;
      if (items.length === 0) {
        backoffIndex = 0;
        stopOfflineWait();
        publish({ syncing: false, lastError: null, items: [], pending: 0 });
        return;
      }

      if (connectivity.state() === "offline") {
        ensureOfflineWait();
        publish({ syncing: false, offline: true });
        return;
      }

      let head = items[0];

      // Drop any unknown/disallowed kind that might exist from corrupted storage.
      if (!isUserOwnedMutationKind(head.kind)) {
        await storage.removeMutation(ownerId, head.id).catch(() => undefined);
        metaById.delete(head.id);
        continue;
      }
      const kind: UserOwnedMutationKind = head.kind;

      // Coalesce any consecutive/trailing pending `save_schedule` entries for the same owner into one PATCH.
      if (kind === "save_schedule") {
        const trailingSchedules = items.slice(1).filter((item) => item.kind === "save_schedule" && item.status === "pending");
        if (trailingSchedules.length > 0) {
          const allSchedules = [head, ...trailingSchedules];
          const mergedPayload = mergeSchedulePayloads(allSchedules);
          const newest = trailingSchedules[trailingSchedules.length - 1];
          const coalesced: QueuedMutationRecord = {
            ...head,
            idempotencyKey: newest.idempotencyKey,
            payload: mergedPayload,
          };
          await storage.updateMutation(coalesced).catch(() => undefined);
          mergeMetaInto(
            head.id,
            trailingSchedules.map((item) => item.id),
          );
          for (const extra of trailingSchedules) {
            await storage.removeMutation(ownerId, extra.id).catch(() => undefined);
          }
          head = coalesced;
        }
      }

      const inFlight: QueuedMutationRecord = {
        ...head,
        status: "in_flight",
        attempts: head.attempts + 1,
        lastError: null,
      };
      await storage.updateMutation(inFlight).catch(() => undefined);
      if (runGen === generation && activeOwnerId === ownerId) {
        const nextItems = items.map((item) => (item.id === head.id ? inFlight : item));
        publish({ items: nextItems, pending: nextItems.length, syncing: true });
      }

      try {
        await executeRecord(kind, inFlight.payload);
        // Server accepted: always remove for this owner even if the user switched accounts mid-flight.
        await storage.removeMutation(ownerId, head.id).catch(() => undefined);
        if (runGen === generation && activeOwnerId === ownerId) {
          invalidateFor(kind, head.id);
          backoffIndex = 0;
          publish({ lastError: null });
        }
        metaById.delete(head.id);
      } catch (thrown) {
        const error =
          thrown instanceof BackendError
            ? thrown
            : new BackendError("server", "Sylf had a problem. Try again shortly.");

        // 1. Idempotent duplicate for create_event (409) -> already synced cleanly.
        if (kind === "create_event" && error.kind === "conflict") {
          await storage.removeMutation(ownerId, head.id).catch(() => undefined);
          if (runGen === generation && activeOwnerId === ownerId) {
            invalidateFor(kind, head.id);
            backoffIndex = 0;
            publish({ lastError: null });
          }
          metaById.delete(head.id);
          continue;
        }

        // 2. Session ended / cancelled / not-configured -> preserve persisted mutation for this owner and stop.
        if (error.kind === "signed-out" || error.kind === "cancelled" || error.kind === "not-configured") {
          backoffPending = true;
          await storage.updateMutation({ ...inFlight, status: "pending", lastError: null }).catch(() => undefined);
          if (runGen === generation && activeOwnerId === ownerId) {
            await syncItemsFromStorage(ownerId, runGen);
            publish({ syncing: false });
          }
          return;
        }

        // 3. Offline -> keep pending, subscribe to connectivity recovery, stop draining.
        if (error.kind === "offline") {
          backoffPending = true;
          const message = describeFailure(error);
          await storage.updateMutation({ ...inFlight, status: "pending", lastError: message }).catch(() => undefined);
          if (runGen === generation && activeOwnerId === ownerId) {
            await syncItemsFromStorage(ownerId, runGen);
            ensureOfflineWait();
            publish({ syncing: false, offline: true, lastError: message });
          }
          return;
        }

        // 4. Timeout on a non-idempotent mutation -> unknown outcome! Do NOT blindly double-send; reconcile from server.
        if (error.kind === "timeout" && !isIdempotentKind(kind)) {
          await storage.removeMutation(ownerId, head.id).catch(() => undefined);
          if (runGen === generation && activeOwnerId === ownerId) {
            runRollbacks(head.id, error);
            invalidateFor(kind, head.id);
            publish({
              recentConflict: {
                id: head.id,
                kind,
                reason: "timeout",
                message: conflictMessageFor(head, error),
                at: now(),
              },
            });
          }
          metaById.delete(head.id);
          continue;
        }

        // 5. Transient retryable errors (5xx, 429, or timeout on an idempotent mutation) -> keep pending with backoff.
        if (
          error.kind === "server" ||
          error.kind === "rate-limited" ||
          (error.kind === "timeout" && isIdempotentKind(kind))
        ) {
          const message = describeFailure(error);
          await storage.updateMutation({ ...inFlight, status: "pending", lastError: message }).catch(() => undefined);
          if (runGen === generation && activeOwnerId === ownerId) {
            await syncItemsFromStorage(ownerId, runGen);
            scheduleBackoffRetry(ownerId, runGen, error.detail.retryAfterMs);
            publish({ syncing: false, lastError: message });
          }
          return;
        }

        // 6. Permanent refusal (409 conflict for quest/schedule, 404 not-found, 400/422 invalid, 403 forbidden, contract):
        // Drop stale entry, roll back optimistic UI, surface conflict notice, and reload server truth cleanly.
        await storage.removeMutation(ownerId, head.id).catch(() => undefined);
        if (runGen === generation && activeOwnerId === ownerId) {
          runRollbacks(head.id, error);
          invalidateFor(kind, head.id);
          publish({
            recentConflict: {
              id: head.id,
              kind,
              reason: error.kind,
              message: conflictMessageFor(head, error),
              at: now(),
            },
          });
        }
        metaById.delete(head.id);
      }
    }

    if (runGen === generation && activeOwnerId === ownerId) {
      publish({ syncing: false });
    }
  };

  function drain(): Promise<void> {
    if (disposed || activeOwnerId === null) return Promise.resolve();
    if (activeDrain) {
      drainRequestedAgain = true;
      return activeDrain;
    }
    const loop = (async () => {
      try {
        do {
          drainRequestedAgain = false;
          backoffPending = false;
          await runDrain();
        } while (
          drainRequestedAgain &&
          !backoffPending &&
          !disposed &&
          activeOwnerId !== null &&
          connectivity.state() !== "offline"
        );
      } finally {
        activeDrain = null;
      }
    })();
    activeDrain = loop;
    return loop;
  }

  /** Recovers any persisted entries left `in_flight` by a prior crash/restart before draining. */
  const hydrateOwnerQueue = async (ownerId: number, runGen: number) => {
    const persisted = await storage.listMutations(ownerId).catch(() => [] as QueuedMutationRecord[]);
    if (disposed || runGen !== generation || activeOwnerId !== ownerId) return;

    let reconciledNonIdempotent = false;
    for (const record of persisted) {
      if (record.status !== "in_flight") continue;
      if (!isUserOwnedMutationKind(record.kind)) {
        await storage.removeMutation(ownerId, record.id).catch(() => undefined);
        continue;
      }
      if (isIdempotentKind(record.kind)) {
        await storage.updateMutation({ ...record, status: "pending" }).catch(() => undefined);
      } else {
        // Non-idempotent write interrupted mid-flight: reconcile from server instead of blind double-send.
        await storage.removeMutation(ownerId, record.id).catch(() => undefined);
        invalidateFor(record.kind, record.id);
        reconciledNonIdempotent = true;
      }
    }

    const items = await syncItemsFromStorage(ownerId, runGen);
    if (disposed || runGen !== generation || activeOwnerId !== ownerId) return;
    if (items.length === 0) {
      if (reconciledNonIdempotent) publish({ syncing: false });
      return;
    }
    if (connectivity.state() === "offline") {
      ensureOfflineWait();
    } else if (!activeDrain && !backoffPending) {
      void drain();
    }
  };

  const followAuth = () => {
    const authSnap = auth.getSnapshot();
    const wanted = authSnap.status === "signed-in" ? authSnap.userId : null;
    if (wanted === activeOwnerId) return;

    generation += 1;
    stopRetryTimer();
    stopOfflineWait();
    backoffIndex = 0;
    metaById.clear();
    activeOwnerId = wanted;

    // Departing owner's persisted mutations stay safely keyed by ownerId in storage (never deleted on sign-out).
    publish({
      ownerId: wanted,
      pending: 0,
      syncing: false,
      offline: connectivity.state() === "offline",
      lastError: null,
      recentConflict: null,
      items: [],
    });

    if (wanted !== null) {
      const runGen = generation;
      void hydrateOwnerQueue(wanted, runGen);
    }
  };

  const stopAuth = auth.subscribe(followAuth);
  const stopConnectivity = connectivity.subscribe(() => {
    const isOffline = connectivity.state() === "offline";
    publish({ offline: isOffline });
    if (!isOffline) {
      backoffIndex = 0;
      stopOfflineWait();
      if (activeOwnerId !== null) void drain();
    } else if (snapshot.pending > 0) {
      ensureOfflineWait();
    }
  });

  followAuth();

  return {
    async enqueue(kind, payload, options = {}) {
      if (!isUserOwnedMutationKind(kind)) {
        throw new BackendError(
          "invalid",
          `Mutation kind "${String(kind)}" is server-authoritative and cannot be queued locally.`,
          { code: "MUTATION_KIND_FORBIDDEN" },
        );
      }
      const ownerId = activeOwnerId;
      if (ownerId === null) {
        throw new BackendError("signed-out", "Sign in to continue.");
      }

      const runGen = generation;
      const stamp = now();
      const idempotencyKey = options.idempotencyKey ?? defaultIdempotencyKey(ownerId, kind, payload, stamp);
      const existing = await storage.listMutations(ownerId);

      // Coalesce consecutive pending `save_schedule` entries for the same owner (LWW per owner).
      if (kind === "save_schedule") {
        const pendingSchedules = existing.filter((item) => item.kind === "save_schedule" && item.status === "pending");
        if (pendingSchedules.length > 0) {
          const primary = pendingSchedules[0];
          const extras = pendingSchedules.slice(1);
          const merged = mergeSchedulePayloads(pendingSchedules, payload as SaveScheduleMutationPayload);
          const updated: QueuedMutationRecord = {
            ...primary,
            idempotencyKey,
            payload: cloneJson(merged),
            lastError: null,
            status: "pending",
          };
          await storage.updateMutation(updated);
          registerMeta(primary.id, options);
          if (extras.length > 0) {
            mergeMetaInto(
              primary.id,
              extras.map((item) => item.id),
            );
            for (const extra of extras) {
              await storage.removeMutation(ownerId, extra.id);
            }
          }
          await syncItemsFromStorage(ownerId, runGen);
          if (connectivity.state() === "offline") {
            ensureOfflineWait();
          } else {
            void drain();
          }
          return updated;
        }
      }

      // Deduplicate identical pending/in-flight idempotencyKey for the same owner.
      const duplicate = existing.find((item) => item.idempotencyKey === idempotencyKey);
      if (duplicate) {
        registerMeta(duplicate.id, options);
        await syncItemsFromStorage(ownerId, runGen);
        if (connectivity.state() !== "offline") void drain();
        return duplicate;
      }

      const record: QueuedMutationRecord = {
        id: nextId(),
        ownerId,
        idempotencyKey,
        kind,
        payload: cloneJson(payload),
        createdAt: stamp,
        attempts: 0,
        lastError: null,
        status: "pending",
      };
      registerMeta(record.id, options);
      await storage.enqueueMutation(record);
      await syncItemsFromStorage(ownerId, runGen);

      if (connectivity.state() === "offline") {
        ensureOfflineWait();
      } else {
        void drain();
      }
      return record;
    },
    drain,
    wake() {
      if (disposed || activeOwnerId === null) return;
      stopRetryTimer();
      backoffIndex = 0;
      if (connectivity.state() === "offline") {
        if (snapshot.pending > 0) ensureOfflineWait();
        connectivity.wake();
      } else {
        void drain();
      }
    },
    retry() {
      if (disposed || activeOwnerId === null) return;
      stopRetryTimer();
      backoffIndex = 0;
      publish({ lastError: null });
      if (connectivity.state() === "offline") {
        if (snapshot.pending > 0) ensureOfflineWait();
        connectivity.wake();
      } else {
        void drain();
      }
    },
    clearError() {
      publish({ lastError: null, recentConflict: null });
    },
    async forgetOwner(ownerId) {
      if (ownerId === activeOwnerId) {
        generation += 1;
        stopRetryTimer();
        stopOfflineWait();
        backoffIndex = 0;
        metaById.clear();
        publish({ pending: 0, syncing: false, lastError: null, recentConflict: null, items: [] });
      }
      await storage.clearMutationsByOwner(ownerId).catch(() => undefined);
    },
    state: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      disposed = true;
      generation += 1;
      stopAuth();
      stopConnectivity();
      stopRetryTimer();
      stopOfflineWait();
      metaById.clear();
    },
  };
}
