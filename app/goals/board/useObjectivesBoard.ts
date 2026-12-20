"use client";

// Objectives board data layer: loading, grouping and every write, in one hook.
// The screen stays presentational. Rewards are never computed here: after a
// completion the server is asked again through refreshStats.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import { fetchCachedJSON, invalidateClientKeys } from "@/lib/client-data-cache";
import { runOptimisticMutation } from "@/lib/client-optimistic-queue";
import {
  addDays,
  buildBoard,
  clampMinutes,
  DEFAULT_QUEST_MINUTES,
  isFinishedQuest,
  msUntilNextDay,
  normaliseGoal,
  normaliseList,
  normaliseQuest,
  normaliseWeekly,
  PLANNER_MESSAGE,
  plannedNote,
  todayIn,
} from "./model";
import type {
  BoardGoal,
  BoardQuest,
  BulkRequest,
  BulkResponse,
  GoalDraft,
  GoalStatus,
  ObjectivesBoard,
  QuestDraft,
  WeeklyQuest,
  WriteResult,
} from "./types";

const QUESTS_KEY = "/api/quests?all=true";
const BULK_CHUNK = 1000;
const REST_DAY_LOOKAHEAD = 7;

const REST_DAY_MESSAGE = "That day is a rest day. Pick another date.";
const OFFLINE_MESSAGE = "You look offline. Check your connection and try again.";
const NOT_SIGNED_IN = "Sign in to make changes.";
const GENERIC_MESSAGE = "Something went wrong. Try again.";
const CHANGED_MESSAGE = "This quest changed somewhere else. Try again.";
// The codes that mean the plan owns the item. Other PLANNER_* codes are version or protocol conflicts.
const PLAN_OWNED_CODES = new Set(["PLANNER_REVIEW_REQUIRED", "PLANNER_V2_REVIEW_REQUIRED", "PLANNER_APPLY_REQUIRED"]);

// ── Errors ─────────────────────────────────────────────────────────────────

class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly serverMessage: string,
  ) {
    super(serverMessage || code || `HTTP ${status}`);
  }
}

const BARE_CODE = /^[A-Z][A-Z0-9_]+$/;

/** Friendly text for a failed write. */
function describeFailure(err: unknown): string {
  if (err instanceof ApiFailure) {
    if (PLAN_OWNED_CODES.has(err.code)) return PLANNER_MESSAGE;
    if (err.code.startsWith("PLANNER_")) return CHANGED_MESSAGE;
    if (err.code === "REST_DAY_ALLOCATION_PROHIBITED") return REST_DAY_MESSAGE;
    if (err.status === 401) return "Your session ended. Sign in again.";
    if (err.serverMessage && !BARE_CODE.test(err.serverMessage)) return err.serverMessage;
    if (err.code === "Invalid data") return "Some details are not valid. Check them and try again.";
    if (err.status < 500 && err.code && !BARE_CODE.test(err.code)) return err.code;
    return GENERIC_MESSAGE;
  }
  if ((typeof navigator !== "undefined" && navigator.onLine === false) || err instanceof TypeError) {
    return OFFLINE_MESSAGE;
  }
  return GENERIC_MESSAGE;
}

async function send(path: string, method: string, body?: unknown): Promise<unknown> {
  const res = await apiFetch(path, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const row = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
    throw new ApiFailure(
      res.status,
      typeof row.error === "string" ? row.error : "",
      typeof row.message === "string" ? row.message : "",
    );
  }
  return data;
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

function isRest(err: unknown): boolean {
  return err instanceof ApiFailure && err.code === "REST_DAY_ALLOCATION_PROHIBITED";
}

function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const emptyBulk = (): BulkResponse => ({ goals: 0, quests: 0, skipped: { goalIds: [], questIds: [] } });

const moveRequests = (questIds: readonly number[], goalId: number | null): BulkRequest[] =>
  chunk(questIds, BULK_CHUNK).map((ids): BulkRequest => ({ action: "move", questIds: ids, goalId }));

/** The cached list when the optimistic queue has one, else what the board holds. */
const cachedQuests = (current: BoardQuest[] | undefined, fallback: BoardQuest[] | null): BoardQuest[] =>
  Array.isArray(current) ? current : (fallback ?? []);

function parseBulk(data: unknown): BulkResponse {
  const row = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  const skipped = typeof row.skipped === "object" && row.skipped !== null ? (row.skipped as Record<string, unknown>) : {};
  const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === "number") : []);
  return {
    goals: typeof row.goals === "number" ? row.goals : 0,
    quests: typeof row.quests === "number" ? row.quests : 0,
    skipped: { goalIds: ids(skipped.goalIds), questIds: ids(skipped.questIds) },
  };
}

