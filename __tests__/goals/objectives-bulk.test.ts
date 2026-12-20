import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "../../lib/prisma";
import * as auth from "../../lib/auth";
import { POST } from "../../app/api/objectives/bulk/route";

vi.mock("../../lib/auth", () => ({
  verifyToken: vi.fn(),
  getSession: vi.fn(),
}));

type Where = Record<string, unknown>;
interface QuestRow { id: number; userId: number; goalId: number | null; linked?: boolean; plannedMinutes?: number | null }
interface GoalRow { id: number; userId: number; hasPlan?: boolean }

let goals: GoalRow[] = [];
let quests: QuestRow[] = [];

const inList = (value: number | null, filter: unknown): boolean => {
  if (filter === null) return value === null;
  if (typeof filter === "number") return value === filter;
  const f = filter as { in?: number[]; notIn?: number[] };
  if (f.in) return value !== null && f.in.includes(value);
  if (f.notIn) return value === null || !f.notIn.includes(value);
  return true;
};

function matchQuest(row: QuestRow, where: Where): boolean {
  return Object.entries(where).every(([key, filter]) => {
    if (key === "userId") return row.userId === filter;
    if (key === "id") return inList(row.id, filter);
    if (key === "goalId") return inList(row.goalId, filter);
    if (key === "OR") return (filter as Where[]).some(clause => matchQuest(row, clause));
    if (key === "plannerLink") return Boolean(row.linked);
    if (key === "plannedMinutes") return row.plannedMinutes != null;
    throw new Error(`unsupported quest filter ${key}`);
  });
}
function matchGoal(row: GoalRow, where: Where): boolean {
  return Object.entries(where).every(([key, filter]) => {
    if (key === "userId") return row.userId === filter;
    if (key === "id") return inList(row.id, filter);
    if (key === "NOT") return !matchGoal(row, filter as Where);
    if (key === "OR") return (filter as Where[]).some(clause => matchGoal(row, clause));
    if (key === "plannerPlans") return Boolean(row.hasPlan);
    if (key === "quests") return quests.some(q => q.goalId === row.id && matchQuest(q, (filter as { some: Where }).some));
    throw new Error(`unsupported goal filter ${key}`);
  });
}

function installFakeDatabase() {
  vi.spyOn(prisma.goal, "findMany").mockImplementation((async (args: { where: Where }) => goals.filter(g => matchGoal(g, args.where)).map(g => ({ id: g.id }))) as never);
  vi.spyOn(prisma.goal, "findFirst").mockImplementation((async (args: { where: Where }) => goals.find(g => matchGoal(g, args.where)) ?? null) as never);
  vi.spyOn(prisma.goal, "deleteMany").mockImplementation((async (args: { where: Where }) => {
    const hit = goals.filter(g => matchGoal(g, args.where));
    goals = goals.filter(g => !hit.includes(g));
    for (const q of quests) if (hit.some(g => g.id === q.goalId)) q.goalId = null;
    return { count: hit.length };
  }) as never);
  vi.spyOn(prisma.quest, "findMany").mockImplementation((async (args: { where: Where }) => quests.filter(q => matchQuest(q, args.where)).map(q => ({ id: q.id, goalId: q.goalId }))) as never);
  vi.spyOn(prisma.quest, "updateMany").mockImplementation((async (args: { where: Where; data: { goalId: number | null } }) => {
    const hit = quests.filter(q => matchQuest(q, args.where));
    for (const q of hit) q.goalId = args.data.goalId;
    return { count: hit.length };
  }) as never);
  vi.spyOn(prisma.quest, "deleteMany").mockImplementation((async (args: { where: Where }) => {
    const hit = quests.filter(q => matchQuest(q, args.where));
    quests = quests.filter(q => !hit.includes(q));
    return { count: hit.length };
  }) as never);
}

const call = (body: unknown, authed = true) => {
  vi.mocked(auth.verifyToken).mockResolvedValue((authed ? { userId: 1 } : null) as never);
  return POST(new NextRequest("http://localhost/api/objectives/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(authed ? { Authorization: "Bearer test-token" } : {}) },
    body: JSON.stringify(body),
  }));
};
const remaining = () => ({ goals: goals.map(g => g.id).sort(), quests: quests.map(q => [q.id, q.goalId] as const).sort((a, b) => a[0] - b[0]) });

