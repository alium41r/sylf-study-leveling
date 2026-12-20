import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { clearClientCache } from "@/lib/client-data-cache";
import { useObjectivesBoard } from "@/app/goals/board/useObjectivesBoard";

const auth = vi.hoisted(() => ({ user: { id: 1, timezone: "UTC" }, refreshStats: vi.fn(async () => {}) }));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => auth }));

type Handler = (url: string, init: RequestInit) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>;
let handler: Handler;
let calls: { url: string; method: string; body: unknown }[];

const goalRow = (id: number, over: Record<string, unknown> = {}) => ({ id, title: `Goal ${id}`, status: "ACTIVE", color: "EMERALD", createdAt: "2026-01-01T00:00:00Z", quests: [], ...over });
const questRow = (id: number, over: Record<string, unknown> = {}) => ({ id, title: `Quest ${id}`, status: "PENDING", goalId: null, scheduledFor: "2026-12-20", requiredMinutes: 45, ...over });

let serverGoals: unknown[];
let serverQuests: unknown[];

function standardHandler(extra?: Handler): Handler {
  return async (url, init) => {
    if (extra) {
      const out = await extra(url, init);
      if (out.status !== -1) return out;
    }
    if (url.includes("/api/goals") && (init.method ?? "GET") === "GET") return { body: serverGoals };
    if (url.includes("/api/quests/weekly")) return { body: { error: "x" } };
    if (url.includes("/api/quests?all=true")) return { body: serverQuests };
    return { status: 404, body: { error: "nope" } };
  };
}
const PASS = { status: -1, body: null };

beforeEach(() => {
  clearClientCache();
  vi.clearAllMocks();
  calls = [];
  serverGoals = [goalRow(1)];
  serverQuests = [questRow(10, { goalId: 1 })];
  handler = standardHandler();
  global.fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined });
    const out = await handler(url, init);
    const status = out.status ?? 200;
    return { ok: status < 400, status, json: async () => out.body } as Response;
  }) as unknown as typeof fetch;
});

async function ready() {
  const hook = renderHook(() => useObjectivesBoard());
  await waitFor(() => expect(hook.result.current.status).toBe("ready"));
  return hook;
}
const draft = (title: string, goalId: number | null) => ({ title, description: "", minutes: 45, difficulty: "NORMAL" as const, scheduledFor: "2026-12-20", goalId });
const posts = (path: string) => calls.filter((c) => c.method !== "GET" && c.url.includes(path));

describe("today", () => {
  afterEach(() => { vi.useRealTimers(); });
  it("moves to the next local day at midnight and keeps its identity while unchanged", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-20T23:59:30Z"));
    const { result } = renderHook(() => useObjectivesBoard());
    expect(result.current.today).toBe("2026-12-20");
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(result.current.today).toBe("2026-12-20");
    await act(async () => { await vi.advanceTimersByTimeAsync(11_000); });
    expect(result.current.today).toBe("2026-12-21");
  });
  it("rechecks when the tab becomes visible again", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-20T10:00:00Z"));
    const { result, unmount } = renderHook(() => useObjectivesBoard());
    expect(result.current.today).toBe("2026-12-20");
    vi.setSystemTime(new Date("2026-12-22T09:00:00Z"));
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(result.current.today).toBe("2026-12-22");
    unmount();
  });
});