// ── State ──────────────────────────────────────────────────────────────────

interface Data {
  userId: number | null;
  goals: BoardGoal[] | null;
  quests: BoardQuest[] | null;
  weekly: WeeklyQuest | null;
  failed: boolean;
  stale: boolean;
}
const EMPTY: Data = { userId: null, goals: null, quests: null, weekly: null, failed: false, stale: false };
const NO_IDS: ReadonlySet<number> = new Set<number>();

const serverToday = () => "";

/** Refetches replace server rows but keep optimistic ones that are still being created. */
function mergeQuests(prev: BoardQuest[] | null, raw: unknown): BoardQuest[] {
  return [...normaliseList(raw, normaliseQuest), ...(prev ?? []).filter((q) => q.id < 0)];
}

function upsert<T extends { id: number }>(list: readonly T[], items: readonly T[]): T[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<number>();
  const next = list.map((row) => {
    const replacement = byId.get(row.id);
    if (replacement) seen.add(row.id);
    return replacement ?? row;
  });
  return [...next, ...items.filter((i) => !seen.has(i.id))];
}

/** Quick add: the quest lands on the first free day from today, reported as `scheduledFor`. */
export interface QuickAddBoard extends ObjectivesBoard {
  quickAddQuest: (title: string, goalId: number | null) => Promise<WriteResult<{ scheduledFor: string }>>;
}

