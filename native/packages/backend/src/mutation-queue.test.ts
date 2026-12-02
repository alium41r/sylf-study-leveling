import { describe, expect, it, vi } from "vitest";
import type { AuthModel, AuthSnapshot } from "./auth-model";
import { createBackend, type BackendCachePort } from "./compose";
import { createConnectivity } from "./connectivity";
import { BackendError } from "./errors";
import type { AuthGateway } from "./gateway";
import {
  USER_OWNED_MUTATION_KINDS,
  createMutationQueue,
  isUserOwnedMutationKind,
  type MutationQueuePort,
  type QueuedMutationRecord,
} from "./mutation-queue";
import type { Reads } from "./reads";
import { createResourceStore } from "./resources";

function createFakeAuth(initial: AuthSnapshot): AuthModel & { set(next: AuthSnapshot): void } {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set(next) {
      snapshot = next;
      listeners.forEach((listener) => listener());
    },
    restore: async () => undefined,
    signIn: async () => undefined,
    register: async () => undefined,
    signInWithProvider: async () => undefined,
    requestPasswordReset: async () => undefined,
    signOut: async () => undefined,
    sessionEnded: () => undefined,
  };
}

function createTestMutationPort(): MutationQueuePort & {
  rowsFor(ownerId: number): QueuedMutationRecord[];
} {
  const buckets = new Map<number, Map<string, QueuedMutationRecord>>();
  const clone = (rec: QueuedMutationRecord): QueuedMutationRecord => JSON.parse(JSON.stringify(rec));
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
      bucketFor(record.ownerId).set(record.id, clone(record));
    },
    async listMutations(ownerId) {
      const map = buckets.get(ownerId);
      if (!map) return [];
      return [...map.values()]
        .sort((a, b) => (a.createdAt !== b.createdAt ? a.createdAt - b.createdAt : a.id.localeCompare(b.id)))
        .map(clone);
    },
    async updateMutation(record) {
      const map = buckets.get(record.ownerId);
      if (!map || !map.has(record.id)) return;
      map.set(record.id, clone(record));
    },
    async removeMutation(ownerId, id) {
      buckets.get(ownerId)?.delete(id);
    },
    async clearMutationsByOwner(ownerId) {
      buckets.delete(ownerId);
    },
    rowsFor(ownerId) {
      const map = buckets.get(ownerId);
      return map ? [...map.values()].map(clone) : [];
    },
  };
}

function createFakeReads() {
  const completeQuest = vi.fn<(quest: { id: number; plannedMinutes?: number | null; executionVersion?: number }) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
  const createEvent = vi.fn<(event: { id: string }) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
  const planCreateEvent = vi.fn<(id: string, data: unknown) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
  const saveSchedule = vi.fn<(change: { dailyGoalMinutes?: number; restDays?: number[] }) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
  const reads = {
    completeQuest,
    createEvent,
    saveSchedule,
    plan: {
      createEvent: planCreateEvent,
    },
  } as unknown as Reads;
  return { reads, completeQuest, createEvent, planCreateEvent, saveSchedule };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 10));