describe("loading", () => {
  it("loads goals, quests and tolerates weekly failing", async () => {
    const { result } = await ready();
    expect(result.current.goals[0]).toMatchObject({ id: 1, total: 1, open: 1 });
    expect(result.current.weekly).toBeNull();
    expect(result.current.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("reports an error when quests cannot load and nothing is cached", async () => {
    handler = standardHandler(async (url) => (url.includes("all=true") ? { status: 500, body: {} } : PASS));
    const { result } = renderHook(() => useObjectivesBoard());
    await waitFor(() => expect(result.current.status).toBe("error"));
    handler = standardHandler();
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });
});

describe("quick create", () => {
  it("adds optimistically, then settles", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) =>
      init.method === "POST" && url.includes("/api/quests") ? { status: 201, body: questRow(11, { goalId: 1, title: "New" }) } : PASS,
    );
    let promise!: Promise<unknown>;
    act(() => { promise = result.current.createQuest(draft("New", 1)); });
    expect(result.current.goals[0].quests.some((q) => q.id < 0 && q.title === "New")).toBe(true);
    await act(async () => { await promise; });
    await waitFor(() => expect(result.current.goals[0].quests.every((q) => q.id > 0)).toBe(true));
    expect(posts("/api/quests")[0].body).toMatchObject({ title: "New", goalId: 1, scheduledFor: "2026-12-20", targetMinutes: 45 });
  });
  it("rolls back and explains a rest day", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) =>
      init.method === "POST" ? { status: 400, body: { error: "REST_DAY_ALLOCATION_PROHIBITED", message: "Quests cannot be scheduled on designated rest days." } } : PASS,
    );
    let res: Awaited<ReturnType<typeof result.current.createQuest>> | undefined;
    await act(async () => { res = await result.current.createQuest(draft("New", 1)); });
    expect(res).toEqual({ ok: false, message: "That day is a rest day. Pick another date." });
    expect(result.current.goals[0].total).toBe(1);
  });
  it("quick add walks past a rest day and reports the day it landed on", async () => {
    const { result } = await ready();
    const dates: string[] = [];
    handler = standardHandler(async (url, init) => {
      if (init.method !== "POST" || !url.endsWith("/api/quests")) return PASS;
      dates.push((JSON.parse(String(init.body)) as { scheduledFor: string }).scheduledFor);
      return dates.length === 1 ? { status: 400, body: { error: "REST_DAY_ALLOCATION_PROHIBITED" } } : { status: 201, body: questRow(40, { goalId: 1, title: "Fast", scheduledFor: dates.at(-1) }) };
    });
    let res: Awaited<ReturnType<typeof result.current.quickAddQuest>> | undefined;
    let pending: ReturnType<typeof result.current.quickAddQuest> | undefined;
    act(() => { pending = result.current.quickAddQuest("Fast", 1); });
    expect(result.current.goals.find((g) => g.id === 1)?.quests.some((q) => q.title === "Fast")).toBe(true);
    await act(async () => { res = await pending; });
    expect(dates).toEqual([result.current.today, expect.any(String)]);
    expect(res).toEqual({ ok: true, value: { scheduledFor: dates[1] } });
    expect(dates[1] > dates[0]).toBe(true);
  });
  it("an explicit date on a rest day still fails with the rest day message", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) => (init.method === "POST" ? { status: 400, body: { error: "REST_DAY_ALLOCATION_PROHIBITED" } } : PASS));
    let res: { ok: boolean; message?: string } | undefined;
    await act(async () => { res = await result.current.createQuest(draft("Dated", null)); });
    expect(res).toEqual({ ok: false, message: "That day is a rest day. Pick another date." });
    expect(posts("/api/quests")).toHaveLength(1);
  });
  it("maps version and protocol planner codes to a retry message", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) => (init.method === "POST" ? { status: 409, body: { error: "PLANNER_EXECUTION_PROTECTED" } } : PASS));
    let res: { ok: boolean; message?: string } | undefined;
    await act(async () => { res = await result.current.createQuest(draft("X", null)); });
    expect(res).toEqual({ ok: false, message: "This quest changed somewhere else. Try again." });
  });
  it("maps planner codes", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) => (init.method === "POST" ? { status: 409, body: { error: "PLANNER_REVIEW_REQUIRED", message: "Review plan changes in Planner." } } : PASS));
    let res: { ok: boolean; message?: string } | undefined;
    await act(async () => { res = await result.current.createQuest(draft("X", null)); });
    expect(res).toEqual({ ok: false, message: "This belongs to a study plan. Change it in the Planner." });
  });
});