export function useObjectivesBoard(): QuickAddBoard {
  const { user, refreshStats } = useAuth();
  const userId = user?.id ?? null;
  const timezone = user?.timezone;

  // A string snapshot keeps its identity while the date is unchanged, so only a new day re-renders.
  const subscribeToday = useCallback(
    (onChange: () => void) => {
      let timer = 0;
      const arm = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          onChange();
          arm();
        }, msUntilNextDay(timezone) + 50);
      };
      // Timers stall while a tab sleeps, so coming back to it rechecks and re-arms.
      const recheck = () => {
        if (document.visibilityState === "hidden") return;
        onChange();
        arm();
      };
      arm();
      document.addEventListener("visibilitychange", recheck);
      window.addEventListener("focus", recheck);
      return () => {
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", recheck);
        window.removeEventListener("focus", recheck);
      };
    },
    [timezone],
  );
  const today = useSyncExternalStore(subscribeToday, () => todayIn(timezone || "UTC"), serverToday);

  const [data, setData] = useState<Data>(EMPTY);
  const [busy, setBusy] = useState<ReadonlySet<number>>(NO_IDS);

  // Handlers read the latest values here instead of closing over render state, so concurrent writes see each other.
  const dataRef = useRef<Data>(EMPTY);
  const userIdRef = useRef<number | null>(userId);
  const mountedRef = useRef(false);
  const todayRef = useRef(today);
  const refreshStatsRef = useRef(refreshStats);
  const busyRef = useRef<Set<number>>(new Set());
  const goalBusyRef = useRef<Set<number>>(new Set());
  const pendingWrites = useRef(0);
  const loadSeq = useRef(0);
  const tempId = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    userIdRef.current = userId;
    todayRef.current = today;
    refreshStatsRef.current = refreshStats;
  }, [userId, today, refreshStats]);

  const commit = useCallback((uid: number, update: (d: Data) => Data) => {
    if (!mountedRef.current || userIdRef.current !== uid) return;
    const base = dataRef.current.userId === uid ? dataRef.current : { ...EMPTY, userId: uid };
    dataRef.current = update(base);
    setData(dataRef.current);
  }, []);

  const markBusy = useCallback((ids: readonly number[], on: boolean) => {
    for (const id of ids) {
      if (on) busyRef.current.add(id);
      else busyRef.current.delete(id);
    }
    if (mountedRef.current) setBusy(new Set(busyRef.current));
  }, []);

  // ── Loading ──────────────────────────────────────────────────────────────

  const load = useCallback(
    async (uid: number, forceFresh: boolean) => {
      const seq = ++loadSeq.current;
      const goalsUpdate = (raw: unknown) => {
        if (seq === loadSeq.current && Array.isArray(raw)) commit(uid, (d) => ({ ...d, goals: normaliseList(raw, normaliseGoal), failed: false }));
      };
      const questsUpdate = (raw: unknown) => {
        if (seq === loadSeq.current && Array.isArray(raw)) commit(uid, (d) => ({ ...d, quests: mergeQuests(d.quests, raw), failed: false }));
      };
      const weeklyUpdate = (raw: unknown) => commit(uid, (d) => ({ ...d, weekly: normaliseWeekly(raw) }));
      let results: unknown[];
      try {
        results = await Promise.all([
          fetchCachedJSON<unknown>("/api/goals", {}, { ttlMs: 15_000, staleMs: 120_000, forceFresh, onUpdate: goalsUpdate }),
          fetchCachedJSON<unknown>(QUESTS_KEY, {}, { ttlMs: 15_000, staleMs: 120_000, forceFresh, onUpdate: questsUpdate }),
          fetchCachedJSON<unknown>("/api/quests/weekly", {}, { ttlMs: 30_000, staleMs: 300_000, forceFresh, onUpdate: weeklyUpdate }),
        ]);
      } catch {
        results = [null, null, null];
      }
      if (seq !== loadSeq.current) return;
      const [goalsRaw, questsRaw, weeklyRaw] = results;
      const goalsOk = Array.isArray(goalsRaw);
      const questsOk = Array.isArray(questsRaw);
      commit(uid, (d) => {
        const goals = goalsOk ? normaliseList(goalsRaw, normaliseGoal) : d.goals;
        const quests = questsOk ? mergeQuests(d.quests, questsRaw) : d.quests;
        return {
          ...d,
          goals,
          quests,
          weekly: weeklyRaw === null || weeklyRaw === undefined ? d.weekly : normaliseWeekly(weeklyRaw),
          // Goals and quests are both required: without either there is nothing honest to show.
          failed: goals === null || quests === null,
          stale: !(goalsOk && questsOk),
        };
      });
    },
    [commit],
  );

  useEffect(() => {
    if (userId === null) return;
    void load(userId, false);
  }, [userId, load]);

  const refresh = useCallback(() => {
    const uid = userIdRef.current;
    if (uid === null) return;
    commit(uid, (d) => (d.failed ? { ...d, failed: false } : d));
    void load(uid, true);
  }, [commit, load]);

  // ── Write plumbing ───────────────────────────────────────────────────────

  /** A read already in flight predates this write, so its answer is dropped; settle reads again. */
  const begin = useCallback(() => {
    loadSeq.current += 1;
    pendingWrites.current += 1;
  }, []);

  /** Clears stale cache keys; the last write to finish pulls fresh data once. */
  const settle = useCallback(
    (uid: number) => {
      invalidateClientKeys([
        "/api/goals",
        "/api/quests",
        QUESTS_KEY,
        "/api/dashboard/bootstrap",
        `dashboard_bootstrap:${uid}`,
      ]);
      pendingWrites.current = Math.max(0, pendingWrites.current - 1);
      if (pendingWrites.current === 0) void load(uid, true);
    },
    [load],
  );

  const patchQuest = useCallback(
    (uid: number, id: number, fields: Partial<BoardQuest>) =>
      commit(uid, (d) => ({ ...d, quests: (d.quests ?? []).map((q) => (q.id === id ? { ...q, ...fields } : q)) })),
    [commit],
  );

  const patchGoal = useCallback(
    (uid: number, id: number, fields: Partial<BoardGoal>) =>
      commit(uid, (d) => ({ ...d, goals: (d.goals ?? []).map((g) => (g.id === id ? { ...g, ...fields } : g)) })),
    [commit],
  );

  // ── Quest writes ─────────────────────────────────────────────────────────

  const writeQuest = useCallback(
    async (draft: QuestDraft, post: () => Promise<unknown>): Promise<WriteResult<{ scheduledFor: string }>> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const title = draft.title.trim();
      if (!title) return fail("Give the quest a title.");
      const minutes = clampMinutes(draft.minutes);
      const id = -(tempId.current += 1);
      const optimistic: BoardQuest = {
        id,
        goalId: draft.goalId,
        title,
        description: draft.description.trim() || null,
        status: "PENDING",
        difficulty: draft.difficulty,
        requiredMinutes: minutes,
        elapsedSeconds: 0,
        scheduledFor: draft.scheduledFor || todayRef.current,
        xpReward: 0,
        sylphReward: 0,
        createdAt: new Date().toISOString(),
        completedAt: null,
        subject: null,
        isPlanned: false,
      };
      begin();
      markBusy([id], true);
      commit(uid, (d) => ({ ...d, quests: [...(d.quests ?? []), optimistic] }));
      const outcome = await runOptimisticMutation<BoardQuest[], unknown>({
        kind: "create_quest",
        ownerId: uid,
        cacheKey: QUESTS_KEY,
        patch: (current) => [...cachedQuests(current, dataRef.current.quests), optimistic],
        execute: post,
      });
      markBusy([id], false);
      if (!outcome.ok) {
        commit(uid, (d) => ({ ...d, quests: (d.quests ?? []).filter((q) => q.id !== id) }));
        settle(uid);
        return fail(describeFailure(outcome.error));
      }
      const created = normaliseQuest(outcome.result);
      commit(uid, (d) => ({
        ...d,
        quests: (d.quests ?? []).flatMap((q) => (q.id !== id ? [q] : created ? [created] : [])),
      }));
      settle(uid);
      return { ok: true, value: { scheduledFor: created?.scheduledFor ?? optimistic.scheduledFor } };
    },
    [begin, commit, markBusy, settle],
  );

  const createQuest = useCallback(
    async (draft: QuestDraft): Promise<WriteResult> => {
      const result = await writeQuest(draft, () => postQuest(draft));
      return result.ok ? { ok: true, value: undefined } : result;
    },
    [writeQuest],
  );

  /** Shows the quest on today at once; the server's answer moves it when today is a rest day. */
  const quickAddQuest = useCallback(
    (title: string, goalId: number | null) => {
      const draft = quickDraft(title, goalId, todayRef.current);
      return writeQuest(draft, () => postQuestNearDate(draft));
    },
    [writeQuest],
  );

  const updateQuest = useCallback(
    async (id: number, change: Partial<QuestDraft>): Promise<WriteResult> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const original = (dataRef.current.quests ?? []).find((q) => q.id === id);
      if (!original) return fail("That quest is no longer here.");
      if (original.isPlanned) return fail(PLANNER_MESSAGE);
      if (busyRef.current.has(id)) return fail("Still saving this quest. One moment.");

      const fields: Partial<BoardQuest> = {};
      const body: Record<string, unknown> = {};
      if (change.title !== undefined) {
        const title = change.title.trim();
        if (!title) return fail("Give the quest a title.");
        fields.title = title;
        body.title = title;
      }
      if (change.description !== undefined) {
        fields.description = change.description.trim() || null;
        body.description = fields.description;
      }
      if (change.minutes !== undefined) {
        fields.requiredMinutes = clampMinutes(change.minutes);
        body.requiredMinutes = fields.requiredMinutes;
      }
      if (change.difficulty !== undefined) {
        fields.difficulty = change.difficulty;
        body.difficulty = change.difficulty;
      }
      if (change.scheduledFor) {
        fields.scheduledFor = change.scheduledFor;
        body.scheduledFor = change.scheduledFor;
      }
      if (change.goalId !== undefined) {
        fields.goalId = change.goalId;
        body.goalId = change.goalId;
      }
      // The form sends every field. An unchanged date must not be re-checked against rest days.
      if (body.scheduledFor === original.scheduledFor) delete body.scheduledFor;
      if (body.goalId === original.goalId) delete body.goalId;
      if (body.requiredMinutes === original.requiredMinutes) delete body.requiredMinutes;
      if (body.difficulty === original.difficulty) delete body.difficulty;
      if (Object.keys(body).length === 0) return { ok: true, value: undefined };

      begin();
      markBusy([id], true);
      patchQuest(uid, id, fields);
      const outcome = await runOptimisticMutation<BoardQuest[], unknown>({
        kind: "update_quest",
        ownerId: uid,
        cacheKey: QUESTS_KEY,
        patch: (current) => cachedQuests(current, dataRef.current.quests).map((q) => (q.id === id ? { ...q, ...fields } : q)),
        execute: () => send(`/api/quests/${id}`, "PATCH", body),
      });
      markBusy([id], false);
      if (!outcome.ok) {
        // Put back only the fields this write changed, on this row.
        const restore: Record<string, unknown> = {};
        for (const key of Object.keys(fields) as (keyof BoardQuest)[]) restore[key] = original[key];
        patchQuest(uid, id, restore as Partial<BoardQuest>);
        settle(uid);
        return fail(describeFailure(outcome.error));
      }
      settle(uid);
      return { ok: true, value: undefined };
    },
    [begin, markBusy, patchQuest, settle],
  );

  const completeQuest = useCallback(
    async (id: number): Promise<WriteResult> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const original = (dataRef.current.quests ?? []).find((q) => q.id === id);
      if (!original) return fail("That quest is no longer here.");
      if (busyRef.current.has(id)) return fail("Still saving this quest. One moment.");
      if (isFinishedQuest(original)) return { ok: true, value: undefined };

      // Quests with planned minutes finish through the execution protocol. Older plan links have none,
      // and the API refuses the protocol fields for them.
      const body = original.plannedMinutes != null
        ? { status: "COMPLETED", executionProtocol: 2, expectedExecutionVersion: original.executionVersion ?? 0 }
        : { status: "COMPLETED" };

      begin();
      markBusy([id], true);
      patchQuest(uid, id, { status: "COMPLETED" });
      const outcome = await runOptimisticMutation<BoardQuest[], unknown>({
        kind: "complete_quest",
        ownerId: uid,
        cacheKey: QUESTS_KEY,
        patch: (current) => cachedQuests(current, dataRef.current.quests).map((q) => (q.id === id ? { ...q, status: "COMPLETED" } : q)),
        execute: () => send(`/api/quests/${id}`, "PATCH", body),
      });
      markBusy([id], false);
      if (!outcome.ok) {
        patchQuest(uid, id, { status: original.status });
        settle(uid);
        return fail(describeFailure(outcome.error));
      }

      void refreshStatsRef.current?.();
      const result = outcome.result;
      const quest = typeof result === "object" && result !== null ? (result as Record<string, unknown>).quest : null;
      const status = typeof quest === "object" && quest !== null ? (quest as Record<string, unknown>).status : null;
      if (status === "FAILED") {
        const penalty = (result as Record<string, unknown>).penalty;
        const hp =
          typeof penalty === "object" && penalty !== null && typeof (penalty as Record<string, unknown>).hpLost === "number"
            ? (penalty as { hpLost: number }).hpLost
            : 0;
        patchQuest(uid, id, { status: "FAILED" });
        settle(uid);
        return fail(
          hp > 0
            ? `This quest had already run out of time, so it was marked failed. You lost ${hp} HP.`
            : "This quest had already run out of time, so it was marked failed.",
        );
      }
      settle(uid);
      return { ok: true, value: undefined };
    },
    [begin, markBusy, patchQuest, settle],
  );

  // ── Bulk writes ──────────────────────────────────────────────────────────

  const bulk = useCallback(async (requests: BulkRequest[]): Promise<{ total: BulkResponse; error: unknown; failedAt: number }> => {
    const total = emptyBulk();
    for (let i = 0; i < requests.length; i += 1) {
      try {
        const res = parseBulk(await send("/api/objectives/bulk", "POST", requests[i]));
        total.goals += res.goals;
        total.quests += res.quests;
        total.skipped.goalIds.push(...res.skipped.goalIds);
        total.skipped.questIds.push(...res.skipped.questIds);
      } catch (error) {
        return { total, error, failedAt: i };
      }
    }
    return { total, error: null, failedAt: -1 };
  }, []);

  const moveQuests = useCallback(
    async (ids: number[], goalId: number | null): Promise<WriteResult<BulkResponse>> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const unique = [...new Set(ids)].filter((id) => id > 0);
      if (unique.length === 0) return { ok: true, value: emptyBulk() };

      const rows = (dataRef.current.quests ?? []).filter((q) => unique.includes(q.id));
      const originals = new Map(rows.map((q) => [q.id, q.goalId]));
      const movable = rows.filter((q) => !q.isPlanned).map((q) => q.id);
      const restoreGoal = (questIds: readonly number[]) =>
        commit(uid, (d) => ({
          ...d,
          quests: (d.quests ?? []).map((q) =>
            questIds.includes(q.id) && originals.has(q.id) ? { ...q, goalId: originals.get(q.id) ?? null } : q,
          ),
        }));

      begin();
      markBusy(unique, true);
      commit(uid, (d) => ({
        ...d,
        quests: (d.quests ?? []).map((q) => (movable.includes(q.id) ? { ...q, goalId } : q)),
      }));
      const { total, error, failedAt } = await bulk(moveRequests(unique, goalId));
      markBusy(unique, false);
      if (error) {
        restoreGoal(chunk(unique, BULK_CHUNK).slice(failedAt).flat());
        settle(uid);
        return fail(describeFailure(error));
      }
      restoreGoal(total.skipped.questIds);
      settle(uid);
      return { ok: true, value: total };
    },
    [begin, bulk, commit, markBusy, settle],
  );

  const remove = useCallback(
    async (
      target: { goalIds: number[]; questIds: number[] },
      goalQuests: "delete" | "keep",
    ): Promise<WriteResult<BulkResponse>> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const goalIds = [...new Set(target.goalIds)].filter((id) => id > 0);
      const questIds = [...new Set(target.questIds)].filter((id) => id > 0);
      if (goalIds.length === 0 && questIds.length === 0) return { ok: true, value: emptyBulk() };

      const goalSet = new Set(goalIds);
      const questSet = new Set(questIds);
      const allGoals = dataRef.current.goals ?? [];
      const allQuests = dataRef.current.quests ?? [];
      const goalOriginals = allGoals.filter((g) => goalSet.has(g.id));
      const questOriginals = allQuests.filter((q) => questSet.has(q.id) || (q.goalId !== null && goalSet.has(q.goalId)));
      const touched = questOriginals.map((q) => q.id);

      const restore = (restoreGoalIds: ReadonlySet<number>, restoreQuestIds: ReadonlySet<number>) => {
        const goals = goalOriginals.filter((g) => restoreGoalIds.has(g.id));
        const quests = questOriginals.filter(
          (q) => restoreQuestIds.has(q.id) || (q.goalId !== null && restoreGoalIds.has(q.goalId)),
        );
        commit(uid, (d) => ({
          ...d,
          goals: upsert(d.goals ?? [], goals),
          quests: upsert(d.quests ?? [], quests),
        }));
      };

      begin();
      markBusy(touched, true);
      commit(uid, (d) => ({
        ...d,
        goals: (d.goals ?? []).filter((g) => !goalSet.has(g.id)),
        quests: (d.quests ?? []).flatMap((q) => {
          if (questSet.has(q.id)) return [];
          if (q.goalId !== null && goalSet.has(q.goalId)) return goalQuests === "delete" ? [] : [{ ...q, goalId: null }];
          return [q];
        }),
      }));

      const goalChunks = chunk(goalIds, BULK_CHUNK);
      const questChunks = chunk(questIds, BULK_CHUNK);
      const requests: BulkRequest[] = [];
      for (let i = 0; i < Math.max(goalChunks.length, questChunks.length); i += 1) {
        requests.push({ action: "delete", goalIds: goalChunks[i] ?? [], questIds: questChunks[i] ?? [], goalQuests });
      }
      const { total, error } = await bulk(requests);
      markBusy(touched, false);
      if (error) {
        restore(goalSet, questSet);
        settle(uid);
        return fail(describeFailure(error));
      }
      restore(new Set(total.skipped.goalIds), new Set(total.skipped.questIds));
      settle(uid);
      return { ok: true, value: total };
    },
    [begin, bulk, commit, markBusy, settle],
  );

  // ── Goal writes ──────────────────────────────────────────────────────────

  const createGoal = useCallback(
    async (
      draft: GoalDraft,
      extras?: { questTitles?: string[]; adoptQuestIds?: number[] },
    ): Promise<WriteResult<{ goalId: number; warning?: string }>> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const title = draft.title.trim();
      if (!title) return fail("Give the goal a title.");

      begin();
      let goal: BoardGoal | null;
      try {
        goal = normaliseGoal(
          await send("/api/goals", "POST", {
            title,
            description: draft.description.trim() || undefined,
            targetDate: draft.targetDate || undefined,
            effortLevel: draft.effortLevel,
            color: draft.color,
          }),
        );
      } catch (error) {
        settle(uid);
        return fail(describeFailure(error));
      }
      if (!goal) {
        settle(uid);
        return fail(GENERIC_MESSAGE);
      }
      const created = goal;
      commit(uid, (d) => ({ ...d, goals: upsert(d.goals ?? [], [created]) }));

      const problems: string[] = [];
      const titles = (extras?.questTitles ?? []).map((t) => t.trim()).filter(Boolean);
      let added = 0;
      let firstError = "";
      // Once a free day is found the next quests start there instead of probing the rest days again.
      let from = todayRef.current;
      for (const questTitle of titles) {
        try {
          const quest = normaliseQuest(await postQuestNearDate(quickDraft(questTitle, created.id, from)));
          added += 1;
          if (!quest) continue;
          from = quest.scheduledFor || from;
          commit(uid, (d) => ({ ...d, quests: upsert(d.quests ?? [], [quest]) }));
        } catch (error) {
          firstError ||= describeFailure(error);
        }
      }
      if (added < titles.length) {
        problems.push(`${titles.length - added} of ${titles.length} first quests could not be added. ${firstError}`.trim());
      }

      const adopt = [...new Set(extras?.adoptQuestIds ?? [])].filter((id) => id > 0);
      if (adopt.length > 0) {
        const { total, error } = await bulk(moveRequests(adopt, created.id));
        if (error) problems.push(`Existing quests could not be moved in. ${describeFailure(error)}`);
        else if (total.skipped.questIds.length > 0) {
          problems.push(plannedNote(total.skipped.questIds.length, "stayed"));
        }
      }

      settle(uid);
      return { ok: true, value: { goalId: created.id, ...(problems.length > 0 ? { warning: problems.join(" ") } : {}) } };
    },
    [begin, bulk, commit, settle],
  );

  const updateGoal = useCallback(
    async (id: number, change: Partial<GoalDraft> & { status?: GoalStatus }): Promise<WriteResult> => {
      const uid = userIdRef.current;
      if (uid === null) return fail(NOT_SIGNED_IN);
      const original = (dataRef.current.goals ?? []).find((g) => g.id === id);
      if (!original) return fail("That goal is no longer here.");
      if (goalBusyRef.current.has(id)) return fail("Still saving this goal. One moment.");

      const fields: Partial<BoardGoal> = {};
      const body: Record<string, unknown> = {};
      if (change.title !== undefined) {
        const title = change.title.trim();
        if (!title) return fail("Give the goal a title.");
        fields.title = title;
        body.title = title;
      }
      if (change.description !== undefined) {
        fields.description = change.description.trim() || null;
        body.description = change.description.trim();
      }
      if (change.targetDate !== undefined) {
        fields.targetDate = change.targetDate || null;
        body.targetDate = change.targetDate || null;
      }
      if (change.effortLevel !== undefined) {
        fields.effortLevel = change.effortLevel;
        body.effortLevel = change.effortLevel;
      }
      if (change.color !== undefined) {
        fields.color = change.color;
        body.color = change.color;
      }
      if (change.status !== undefined) {
        fields.status = change.status;
        body.status = change.status;
      }
      if (Object.keys(body).length === 0) return { ok: true, value: undefined };

      begin();
      goalBusyRef.current.add(id);
      patchGoal(uid, id, fields);
      try {
        await send(`/api/goals/${id}`, "PATCH", body);
      } catch (error) {
        const restore: Record<string, unknown> = {};
        for (const key of Object.keys(fields) as (keyof BoardGoal)[]) restore[key] = original[key];
        patchGoal(uid, id, restore as Partial<BoardGoal>);
        goalBusyRef.current.delete(id);
        settle(uid);
        return fail(describeFailure(error));
      }
      goalBusyRef.current.delete(id);
      settle(uid);
      return { ok: true, value: undefined };
    },
    [begin, patchGoal, settle],
  );

  // ── Result ───────────────────────────────────────────────────────────────

  const view = data.userId === userId ? data : EMPTY;
  const board = useMemo(
    () => buildBoard(view.goals ?? [], view.quests ?? [], view.weekly, today),
    [view.goals, view.quests, view.weekly, today],
  );
  const status: ObjectivesBoard["status"] = view.failed ? "error" : view.goals && view.quests ? "ready" : "loading";

  return {
    ...board,
    status,
    stale: view.stale,
    today,
    busyQuestIds: busy,
    refresh,
    createGoal,
    updateGoal,
    createQuest,
    updateQuest,
    completeQuest,
    quickAddQuest,
    moveQuests,
    remove,
  };
}

