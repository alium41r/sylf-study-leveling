/** @vitest-environment node */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  rateLimit: vi.fn(),
  areUsersBlocked: vi.fn(),
  selectedCompanionsForUsers: vi.fn(),
  getUserTimezone: vi.fn(),
  reconcileDailyHpPenalty: vi.fn(),
  getMonthCalendarData: vi.fn(),
  getCachedAcousticTracks: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    studySession: { findMany: vi.fn(), groupBy: vi.fn(), aggregate: vi.fn(), count: vi.fn() },
    friendship: { findMany: vi.fn(), findFirst: vi.fn() },
    friendRequest: { findMany: vi.fn(), findFirst: vi.fn() },
    sessionInvite: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    subject: { findMany: vi.fn(), findFirst: vi.fn() },
    goal: { findFirst: vi.fn(), deleteMany: vi.fn() },
    quest: { findFirst: vi.fn() },
    systemMessage: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn(), createMany: vi.fn() },
    conversation: { findUnique: vi.fn(), update: vi.fn() },
    conversationParticipant: { findMany: vi.fn(), findUnique: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    message: { findMany: vi.fn() },
    userInventory: { findMany: vi.fn() },
    userStats: { findUnique: vi.fn() },
    userSkillNode: { findMany: vi.fn() },
    focusBackgroundCategory: { findMany: vi.fn() },
    planningSpace: { findUnique: vi.fn() },
    planVersion: { findFirst: vi.fn() },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma, getApplicationPool: vi.fn() }));