describe("complete", () => {
  it("completes, refreshes stats and uses the execution protocol for planned quests", async () => {
    serverQuests = [questRow(10, { goalId: 1 }), questRow(12, { goalId: 1, plannedMinutes: 30, executionVersion: 4 })];
    const { result } = await ready();
    handler = standardHandler(async (url, init) => (init.method === "PATCH" ? { body: { quest: { status: "COMPLETED" } } } : PASS));
    await act(async () => { await result.current.completeQuest(10); });
    await act(async () => { await result.current.completeQuest(12); });
    expect(auth.refreshStats).toHaveBeenCalledTimes(2);
    expect(posts("/api/quests/10")[0].body).toEqual({ status: "COMPLETED" });
    expect(posts("/api/quests/12")[0].body).toEqual({ status: "COMPLETED", executionProtocol: 2, expectedExecutionVersion: 4 });
  });
  it("rolls the row back on failure", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) => (init.method === "PATCH" ? { status: 500, body: { error: "Internal server error" } } : PASS));
    let res: { ok: boolean } | undefined;
    await act(async () => { res = await result.current.completeQuest(10); });
    expect(res?.ok).toBe(false);
    expect(result.current.goals[0].completed).toBe(0);
  });
  it("says so when the server marks the quest failed", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url, init) => (init.method === "PATCH" ? { body: { quest: { status: "FAILED" }, penalty: { hpLost: 5, currentHp: 90 } } } : PASS));
    serverQuests = [questRow(10, { goalId: 1, status: "FAILED" })];
    let res: { ok: boolean; message?: string } | undefined;
    await act(async () => { res = await result.current.completeQuest(10); });
    expect(res).toMatchObject({ ok: false });
    expect(res?.message).toMatch(/failed/);
    expect(res?.message).toMatch(/5 HP/);
  });
  it("ignores a double submit while busy", async () => {
    const { result } = await ready();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    handler = standardHandler(async (url, init) => { if (init.method === "PATCH") { await gate; return { body: { quest: { status: "COMPLETED" } } }; } return PASS; });
    let first!: Promise<unknown>;
    let second: { ok: boolean } | undefined;
    act(() => { first = result.current.completeQuest(10); });
    await act(async () => { second = await result.current.completeQuest(10); });
    expect(second?.ok).toBe(false);
    expect(result.current.busyQuestIds.has(10)).toBe(true);
    await act(async () => { release(); await first; });
    expect(posts("/api/quests/10")).toHaveLength(1);
    expect(result.current.busyQuestIds.has(10)).toBe(false);
  });
});

describe("bulk", () => {
  it("moves quests and restores skipped ones", async () => {
    serverGoals = [goalRow(1), goalRow(2)];
    serverQuests = [questRow(10, { goalId: 1 }), questRow(11, { goalId: 1 })];
    const { result } = await ready();
    handler = standardHandler(async (url) => (url.includes("/objectives/bulk") ? { body: { goals: 0, quests: 1, skipped: { goalIds: [], questIds: [11] } } } : PASS));
    let res: { ok: boolean; value?: { skipped: { questIds: number[] } } } | undefined;
    await act(async () => { res = await result.current.moveQuests([10, 11], 2); });
    expect(res).toMatchObject({ ok: true, value: { quests: 1, skipped: { questIds: [11] } } });
    expect(posts("/objectives/bulk")[0].body).toEqual({ action: "move", questIds: [10, 11], goalId: 2 });
  });
  it("chunks ids by 1000", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url) => (url.includes("/objectives/bulk") ? { body: { goals: 0, quests: 0, skipped: { goalIds: [], questIds: [] } } } : PASS));
    const ids = Array.from({ length: 2100 }, (_, i) => i + 100);
    await act(async () => { await result.current.moveQuests(ids, null); });
    expect(posts("/objectives/bulk").map((c) => (c.body as { questIds: number[] }).questIds.length)).toEqual([1000, 1000, 100]);
  });
  it("removes goals keeping quests, and restores everything when the call fails", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url) => (url.includes("/objectives/bulk") ? { status: 500, body: { error: "Internal server error" } } : PASS));
    let res: { ok: boolean } | undefined;
    await act(async () => { res = await result.current.remove({ goalIds: [1], questIds: [] }, "keep"); });
    expect(res?.ok).toBe(false);
    expect(result.current.goals.map((g) => g.id)).toEqual([1]);
    expect(result.current.goals[0].total).toBe(1);
  });
  it("removes optimistically on success", async () => {
    const { result } = await ready();
    handler = standardHandler(async (url) => (url.includes("/objectives/bulk") ? { body: { goals: 1, quests: 1, skipped: { goalIds: [], questIds: [] } } } : PASS));
    serverGoals = [];
    serverQuests = [];
    await act(async () => { await result.current.remove({ goalIds: [1], questIds: [] }, "delete"); });
    await waitFor(() => expect(result.current.goals).toHaveLength(0));
    expect(posts("/objectives/bulk")[0].body).toEqual({ action: "delete", goalIds: [1], questIds: [], goalQuests: "delete" });
  });
});

