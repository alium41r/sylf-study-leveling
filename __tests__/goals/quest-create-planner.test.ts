import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "../../lib/prisma";
import * as auth from "../../lib/auth";
import { PlannerError } from "../../lib/planner/errors";
import { POST } from "../../app/api/quests/route";

vi.mock("../../lib/auth", () => ({ verifyToken: vi.fn(), getSession: vi.fn() }));
vi.mock("../../lib/timezone-server", () => ({ getUserTimezone: vi.fn().mockResolvedValue("UTC") }));
vi.mock("../../lib/study-schedule-service", () => ({ StudyScheduleService: { isUserRestDay: vi.fn().mockResolvedValue(false) } }));
vi.mock("../../lib/planner/server/mutation-guards", async importOriginal => ({
  ...(await importOriginal<typeof import("../../lib/planner/server/mutation-guards")>()),
  assertNoPlannerGoals: vi.fn().mockRejectedValue(new PlannerError(409, "PLANNER_REVIEW_REQUIRED")),
}));

describe("POST /api/quests into a Planner-owned goal", () => {
  beforeEach(() => {
    vi.spyOn(prisma, "$queryRaw").mockResolvedValue([] as never);
    vi.spyOn(prisma, "$transaction").mockImplementation((async (run: (tx: typeof prisma) => unknown) => run(prisma)) as never);
    vi.spyOn(prisma.goal, "findFirst").mockResolvedValue({ id: 3 } as never);
    vi.mocked(auth.verifyToken).mockResolvedValue({ userId: 1 } as never);
  });

  it("answers 409 with a friendly message instead of a bare 500", async () => {
    const res = await POST(new NextRequest("http://localhost/api/quests", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer t" },
      body: JSON.stringify({ title: "Read chapter 2", goalId: 3, targetMinutes: 30, scheduledFor: "2026-12-21" }),
    }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "PLANNER_REVIEW_REQUIRED", message: expect.any(String) });
  });
});