describe("POST /api/objectives/bulk", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(prisma, "$queryRaw").mockResolvedValue([] as never);
    vi.spyOn(prisma, "$transaction").mockImplementation((async (run: (tx: typeof prisma) => unknown) => run(prisma)) as never);
    goals = [{ id: 1, userId: 1 }, { id: 2, userId: 1 }, { id: 3, userId: 1, hasPlan: true }, { id: 4, userId: 2 }];
    quests = [
      { id: 10, userId: 1, goalId: 1 }, { id: 11, userId: 1, goalId: 1 }, { id: 12, userId: 1, goalId: 2 },
      { id: 13, userId: 1, goalId: null }, { id: 14, userId: 1, goalId: 3 }, { id: 15, userId: 1, goalId: null, linked: true },
      { id: 16, userId: 1, goalId: null, plannedMinutes: 30 }, { id: 20, userId: 2, goalId: 4 }, { id: 21, userId: 2, goalId: null },
    ];
    installFakeDatabase();
  });

  it("rejects unauthenticated requests", async () => {
    const res = await call({ action: "delete", goalIds: [1], questIds: [], goalQuests: "delete" }, false);
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it.each([
    ["no ids", { action: "delete", goalIds: [], questIds: [], goalQuests: "delete" }],
    ["unknown key", { action: "delete", goalIds: [1], questIds: [], goalQuests: "delete", extra: 1 }],
    ["bad id", { action: "delete", goalIds: [0], questIds: [], goalQuests: "delete" }],
    ["too many ids", { action: "delete", goalIds: [], questIds: Array.from({ length: 1001 }, (_, i) => i + 1), goalQuests: "delete" }],
    ["missing goalQuests", { action: "delete", goalIds: [1], questIds: [] }],
    ["unknown action", { action: "archive", questIds: [1] }],
    ["move without quests", { action: "move", questIds: [], goalId: 1 }],
    ["move without goalId", { action: "move", questIds: [1] }],
  ])("rejects invalid bodies: %s", async (_name, body) => {
    const res = await call(body);
    expect(res.status).toBe(400);
    expect((await res.json()).message).toEqual(expect.any(String));
  });

  it("rejects malformed JSON", async () => {
    vi.mocked(auth.verifyToken).mockResolvedValue({ userId: 1 } as never);
    const res = await POST(new NextRequest("http://localhost/api/objectives/bulk", { method: "POST", headers: { Authorization: "Bearer t" }, body: "{nope" }));
    expect(res.status).toBe(400);
  });

  it("deletes goals together with their quests", async () => {
    const res = await call({ action: "delete", goalIds: [1, 1], questIds: [13], goalQuests: "delete" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ goals: 1, quests: 3, skipped: { goalIds: [], questIds: [] } });
    expect(remaining().goals).toEqual([2, 3, 4]);
    expect(remaining().quests.map(([id]) => id)).toEqual([12, 14, 15, 16, 20, 21]);
  });

  it("keeps quests of deleted goals as standalone", async () => {
    const res = await call({ action: "delete", goalIds: [1], questIds: [], goalQuests: "keep" });
    expect(await res.json()).toEqual({ goals: 1, quests: 0, skipped: { goalIds: [], questIds: [] } });
    expect(remaining().quests.filter(([id]) => id === 10 || id === 11)).toEqual([[10, null], [11, null]]);
  });

  it("still deletes separately selected quests when keeping the rest", async () => {
    const res = await call({ action: "delete", goalIds: [1], questIds: [10], goalQuests: "keep" });
    expect(await res.json()).toMatchObject({ goals: 1, quests: 1 });
    expect(remaining().quests.map(([id]) => id)).not.toContain(10);
    expect(remaining().quests).toContainEqual([11, null]);
  });

  it("skips Planner-owned goals and quests and applies the rest", async () => {
    const res = await call({ action: "delete", goalIds: [2, 3], questIds: [15, 16, 13], goalQuests: "delete" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ goals: 1, quests: 2, skipped: { goalIds: [3], questIds: [15, 16] } });
    expect(remaining().goals).toEqual([1, 3, 4]);
    expect(remaining().quests.map(([id]) => id)).toEqual(expect.arrayContaining([14, 15, 16]));
  });

  it("treats a goal holding a linked quest as Planner-owned", async () => {
    quests.find(q => q.id === 11)!.linked = true;
    const res = await call({ action: "delete", goalIds: [1], questIds: [10], goalQuests: "delete" });
    expect(await res.json()).toEqual({ goals: 0, quests: 1, skipped: { goalIds: [1], questIds: [] } });
    expect(remaining().goals).toContain(1);
  });

  it("ignores ids owned by other users or already gone", async () => {
    const res = await call({ action: "delete", goalIds: [4, 999], questIds: [20, 21, 888], goalQuests: "delete" });
    expect(await res.json()).toEqual({ goals: 0, quests: 0, skipped: { goalIds: [], questIds: [] } });
    expect(remaining().goals).toContain(4);
    expect(remaining().quests.map(([id]) => id)).toEqual(expect.arrayContaining([20, 21]));
  });

  it("moves quests to a goal and counts only real changes", async () => {
    const res = await call({ action: "move", questIds: [10, 12, 13], goalId: 1 });
    expect(await res.json()).toEqual({ goals: 0, quests: 2, skipped: { goalIds: [], questIds: [] } });
    expect(remaining().quests.filter(([id]) => [10, 12, 13].includes(id))).toEqual([[10, 1], [12, 1], [13, 1]]);
  });

  it("unlinks quests with a null goal", async () => {
    const res = await call({ action: "move", questIds: [10, 11], goalId: null });
    expect(await res.json()).toMatchObject({ quests: 2 });
    expect(remaining().quests.slice(0, 2)).toEqual([[10, null], [11, null]]);
  });

  it("skips Planner-owned quests when moving", async () => {
    const res = await call({ action: "move", questIds: [15, 16, 13], goalId: 1 });
    expect(await res.json()).toEqual({ goals: 0, quests: 1, skipped: { goalIds: [], questIds: [15, 16] } });
  });

  it("returns 404 for a goal the user does not own", async () => {
    const res = await call({ action: "move", questIds: [10], goalId: 4 });
    expect(res.status).toBe(404);
    expect(remaining().quests[0]).toEqual([10, 1]);
  });

  it("returns 409 for a Planner-owned target goal", async () => {
    const res = await call({ action: "move", questIds: [10], goalId: 3 });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe("PLANNER_REVIEW_REQUIRED");
    expect(body.message).toEqual(expect.any(String));
  });

  it("maps a database planner guard to 409 with a message", async () => {
    vi.spyOn(prisma.quest, "deleteMany").mockRejectedValue(new Error("PLANNER_REVIEW_REQUIRED"));
    const res = await call({ action: "delete", goalIds: [], questIds: [13], goalQuests: "delete" });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "PLANNER_REVIEW_REQUIRED", message: expect.any(String) });
  });
});