const quickDraft = (title: string, goalId: number | null, scheduledFor: string): QuestDraft => ({
  title,
  description: "",
  goalId,
  minutes: DEFAULT_QUEST_MINUTES,
  difficulty: "NORMAL",
  scheduledFor,
});

const postQuest = (draft: QuestDraft) =>
  send("/api/quests", "POST", {
    title: draft.title.trim(),
    description: draft.description.trim() || undefined,
    targetMinutes: clampMinutes(draft.minutes),
    difficulty: draft.difficulty,
    scheduledFor: draft.scheduledFor || undefined,
    goalId: draft.goalId ?? undefined,
  });

/**
 * Posts the quest on its date, or the first following day that is not a rest day (quick add and a goal's first quests).
 * A quest the student dated themselves never goes through here.
 */
async function postQuestNearDate(draft: QuestDraft): Promise<unknown> {
  for (let offset = 0; offset <= REST_DAY_LOOKAHEAD; offset += 1) {
    try {
      return await postQuest({ ...draft, scheduledFor: draft.scheduledFor && addDays(draft.scheduledFor, offset) });
    } catch (error) {
      if (!isRest(error) || !draft.scheduledFor) throw error;
    }
  }
  throw new ApiFailure(400, "NO_FREE_DAY", "No free study day in the next week.");
}
