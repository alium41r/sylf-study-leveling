// ============================================================================
// Optimistic mutation wrapper & durable IDB retry queue for user-owned edits.
// ============================================================================
// Safety invariant: ONLY explicit user-owned mutations in
// `USER_OWNED_OPTIMISTIC_KINDS` may execute optimistically or enter the queue.
// Server-authoritative actions (reward/XP claims, session settlement, shop
// purchases, skill unlocks, focus party, AI generation) are strictly rejected.
// ============================================================================

import { resolveApiUrl } from "./api-transport";
import {
  getClientCacheOwner,
  getClientSessionEpoch,
  invalidateClientKeys,
  onClientCacheClear,
  patchClientCache,
} from "./client-data-cache";
import {
  clearAllIdbMutations,
  enqueueIdbMutation,
  listIdbMutationsForOwner,
  removeIdbMutation,
  updateIdbMutation,
  type IdbQueuedMutation,
} from "./client-idb-cache";

export const USER_OWNED_OPTIMISTIC_KINDS = [
  "complete_quest",
  "create_quest",
  "update_quest",
  "create_calendar_event",
  "update_calendar_event",
  "save_schedule",
  "update_preferences",
  "save_note_meta",
] as const;

export type UserOwnedOptimisticKind =
  (typeof USER_OWNED_OPTIMISTIC_KINDS)[number];

const ALLOWED_OPTIMISTIC_KINDS = new Set<string>(USER_OWNED_OPTIMISTIC_KINDS);

export function isUserOwnedOptimisticKind(
  kind: string
): kind is UserOwnedOptimisticKind {
  return ALLOWED_OPTIMISTIC_KINDS.has(kind);
}

export interface IdempotentRetrySpec {
  idempotencyKey: string;
  url: string;
  method: string;
  body: unknown;
}

export interface RunOptimisticMutationOptions<TData, TResult> {
  kind: UserOwnedOptimisticKind;
  ownerId: number | null;
  cacheKey: string;
  patch: (current: TData | undefined) => TData;
  execute: () => Promise<TResult>;
  onError?: (err: unknown) => void;
  idempotentRetry?: IdempotentRetrySpec;
}

export interface RunOptimisticMutationResult<TResult> {
  ok: boolean;
  result?: TResult;
  rolledBack?: boolean;
  error?: unknown;
}

const inflightFlushes = new Map<number, Promise<void>>();
let idCounter = 0;

function nextMutationId(): string {
  idCounter += 1;
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return `mut_${globalThis.crypto.randomUUID()}`;
    }
  } catch {
    // ignore
  }
  return `mut_${Date.now()}_${idCounter}`;
}

function isOfflineOrNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  return err instanceof TypeError;
}

function assertAllowedKind(kind: string): void {
  if (!ALLOWED_OPTIMISTIC_KINDS.has(kind)) {
    throw new Error("SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN");
  }
}

onClientCacheClear(() => {
  inflightFlushes.clear();
});

export async function runOptimisticMutation<TData, TResult>(
  opts: RunOptimisticMutationOptions<TData, TResult>
): Promise<RunOptimisticMutationResult<TResult>> {
  assertAllowedKind(opts.kind);

  const epoch = getClientSessionEpoch();
  const { rollback } = patchClientCache<TData>(opts.cacheKey, opts.patch);

  try {
    const result = await opts.execute();
    return { ok: true, result };
  } catch (err) {
    if (
      opts.idempotentRetry &&
      opts.ownerId !== null &&
      getClientSessionEpoch() === epoch &&
      isOfflineOrNetworkFailure(err)
    ) {
      const record: IdbQueuedMutation = {
        id: nextMutationId(),
        ownerId: opts.ownerId,
        idempotencyKey: opts.idempotentRetry.idempotencyKey,
        kind: opts.kind,
        url: opts.idempotentRetry.url,
        method: opts.idempotentRetry.method,
        body: opts.idempotentRetry.body,
        createdAt: Date.now(),
        attempts: 1,
        lastError: err instanceof Error ? err.message : "Network error",
        status: "pending",
      };
      await enqueueIdbMutation(record);
      return { ok: false, rolledBack: false, error: err };
    }

    rollback();
    try {
      opts.onError?.(err);
    } catch {
      // Never let error callback hide the structured return.
    }
    return { ok: false, rolledBack: true, error: err };
  }
}

export async function flushOptimisticQueue(ownerId: number): Promise<void> {
  const activeOwner = getClientCacheOwner();
  if (activeOwner !== null && activeOwner !== ownerId) return;

  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  const existing = inflightFlushes.get(ownerId);
  if (existing) return existing;

  const run = (async () => {
    const epoch = getClientSessionEpoch();
    const items = await listIdbMutationsForOwner(ownerId);
    for (const item of items) {
      if (getClientSessionEpoch() !== epoch) break;
      const currentOwner = getClientCacheOwner();
      if (currentOwner !== null && currentOwner !== ownerId) break;
      if (typeof navigator !== "undefined" && navigator.onLine === false) break;

      if (!ALLOWED_OPTIMISTIC_KINDS.has(item.kind)) {
        await removeIdbMutation(ownerId, item.id);
        continue;
      }

      const inFlightRecord: IdbQueuedMutation = {
        ...item,
        status: "in_flight",
        attempts: item.attempts + 1,
        lastError: null,
      };
      await updateIdbMutation(inFlightRecord);

      try {
        const res = await fetch(resolveApiUrl(item.url), {
          method: item.method,
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": item.idempotencyKey,
          },
          body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
        });

        if (res.ok) {
          await removeIdbMutation(ownerId, item.id);
          invalidateClientKeys([item.url]);
          continue;
        }

        if (res.status === 401) {
          await updateIdbMutation({ ...inFlightRecord, status: "pending" });
          break;
        }

        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          // Permanent client refusal (400/403/404/409/422): drop queued op and invalidate.
          await removeIdbMutation(ownerId, item.id);
          invalidateClientKeys([item.url]);
          continue;
        }

        // Transient 429 / 5xx: keep pending for next flush.
        await updateIdbMutation({
          ...inFlightRecord,
          status: "pending",
          lastError: `HTTP ${res.status}`,
        });
        break;
      } catch (err) {
        await updateIdbMutation({
          ...inFlightRecord,
          status: "pending",
          lastError: err instanceof Error ? err.message : "Network error",
        });
        break;
      }
    }
  })().finally(() => {
    if (inflightFlushes.get(ownerId) === run) {
      inflightFlushes.delete(ownerId);
    }
  });

  inflightFlushes.set(ownerId, run);
  return run;
}

export async function clearOptimisticQueue(): Promise<void> {
  inflightFlushes.clear();
  await clearAllIdbMutations();
}