vi.mock("@/lib/auth-server", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: mocks.rateLimit,
  getClientIp: () => "203.0.113.10",
  ipKey: (ip: string) => `hash-${ip}`,
}));
vi.mock("@/lib/block-service", () => ({
  areUsersBlocked: mocks.areUsersBlocked,
  mayAddToConversation: vi.fn().mockResolvedValue(true),
  blockUser: vi.fn().mockResolvedValue(true),
  unblockUser: vi.fn().mockResolvedValue(true),
  removeFriendship: vi.fn().mockResolvedValue(true),
}));
vi.mock("@/lib/pixel-companion-service", () => ({
  selectedCompanionsForUsers: mocks.selectedCompanionsForUsers,
}));
vi.mock("@/lib/timezone-server", () => ({
  getUserTimezone: mocks.getUserTimezone,
  primeUserTimezoneCache: vi.fn(),
}));
vi.mock("@/lib/hp-penalty-service", () => ({
  HpPenaltyService: { reconcileDailyHpPenalty: mocks.reconcileDailyHpPenalty },
}));
vi.mock("@/lib/study-schedule-service", () => ({
  StudyScheduleService: {
    getMonthCalendarData: mocks.getMonthCalendarData,
    isUserRestDay: vi.fn().mockResolvedValue(false),
  },
}));
vi.mock("@/lib/cache-service", () => ({
  getCachedAcousticTracks: mocks.getCachedAcousticTracks,
  invalidateRankingsCache: vi.fn(),
  getCachedGlobalRankings: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/planner/v2/server/sessions-web", () => ({
  durableSessions: () => ({ complete: vi.fn(), restore: vi.fn(), start: vi.fn(), startLegacy: vi.fn(), transition: vi.fn(), settleLegacy: vi.fn() }),
}));
vi.mock("@/lib/execution-coordination", () => ({
  executionTransaction: vi.fn(async (_userId: number, cb: (tx: typeof mocks.prisma) => Promise<unknown>) => cb(mocks.prisma)),
}));
vi.mock("@/lib/planner/server/mutation-guards", () => ({
  manualLinkedQuest: vi.fn().mockResolvedValue(null),
  isPlannerConflict: vi.fn().mockReturnValue(false),
  assertNoLinkedQuests: vi.fn().mockResolvedValue(undefined),
  assertNoPlannerGoals: vi.fn().mockResolvedValue(undefined),
  manualPlannerGoal: vi.fn().mockResolvedValue(null),
  deleteUnlinkedGoals: vi.fn().mockResolvedValue(null),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

const readRepoFile = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

describe("Phase 2 API routes hardening & performance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ userId: 42, email: "u42@sylf.dev", tokenVersion: 1 });
    mocks.rateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
    mocks.areUsersBlocked.mockResolvedValue(false);
    mocks.selectedCompanionsForUsers.mockResolvedValue(new Map());
    mocks.getUserTimezone.mockResolvedValue("UTC");
  });

  describe("1. Cold-start AI import stripping", () => {
    it("removes heavy static AI/Planner-V2/Studio imports from hot route entrypoints", () => {
      const questsSrc = readRepoFile("app/api/quests/route.ts");
      expect(questsSrc).not.toMatch(/^import .*from ["']@\/lib\/ai\/scope-evaluator["']/m);
      expect(questsSrc).toContain('await import("@/lib/ai/scope-evaluator")');

      const questIdSrc = readRepoFile("app/api/quests/[id]/route.ts");
      expect(questIdSrc).not.toContain("@/lib/planner/v2/server/web");
      expect(questIdSrc).toContain("@/lib/planner/v2/server/sessions-web");

      const sessionsSrc = readRepoFile("app/api/sessions/route.ts");
      expect(sessionsSrc).not.toContain("@/lib/planner/v2/server/web");
      expect(sessionsSrc).toContain("@/lib/planner/v2/server/sessions-web");

      const capabilitiesSrc = readRepoFile("app/api/planner/capabilities/route.ts");
      expect(capabilitiesSrc).not.toContain("@/lib/planner/v2/server/student-workspace");
      expect(capabilitiesSrc).toContain("@/lib/planner/v2/server/config");

      const studioSrc = readRepoFile("app/api/planner/studio/route.ts");
      expect(studioSrc).not.toMatch(/^import\s+\{[^}]*\}\s+from\s+["']@\/lib\/planner\/studio\/workflows["']/m);
      expect(studioSrc).toContain('await import("@/lib/planner/studio/workflows")');
    });

    it("handles GET /api/planner/studio?readiness=1 without loading workflows.ts", async () => {
      const { GET } = await import("@/app/api/planner/studio/route");
      const req = new NextRequest("http://localhost/api/planner/studio?readiness=1");
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      const data = await res.json();
      expect(data.readiness).toEqual(expect.objectContaining({ enabled: expect.any(Boolean), ai: expect.any(Boolean) }));
    });
  });

  describe("2. Strict positive integer path param parsing (400 on malformed IDs)", () => {
    const badIds = ["abc", "0", "-5", "1.5", "1abc"];

    it.each(badIds)("rejects malformed [id]=%s across dynamic routes before hitting Prisma", async (badId) => {
      const { GET: getQuest, PATCH: patchQuest, DELETE: delQuest } = await import("@/app/api/quests/[id]/route");
      const { GET: getGoal, PATCH: patchGoal, DELETE: delGoal } = await import("@/app/api/goals/[id]/route");
      const { GET: getConv, PATCH: patchConv } = await import("@/app/api/conversations/[id]/route");
      const { GET: getMsgs, POST: postMsg } = await import("@/app/api/conversations/[id]/messages/route");
      const { PATCH: patchInvite } = await import("@/app/api/invites/[id]/route");
      const { PATCH: patchFriendReq } = await import("@/app/api/friends/requests/[id]/route");
      const { GET: getSubject } = await import("@/app/api/subjects/[id]/route");

      const ctx = { params: Promise.resolve({ id: badId }) };

      expect((await getQuest(new NextRequest(`http://localhost/api/quests/${badId}`), ctx)).status).toBe(400);
      expect((await patchQuest(new NextRequest(`http://localhost/api/quests/${badId}`, { method: "PATCH", body: "{}" }), ctx)).status).toBe(400);
      expect((await delQuest(new NextRequest(`http://localhost/api/quests/${badId}`, { method: "DELETE" }), ctx)).status).toBe(400);

      expect((await getGoal(new NextRequest(`http://localhost/api/goals/${badId}`), ctx)).status).toBe(400);
      expect((await patchGoal(new NextRequest(`http://localhost/api/goals/${badId}`, { method: "PATCH", body: "{}" }), ctx)).status).toBe(400);
      expect((await delGoal(new NextRequest(`http://localhost/api/goals/${badId}`, { method: "DELETE" }), ctx)).status).toBe(400);

      expect((await getConv(new NextRequest(`http://localhost/api/conversations/${badId}`), ctx)).status).toBe(400);
      expect((await patchConv(new NextRequest(`http://localhost/api/conversations/${badId}`, { method: "PATCH", body: "{}" }), ctx)).status).toBe(400);

      expect((await getMsgs(new NextRequest(`http://localhost/api/conversations/${badId}/messages?after=0`), ctx)).status).toBe(400);
      expect((await postMsg(new NextRequest(`http://localhost/api/conversations/${badId}/messages`, { method: "POST", body: JSON.stringify({ content: "hi" }) }), ctx)).status).toBe(400);

      expect((await patchInvite(new NextRequest(`http://localhost/api/invites/${badId}`, { method: "PATCH", body: JSON.stringify({ action: "ACCEPTED" }) }), ctx)).status).toBe(400);
      expect((await patchFriendReq(new NextRequest(`http://localhost/api/friends/requests/${badId}`, { method: "PATCH", body: JSON.stringify({ action: "ACCEPT" }) }), ctx)).status).toBe(400);
      expect((await getSubject(new NextRequest(`http://localhost/api/subjects/${badId}`), ctx)).status).toBe(400);

      expect(mocks.prisma.quest.findFirst).not.toHaveBeenCalled();
      expect(mocks.prisma.goal.findFirst).not.toHaveBeenCalled();
      expect(mocks.prisma.conversationParticipant.findUnique).not.toHaveBeenCalled();
      expect(mocks.prisma.sessionInvite.findUnique).not.toHaveBeenCalled();
      expect(mocks.prisma.friendRequest.findFirst).not.toHaveBeenCalled();
    });

    it("rejects malformed ?before= parameter on GET /api/conversations/[id]", async () => {
      const { GET } = await import("@/app/api/conversations/[id]/route");
      const res = await GET(new NextRequest("http://localhost/api/conversations/5?before=bad"), {
        params: Promise.resolve({ id: "5" }),
      });
      expect(res.status).toBe(400);
      expect(mocks.prisma.conversationParticipant.findUnique).not.toHaveBeenCalled();
    });
  });

  describe("3. Security hardening (invites, username check, bounded arrays, strict ints, rate limits, tagged SQL)", () => {
    it("POST /api/invites validates receiverId/subjectId with Zod and enforces fail-closed block check", async () => {
      const { POST } = await import("@/app/api/invites/route");

      const badReceiver = await POST(new NextRequest("http://localhost/api/invites", {
        method: "POST",
        body: JSON.stringify({ receiverId: "not-an-int" }),
      }));
      expect(badReceiver.status).toBe(400);

      const badSubject = await POST(new NextRequest("http://localhost/api/invites", {
        method: "POST",
        body: JSON.stringify({ receiverId: 7, subjectId: -1 }),
      }));
      expect(badSubject.status).toBe(400);

      mocks.areUsersBlocked.mockResolvedValueOnce(true);
      mocks.prisma.friendship.findFirst.mockResolvedValueOnce({ id: 1 });
      mocks.prisma.sessionInvite.findFirst.mockResolvedValueOnce(null);
      const blockedRes = await POST(new NextRequest("http://localhost/api/invites", {
        method: "POST",
        body: JSON.stringify({ receiverId: 7 }),
      }));
      expect(blockedRes.status).toBe(403);
      expect(mocks.areUsersBlocked).toHaveBeenCalledWith(42, 7, { failClosed: true });
    });

    it("GET /api/auth/check-username applies per-IP rate limiting", async () => {
      const { GET } = await import("@/app/api/auth/check-username/route");
      mocks.rateLimit.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 45 });

      const res = await GET(new NextRequest("http://localhost/api/auth/check-username?username=alice"));
      expect(res.status).toBe(429);
      expect(res.headers.get("Retry-After")).toBe("45");
      expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it("PATCH /api/system-messages rejects non-int, negative, or >200 messageIds", async () => {
      const { PATCH } = await import("@/app/api/system-messages/route");

      const badType = await PATCH(new NextRequest("http://localhost/api/system-messages", {
        method: "PATCH",
        body: JSON.stringify({ messageIds: ["1", 2] }),
      }));
      expect(badType.status).toBe(400);

      const tooMany = await PATCH(new NextRequest("http://localhost/api/system-messages", {
        method: "PATCH",
        body: JSON.stringify({ messageIds: Array.from({ length: 201 }, (_, i) => i + 1) }),
      }));
      expect(tooMany.status).toBe(400);
      expect(mocks.prisma.systemMessage.updateMany).not.toHaveBeenCalled();
    });

    it("DELETE /api/goals rejects empty, non-int, or >100 ids", async () => {
      const { DELETE } = await import("@/app/api/goals/route");

      expect((await DELETE(new NextRequest("http://localhost/api/goals", {
        method: "DELETE",
        body: JSON.stringify({ ids: [] }),
      }))).status).toBe(400);

      expect((await DELETE(new NextRequest("http://localhost/api/goals", {
        method: "DELETE",
        body: JSON.stringify({ ids: [1, -2] }),
      }))).status).toBe(400);

      expect((await DELETE(new NextRequest("http://localhost/api/goals", {
        method: "DELETE",
        body: JSON.stringify({ ids: Array.from({ length: 101 }, (_, i) => i + 1) }),
      }))).status).toBe(400);
    });

    it("POST /api/friends/block and /api/friends/remove require strict positive safe integer targetUserId", async () => {
      const { POST: blockPost } = await import("@/app/api/friends/block/route");
      const { POST: removePost } = await import("@/app/api/friends/remove/route");

      for (const badTarget of [0, -3, 1.5, "9", null]) {
        expect((await blockPost(new NextRequest("http://localhost/api/friends/block", {
          method: "POST",
          body: JSON.stringify({ targetUserId: badTarget }),
        }))).status).toBe(400);

        expect((await removePost(new NextRequest("http://localhost/api/friends/remove", {
          method: "POST",
          body: JSON.stringify({ targetUserId: badTarget }),
        }))).status).toBe(400);
      }
    });

    it("POST /api/user/account/delete and /api/user/reset-progress rate-limit password attempts", async () => {
      const { POST: deletePost } = await import("@/app/api/user/account/delete/route");
      const { POST: resetPost } = await import("@/app/api/user/reset-progress/route");

      mocks.prisma.user.findUnique.mockResolvedValue({
        id: 42,
        password: "hashed-password",
        verificationStatus: "UNVERIFIED",
      });
      mocks.rateLimit.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });

      const delRes = await deletePost(new NextRequest("http://localhost/api/user/account/delete", {
        method: "POST",
        body: JSON.stringify({ password: "wrong" }),
      }));
      expect(delRes.status).toBe(429);
      expect(delRes.headers.get("Retry-After")).toBe("120");

      const resetRes = await resetPost(new NextRequest("http://localhost/api/user/reset-progress", {
        method: "POST",
        body: JSON.stringify({ password: "wrong" }),
      }));
      expect(resetRes.status).toBe(429);
      expect(resetRes.headers.get("Retry-After")).toBe("120");
    });

    it("shop/purchase and skills/unlock use tagged $queryRaw/$executeRaw with zero *Unsafe calls", async () => {
      expect(readRepoFile("app/api/shop/purchase/route.ts")).not.toMatch(/Unsafe/);
      expect(readRepoFile("app/api/skills/unlock/route.ts")).not.toMatch(/Unsafe/);

      const { POST: unlockPost } = await import("@/app/api/skills/unlock/route");
      mocks.prisma.user.findUnique.mockResolvedValueOnce({ username: "scholar" });
      mocks.prisma.userSkillNode.findMany.mockResolvedValueOnce([]);
      mocks.prisma.$queryRaw.mockResolvedValueOnce([{ success: true, remaining_sp: 2, unlocked_node_key: "SCHOLAR_N1_1" }]);

      const res = await unlockPost(new NextRequest("http://localhost/api/skills/unlock", {
        method: "POST",
        body: JSON.stringify({ classType: "SCHOLAR", nodeId: "N1_1" }),
      }));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mocks.prisma.$queryRaw).toHaveBeenCalledTimes(1);
    });
  });

  describe("4. Performance optimizations & Cache-Control headers", () => {
    it("GET /api/friends?compact=1 uses indexed SQL without to_jsonb(s) and skips companions", async () => {
      const { GET } = await import("@/app/api/friends/route");
      mocks.prisma.friendship.findMany.mockResolvedValueOnce([
        {
          id: 1,
          userId: 42,
          friendId: 99,
          user: { id: 42, name: "Me", username: "me", hunterRank: "E", level: 1, totalStudyMinutes: 0, totalStudySeconds: 0, lastSeenAt: new Date(), avatarUrl: null, activeAvatar: null, activeFrame: null, activeTitle: null, activeAura: null, privacy: null },
          friend: { id: 99, name: "Peer", username: "peer", hunterRank: "D", level: 2, totalStudyMinutes: 10, totalStudySeconds: 600, lastSeenAt: new Date(), avatarUrl: null, activeAvatar: null, activeFrame: null, activeTitle: null, activeAura: null, privacy: null },
        },
      ]);
      mocks.prisma.$queryRaw
        .mockResolvedValueOnce([]) // blockedRows
        .mockResolvedValueOnce([{ userId: 99, seconds: 300, todaySeconds: 300 }])
        .mockResolvedValueOnce([]);

      const res = await GET(new NextRequest("http://localhost/api/friends?compact=1"));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();

      const friendsSrc = readRepoFile("app/api/friends/route.ts");
      expect(friendsSrc).not.toContain("to_jsonb(s)");
      expect(friendsSrc).toContain('"executionState"');
    });

    it("GET /api/friends/requests?compact=1 skips selectedCompanionsForUsers", async () => {
      const { GET } = await import("@/app/api/friends/requests/route");
      mocks.prisma.friendRequest.findMany.mockResolvedValueOnce([
        { id: 1, senderId: 7, receiverId: 42, status: "PENDING", sender: { id: 7, username: "seven" } },
      ]);
      const res = await GET(new NextRequest("http://localhost/api/friends/requests?compact=1"));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();
    });

    it("GET /api/calendar/month returns immediately without blocking on reconcileDailyHpPenalty", async () => {
      const { GET } = await import("@/app/api/calendar/month/route");
      mocks.getMonthCalendarData.mockResolvedValueOnce({ year: 2026, month: 11, monthName: "December", days: [] });
      const res = await GET(new NextRequest("http://localhost/api/calendar/month?year=2026&month=11"));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mocks.reconcileDailyHpPenalty).not.toHaveBeenCalled();
    });

    it("GET /api/currency/stats computes SQL aggregates instead of scanning full ledger tables", async () => {
      const { GET } = await import("@/app/api/currency/stats/route");
      mocks.prisma.$queryRaw
        .mockResolvedValueOnce([{ totalEarned: 500, totalSpent: 120 }])
        .mockResolvedValueOnce([{ totalHpLost: 30 }]);
      mocks.prisma.user.findUnique.mockResolvedValueOnce({ sylph: 380, hp: 70, maxHp: 100 });

      const res = await GET(new NextRequest("http://localhost/api/currency/stats"));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await res.json()).toEqual({
        currentBalance: 380,
        totalEarned: 500,
        totalSpent: 120,
        totalHpLost: 30,
        currentHp: 70,
        maxHp: 100,
      });
    });

    it("GET /api/shop returns catalog without unused dbItems query and sets private, no-store", async () => {
      const { GET } = await import("@/app/api/shop/route");
      mocks.prisma.userInventory.findMany.mockResolvedValueOnce([]);
      mocks.prisma.userStats.findUnique.mockResolvedValueOnce(null);

      const res = await GET(new NextRequest("http://localhost/api/shop"));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(readRepoFile("app/api/shop/route.ts")).not.toContain("shop:db-items");
    });

    it("PATCH /api/conversations/[id] batches addMemberIds via createMany and single adder lookup", async () => {
      const { PATCH } = await import("@/app/api/conversations/[id]/route");
      mocks.prisma.conversationParticipant.findUnique.mockResolvedValueOnce({ userId: 42, conversationId: 5 });
      mocks.prisma.conversation.findUnique.mockResolvedValueOnce({ id: 5, isGroup: true, createdBy: 42, name: "Group" });
      mocks.prisma.conversationParticipant.createMany.mockResolvedValueOnce({ count: 2 });
      mocks.prisma.user.findUnique.mockResolvedValueOnce({ name: "Me", username: "me" });
      mocks.prisma.systemMessage.createMany.mockResolvedValueOnce({ count: 2 });

      const res = await PATCH(
        new NextRequest("http://localhost/api/conversations/5", {
          method: "PATCH",
          body: JSON.stringify({ addMemberIds: [10, 11] }),
        }),
        { params: Promise.resolve({ id: "5" }) }
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mocks.prisma.conversationParticipant.createMany).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.systemMessage.createMany).toHaveBeenCalledTimes(1);
    });

    it("POST /api/cosmetics uses explicit select on user.update", async () => {
      const { POST } = await import("@/app/api/cosmetics/route");
      mocks.prisma.user.update.mockResolvedValueOnce({
        id: 42,
        cosmetics: [],
        activeTheme: "obsidian",
        activeBackground: "simple",
        activeAvatar: "class_scholar",
        activeFrame: "none",
        activeTitle: "title_novice",
        activeAura: "none",
        activeNameColor: "default",
      });

      const res = await POST(new NextRequest("http://localhost/api/cosmetics", {
        method: "POST",
        body: JSON.stringify({ category: "THEME", itemKey: "obsidian" }),
      }));
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(mocks.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 42 },
          select: expect.objectContaining({ activeTheme: true }),
        })
      );
    });

    it("sets expected Cache-Control headers on public catalog routes", async () => {
      const { GET: getAcoustics } = await import("@/app/api/acoustics/route");
      mocks.getCachedAcousticTracks.mockResolvedValueOnce([{ id: "1", title: "Rain" }]);
      const acousticsRes = await getAcoustics();
      expect(acousticsRes.headers.get("Cache-Control")).toBe("public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400");

      const { GET: getBackgrounds } = await import("@/app/api/focus-backgrounds/route");
      mocks.prisma.focusBackgroundCategory.findMany.mockResolvedValueOnce([]);
      const bgRes = await getBackgrounds();
      expect(bgRes.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=300, stale-while-revalidate=3600");
    });
  });
});