describe("createGoal", () => {
  const draft = { title: "Learn", description: "", targetDate: null, effortLevel: "NORMAL" as const, color: "EMERALD" as const };
  it("creates the goal, then quests, then adopts, reporting partial failure", async () => {
    let questPosts = 0;
    handler = standardHandler(async (url, init) => {
      if (init.method === "POST" && url.endsWith("/api/goals")) return { status: 201, body: goalRow(7, { title: "Learn" }) };
      if (init.method === "POST" && url.endsWith("/api/quests")) {
        questPosts += 1;
        return questPosts === 2 ? { status: 500, body: { error: "Internal server error" } } : { status: 201, body: questRow(20 + questPosts, { goalId: 7 }) };
      }
      if (url.includes("/objectives/bulk")) return { body: { goals: 0, quests: 1, skipped: { goalIds: [], questIds: [] } } };
      return PASS;
    });
    const { result } = await ready();
    let res: { ok: boolean; value?: { goalId: number; warning?: string } } | undefined;
    await act(async () => { res = await result.current.createGoal(draft, { questTitles: ["One", "Two"], adoptQuestIds: [10] }); });
    expect(res).toMatchObject({ ok: true, value: { goalId: 7 } });
    expect(res?.value?.warning).toMatch(/1 of 2/);
    expect(posts("/api/quests")[0].body).toMatchObject({ goalId: 7, targetMinutes: 45, difficulty: "NORMAL" });
    expect(posts("/objectives/bulk")[0].body).toEqual({ action: "move", questIds: [10], goalId: 7 });
  });
  it("walks past a rest day for first quests", async () => {
    const dates: string[] = [];
    handler = standardHandler(async (url, init) => {
      if (init.method === "POST" && url.endsWith("/api/goals")) return { status: 201, body: goalRow(7) };
      if (init.method === "POST" && url.endsWith("/api/quests")) {
        const body = JSON.parse(String(init.body)) as { scheduledFor: string };
        dates.push(body.scheduledFor);
        return dates.length === 1 ? { status: 400, body: { error: "REST_DAY_ALLOCATION_PROHIBITED" } } : { status: 201, body: questRow(30, { goalId: 7 }) };
      }
      return PASS;
    });
    const { result } = await ready();
    let res: { ok: boolean; value?: { warning?: string } } | undefined;
    await act(async () => { res = await result.current.createGoal(draft, { questTitles: ["One"] }); });
    expect(res?.value?.warning).toBeUndefined();
    expect(dates).toHaveLength(2);
    expect(dates[1] > dates[0]).toBe(true);
  });
  it("fails cleanly when the goal itself fails", async () => {
    handler = standardHandler(async (url, init) => (init.method === "POST" ? { status: 400, body: { error: "Invalid data" } } : PASS));
    const { result } = await ready();
    let res: { ok: boolean } | undefined;
    await act(async () => { res = await result.current.createGoal(draft); });
    expect(res?.ok).toBe(false);
  });
});