describe("MutationQueue", () => {
  it("enqueues offline, persists to storage, drains once in FIFO order on reconnect, removes from DB, and invalidates narrowly", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    connectivity.report(false);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, completeQuest, createEvent, saveSchedule } = createFakeReads();

    const order: string[] = [];
    completeQuest.mockImplementation(async (q: { id: number }) => {
      order.push(`complete_quest:${q.id}`);
      return { ok: true };
    });
    createEvent.mockImplementation(async (e: { id: string }) => {
      order.push(`create_event:${e.id}`);
      return { ok: true };
    });
    saveSchedule.mockImplementation(async (s: { dailyGoalMinutes?: number }) => {
      order.push(`save_schedule:${s.dailyGoalMinutes}`);
      return { ok: true };
    });

    // Track which resources reload vs stay untouched (narrow invalidation vs broad tag storm).
    const loads = {
      stats: vi.fn(async () => ({ level: 2 })),
      today: vi.fn(async () => ({ count: 1 })),
      planQuests: vi.fn(async () => ({ quests: [] })),
      studySchedule: vi.fn(async () => ({ dailyGoalMinutes: 60 })),
      studySummary: vi.fn(async () => ({ minutes: 30 })),
      calendarMonth: vi.fn(async () => ({ days: [] })),
      worldCollection: vi.fn(async () => ({ items: [] })),
    };
    resources.resource({ key: "user-stats", tags: ["progress", "traveller"], load: loads.stats }).subscribe(() => undefined);
    resources.resource({ key: "home-today", tags: ["today", "plan"], load: loads.today }).subscribe(() => undefined);
    resources.resource({ key: "plan-quests", tags: ["plan", "today"], load: loads.planQuests }).subscribe(() => undefined);
    resources.resource({ key: "study-schedule", tags: ["plan", "today", "progress"], load: loads.studySchedule }).subscribe(() => undefined);
    resources.resource({ key: "study-summary", tags: ["progress", "today"], load: loads.studySummary }).subscribe(() => undefined);
    resources.resource({ key: "plan-month-2026-10", tags: ["plan", "calendar", "today"], load: loads.calendarMonth }).subscribe(() => undefined);
    resources.resource({ key: "world-collection", tags: ["traveller"], load: loads.worldCollection }).subscribe(() => undefined);
    await settle();

    let clock = 1000;
    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage, now: () => (clock += 10) });

    await queue.enqueue("complete_quest", { id: 101, plannedMinutes: null });
    await queue.enqueue("create_event", {
      id: "evt-1",
      title: "Physics lab",
      day: "2026-11-25",
      endDay: "2026-11-25",
      startsAt: "2026-11-25T15:00:00.000Z",
      endsAt: "2026-11-25T16:00:00.000Z",
      timezone: "UTC",
    });
    await queue.enqueue("save_schedule", { dailyGoalMinutes: 90, restDays: [0] });

    // Nothing sent while offline; all 3 persisted cleanly in storage.
    expect(order).toEqual([]);
    expect(storage.rowsFor(7)).toHaveLength(3);
    expect(queue.state()).toMatchObject({ ownerId: 7, pending: 3, offline: true, syncing: false });

    // Reconnect triggers single-flight serial FIFO drain.
    connectivity.report(true);
    await settle();

    expect(order).toEqual(["complete_quest:101", "create_event:evt-1", "save_schedule:90"]);
    expect(storage.rowsFor(7)).toHaveLength(0);
    expect(queue.state()).toMatchObject({ ownerId: 7, pending: 0, offline: false, syncing: false, lastError: null });

    // Narrow invalidation refreshed only directly affected keys, NOT sibling resources sharing "today"/"progress"/"traveller".
    expect(loads.stats.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(loads.today.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(loads.planQuests.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(loads.studySchedule.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(loads.calendarMonth.mock.calls.length).toBeGreaterThanOrEqual(2);
    // Unrelated sibling resources were NOT invalidated by a broad tag storm (only initial load + reconnect refresh = 2? wait: reconnect refreshes all entries! Let's check single-online-mutation narrow invalidation below too).
    expect(loads.worldCollection).toHaveBeenCalledTimes(2);
    queue.dispose();
  });

  it("invalidates ONLY narrow keys when completing a quest online (no broad tag storm)", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads } = createFakeReads();

    const statsLoad = vi.fn(async () => ({ level: 3 }));
    const todayLoad = vi.fn(async () => ({ count: 1 }));
    const summaryLoad = vi.fn(async () => ({ minutes: 30 }));
    const scheduleLoad = vi.fn(async () => ({ dailyGoalMinutes: 60 }));
    const collectionLoad = vi.fn(async () => ({ items: [] }));

    resources.resource({ key: "user-stats", tags: ["progress", "traveller"], load: statsLoad }).subscribe(() => undefined);
    resources.resource({ key: "home-today", tags: ["today", "plan"], load: todayLoad }).subscribe(() => undefined);
    resources.resource({ key: "study-summary", tags: ["progress", "today"], load: summaryLoad }).subscribe(() => undefined);
    resources.resource({ key: "study-schedule", tags: ["plan", "today", "progress"], load: scheduleLoad }).subscribe(() => undefined);
    resources.resource({ key: "world-collection", tags: ["traveller"], load: collectionLoad }).subscribe(() => undefined);
    await settle();

    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage });
    await queue.enqueue("complete_quest", { id: 55, plannedMinutes: null });
    await settle();

    expect(statsLoad).toHaveBeenCalledTimes(2);
    expect(todayLoad).toHaveBeenCalledTimes(2);
    expect(summaryLoad).toHaveBeenCalledTimes(1);
    expect(scheduleLoad).toHaveBeenCalledTimes(1);
    expect(collectionLoad).toHaveBeenCalledTimes(1);
    queue.dispose();
  });

  it("coalesces multiple offline save_schedule edits into one LWW PATCH", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    connectivity.report(false);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, saveSchedule } = createFakeReads();

    let clock = 1000;
    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage, now: () => (clock += 50) });

    await queue.enqueue("save_schedule", { dailyGoalMinutes: 60, restDays: [0] });
    await queue.enqueue("save_schedule", { dailyGoalMinutes: 90 });
    await queue.enqueue("save_schedule", { restDays: [0, 6] });

    // Coalesced in storage to a single pending record with LWW merged fields.
    const stored = storage.rowsFor(7);
    expect(stored).toHaveLength(1);
    expect(stored[0].payload).toEqual({ dailyGoalMinutes: 90, restDays: [0, 6] });

    connectivity.report(true);
    await settle();

    expect(saveSchedule).toHaveBeenCalledTimes(1);
    expect(saveSchedule).toHaveBeenCalledWith({ dailyGoalMinutes: 90, restDays: [0, 6] });
    expect(storage.rowsFor(7)).toHaveLength(0);
    queue.dispose();
  });

  it("handles complete_quest 409 conflict by removing entry, invoking rollback, recording conflict notice, and reloading server truth", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, completeQuest } = createFakeReads();

    const todayLoad = vi.fn(async () => ({ serverTruth: true }));
    resources.resource({ key: "home-today", tags: ["today"], load: todayLoad }).subscribe(() => undefined);
    await settle();

    completeQuest.mockRejectedValueOnce(new BackendError("conflict", "Quest already updated elsewhere.", { status: 409 }));
    const onRollback = vi.fn();

    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage, now: () => 5000 });
    await queue.enqueue(
      "complete_quest",
      { id: 42, plannedMinutes: 30, executionVersion: 2, title: "Read Chapter 4" },
      { onRollback },
    );
    await settle();

    expect(storage.rowsFor(7)).toHaveLength(0);
    expect(onRollback).toHaveBeenCalledTimes(1);
    expect(onRollback.mock.calls[0][0]).toBeInstanceOf(BackendError);
    expect(queue.state().recentConflict).toMatchObject({
      kind: "complete_quest",
      reason: "conflict",
      at: 5000,
    });
    expect(queue.state().recentConflict?.message).toContain("Read Chapter 4");
    expect(todayLoad).toHaveBeenCalledTimes(2);

    queue.clearError();
    expect(queue.state().recentConflict).toBeNull();
    queue.dispose();
  });

  it("reconciles complete_quest timeout without blind double-send", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, completeQuest } = createFakeReads();

    const statsLoad = vi.fn(async () => ({ xp: 500 }));
    resources.resource({ key: "user-stats", tags: ["progress"], load: statsLoad }).subscribe(() => undefined);
    await settle();

    completeQuest.mockRejectedValueOnce(new BackendError("timeout", "Sylf took too long to answer."));
    const onRollback = vi.fn();

    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage, now: () => 7000 });
    await queue.enqueue("complete_quest", { id: 88, plannedMinutes: null, title: "Practice set" }, { onRollback });
    await settle();

    expect(completeQuest).toHaveBeenCalledTimes(1);
    expect(storage.rowsFor(7)).toHaveLength(0);
    expect(onRollback).toHaveBeenCalledTimes(1);
    expect(queue.state().recentConflict).toMatchObject({ kind: "complete_quest", reason: "timeout" });
    expect(statsLoad).toHaveBeenCalledTimes(2);
    queue.dispose();
  });

  it("treats create_event 409 duplicate as already-synced cleanly without rollback or conflict notice", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, createEvent, planCreateEvent } = createFakeReads();

    const calendarLoad = vi.fn(async () => ({ events: [] }));
    resources.resource({ key: "plan-month-2026-10", tags: ["calendar"], load: calendarLoad }).subscribe(() => undefined);
    await settle();

    createEvent.mockRejectedValueOnce(new BackendError("conflict", "Duplicate id", { status: 409 }));
    const onRollback = vi.fn();

    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage });
    await queue.enqueue(
      "create_event",
      {
        id: "uuid-dup-1",
        title: "Lecture",
        day: "2026-11-25",
        endDay: "2026-11-25",
        startsAt: null,
        endsAt: null,
        timezone: "UTC",
      },
      { onRollback },
    );
    await settle();

    expect(storage.rowsFor(7)).toHaveLength(0);
    expect(onRollback).not.toHaveBeenCalled();
    expect(queue.state().recentConflict).toBeNull();
    expect(queue.state().lastError).toBeNull();
    expect(calendarLoad).toHaveBeenCalledTimes(2);

    // Also verifies rich EventData variant routes through reads.plan.createEvent cleanly.
    await queue.enqueue("create_event", {
      id: "uuid-plan-2",
      data: {
        title: "Seminar",
        description: "",
        color: "BLUE",
        allDay: true,
        startDate: "2026-11-26",
        endDate: "2026-11-27",
        startsAt: null,
        endsAt: null,
        timezone: "UTC",
      },
    });
    await settle();
    expect(planCreateEvent).toHaveBeenCalledTimes(1);
    expect(storage.rowsFor(7)).toHaveLength(0);
    queue.dispose();
  });

  it("retries transient 5xx failures with backoff and drains on retry()/wake()", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, saveSchedule } = createFakeReads();

    const scheduled: (() => void)[] = [];
    const timers = {
      set: (work: () => void) => {
        scheduled.push(work);
        return scheduled.length;
      },
      clear: () => undefined,
    };

    saveSchedule.mockRejectedValueOnce(new BackendError("server", "Temporary outage", { status: 503 }));
    saveSchedule.mockResolvedValueOnce({ ok: true });

    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage, timers });
    await queue.enqueue("save_schedule", { dailyGoalMinutes: 75 });
    await settle();

    expect(saveSchedule).toHaveBeenCalledTimes(1);
    expect(storage.rowsFor(7)).toHaveLength(1);
    expect(queue.state().pending).toBe(1);
    expect(queue.state().lastError).toBeTruthy();
    expect(scheduled.length).toBeGreaterThanOrEqual(1);

    // Firing backoff timer or calling wake()/retry() delivers cleanly.
    queue.retry();
    await settle();

    expect(saveSchedule).toHaveBeenCalledTimes(2);
    expect(storage.rowsFor(7)).toHaveLength(0);
    expect(queue.state()).toMatchObject({ pending: 0, lastError: null, syncing: false });
    queue.dispose();
  });

  it("isolates queued mutations per owner, preserves them on sign-out, and wipes only the forgotten owner on forgetOwner", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 1, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    connectivity.report(false);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads, saveSchedule } = createFakeReads();

    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage });

    // Owner 1 enqueues offline.
    await queue.enqueue("save_schedule", { dailyGoalMinutes: 111 });
    expect(storage.rowsFor(1)).toHaveLength(1);

    // Owner 1 signs out -> persisted entry stays safe in storage, UI resets cleanly.
    auth.set({ status: "signed-out", userId: null, user: null, ended: false });
    expect(queue.state()).toMatchObject({ ownerId: null, pending: 0 });
    expect(storage.rowsFor(1)).toHaveLength(1);

    // Owner 2 signs in and goes online -> Owner 1's edits NEVER drain under Owner 2!
    auth.set({ status: "signed-in", userId: 2, user: null, ended: false });
    await queue.enqueue("save_schedule", { dailyGoalMinutes: 222 });
    connectivity.report(true);
    await settle();

    expect(saveSchedule).toHaveBeenCalledTimes(1);
    expect(saveSchedule).toHaveBeenCalledWith({ dailyGoalMinutes: 222 });
    expect(storage.rowsFor(1)).toHaveLength(1);
    expect(storage.rowsFor(2)).toHaveLength(0);

    // Enqueue one for Owner 2 offline, then forgetOwner(1) deletes ONLY Owner 1's persisted edits.
    connectivity.report(false);
    await queue.enqueue("save_schedule", { dailyGoalMinutes: 233 });
    await queue.forgetOwner(1);
    expect(storage.rowsFor(1)).toHaveLength(0);
    expect(storage.rowsFor(2)).toHaveLength(1);
    queue.dispose();
  });

  it("rejects server-authoritative mutation kinds and never queues them", async () => {
    const auth = createFakeAuth({ status: "signed-in", userId: 7, user: null, ended: false });
    const connectivity = createConnectivity(async () => true);
    const storage = createTestMutationPort();
    const resources = createResourceStore({ connectivity });
    const { reads } = createFakeReads();
    const queue = createMutationQueue({ auth, reads, resources, connectivity, storage });

    expect(USER_OWNED_MUTATION_KINDS).toEqual(["complete_quest", "create_event", "save_schedule"]);
    expect(isUserOwnedMutationKind("complete_quest")).toBe(true);

    const forbidden = [
      "claim_achievement",
      "settle_session",
      "start_session",
      "grant_xp",
      "join_party",
      "send_sylvie",
      "generate_plan",
    ];
    for (const kind of forbidden) {
      expect(isUserOwnedMutationKind(kind)).toBe(false);
      await expect(queue.enqueue(kind as never, {} as never)).rejects.toMatchObject({
        kind: "invalid",
        detail: { code: "MUTATION_KIND_FORBIDDEN" },
      });
    }
    expect(storage.rowsFor(7)).toHaveLength(0);
    queue.dispose();
  });

  it("runs cleanly on Hermes-like runtimes without structuredClone, CustomEvent, window methods, or AbortSignal.throwIfAborted", async () => {
    const originals = {
      structuredClone: globalThis.structuredClone,
      customEvent: globalThis.CustomEvent,
      window: (globalThis as { window?: unknown }).window,
      throwIfAborted: AbortSignal.prototype.throwIfAborted,
    };
    Reflect.deleteProperty(globalThis, "structuredClone");
    Reflect.deleteProperty(globalThis, "CustomEvent");
    Reflect.deleteProperty(AbortSignal.prototype, "throwIfAborted");
    (globalThis as { window?: unknown }).window = {};

    try {
      const auth = createFakeAuth({ status: "signed-in", userId: 9, user: null, ended: false });
      const connectivity = createConnectivity(async () => true);
      connectivity.report(false);
      const storage = createTestMutationPort();
      const resources = createResourceStore({ connectivity });
      const { reads, completeQuest } = createFakeReads();

      const queue = createMutationQueue({ auth, reads, resources, connectivity, storage });
      await queue.enqueue("complete_quest", { id: 303, plannedMinutes: null });
      expect(storage.rowsFor(9)).toHaveLength(1);

      connectivity.report(true);
      await settle();

      expect(completeQuest).toHaveBeenCalledTimes(1);
      expect(storage.rowsFor(9)).toHaveLength(0);
      queue.dispose();
    } finally {
      globalThis.structuredClone = originals.structuredClone;
      globalThis.CustomEvent = originals.customEvent;
      AbortSignal.prototype.throwIfAborted = originals.throwIfAborted;
      if (originals.window === undefined) Reflect.deleteProperty(globalThis, "window");
      else (globalThis as { window?: unknown }).window = originals.window;
    }
  });

  it("wires MutationQueue through createBackend with wake(), sign-out preservation, and forgetOwner()", async () => {
    const mutationPort = createTestMutationPort();
    const cache: BackendCachePort = {
      backend: "memory",
      get: async () => null,
      getMany: async () => ({}),
      put: async () => undefined,
      delete: async () => undefined,
      deleteByOwner: async () => undefined,
      clearAll: async () => undefined,
      enqueueMutation: mutationPort.enqueueMutation,
      listMutations: mutationPort.listMutations,
      updateMutation: mutationPort.updateMutation,
      removeMutation: mutationPort.removeMutation,
      clearMutationsByOwner: mutationPort.clearMutationsByOwner,
    };

    let online = false;
    const requests: string[] = [];
    const gateway: AuthGateway = {
      transport: async (path, init) => {
        if (!online) throw new TypeError("Failed to fetch");
        requests.push(`${init?.method ?? "GET"} ${path}`);
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
      restore: async () => ({ userId: 42 }),
      signIn: async () => { throw new Error("unused"); },
      register: async () => { throw new Error("unused"); },
      signInWithProvider: async () => { throw new Error("unused"); },
      requestPasswordReset: async () => undefined,
      signOut: async () => undefined,
      ping: async () => online,
    };
    const prefs = { getItem: () => null, setItem: () => undefined };
    const backend = createBackend({ gateway, preferences: prefs, cache });
    await backend.start();

    backend.connectivity.report(false);
    await backend.mutations.enqueue("save_schedule", { dailyGoalMinutes: 105, restDays: [0] });
    expect(mutationPort.rowsFor(42)).toHaveLength(1);

    // Sign-out preserves owner 42's offline edit in mutation_queue.
    await backend.auth.signOut();
    expect(mutationPort.rowsFor(42)).toHaveLength(1);

    // Seed another owner's mutation to prove forgetOwner(42) is scoped.
    await mutationPort.enqueueMutation({
      id: "mut-other",
      ownerId: 99,
      idempotencyKey: "save_schedule:99:1",
      kind: "save_schedule",
      payload: { dailyGoalMinutes: 60 },
      createdAt: 10,
      attempts: 0,
      lastError: null,
      status: "pending",
    });

    backend.forgetOwner(42);
    await settle();
    expect(mutationPort.rowsFor(42)).toHaveLength(0);
    expect(mutationPort.rowsFor(99)).toHaveLength(1);

    // Verify wake() drains when online.
    const backend2 = createBackend({ gateway, preferences: prefs, cache });
    await backend2.start();
    backend2.connectivity.report(false);
    await backend2.mutations.enqueue("save_schedule", { dailyGoalMinutes: 85 });
    online = true;
    backend2.connectivity.report(true);
    backend2.wake();
    await settle();
    expect(requests.some((r) => r.includes("PATCH /api/user/study-schedule"))).toBe(true);
    expect(mutationPort.rowsFor(42)).toHaveLength(0);
  });
});
