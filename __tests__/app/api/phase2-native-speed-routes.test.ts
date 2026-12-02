/** @vitest-environment node */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { homeBootstrapSchema } from "@/native/packages/backend/src/contracts";

const mocks = vi.hoisted(() => ({
  after: vi.fn(),
  getSession: vi.fn(),
  getUserTimezone: vi.fn(),
  selectedCompanionsForUsers: vi.fn(),
  readPersonalCalendar: vi.fn(),
  readUnifiedCalendarEvents: vi.fn(),
  getUserActiveParty: vi.fn(),
  getUserPendingPartyInvites: vi.fn(),
  readAchievementFacts: vi.fn(),
  getCachedAcousticTracks: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    studySession: { findMany: vi.fn(), aggregate: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
    quest: { findMany: vi.fn(), groupBy: vi.fn() },
    goal: { findMany: vi.fn(), groupBy: vi.fn() },
    subject: { findMany: vi.fn() },
    inventoryItem: { findFirst: vi.fn() },
    friendship: { findMany: vi.fn() },
    friendRequest: { findMany: vi.fn() },
    systemMessage: { findMany: vi.fn(), count: vi.fn() },
    aiInsight: { findMany: vi.fn() },
    userAchievement: { findMany: vi.fn() },
    sharedCalendar: { count: vi.fn() },
    focusBackgroundCategory: { findMany: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: mocks.after,
}));

vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth-server", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/timezone-server", () => ({
  getUserTimezone: mocks.getUserTimezone,
  primeUserTimezoneCache: vi.fn(),
  invalidateUserTimezoneCache: vi.fn(),
}));
vi.mock("@/lib/pixel-companion-service", () => ({
  selectedCompanionsForUsers: mocks.selectedCompanionsForUsers,
}));
vi.mock("@/lib/calendar/personal-service", async (original) => {
  const actual = await original<typeof import("@/lib/calendar/personal-service")>();
  return {
    ...actual,
    readPersonalCalendar: mocks.readPersonalCalendar,
  };
});
vi.mock("@/lib/focus-party-service", () => ({
  getUserActiveParty: mocks.getUserActiveParty,
  getUserPendingPartyInvites: mocks.getUserPendingPartyInvites,
  mapFocusPartyError: vi.fn(() => ({ message: "error", code: "ERR", statusCode: 500 })),
}));
vi.mock("@/lib/achievement-facts", () => ({
  readAchievementFacts: mocks.readAchievementFacts,
}));
vi.mock("@/lib/cache-service", () => ({
  getCachedAcousticTracks: mocks.getCachedAcousticTracks,
  invalidateRankingsCache: vi.fn(),
}));

import { GET as getNativeHome } from "@/app/api/native/home/route";
import { GET as getFriends } from "@/app/api/friends/route";
import { GET as getFriendRequests } from "@/app/api/friends/requests/route";
import { GET as getUserStats } from "@/app/api/user/stats/route";
import { GET as getSubjects } from "@/app/api/subjects/route";
import { GET as getDetailedStats } from "@/app/api/user/detailed-stats/route";
import { GET as getAchievements } from "@/app/api/achievements/route";
import { GET as getWeeklyQuest } from "@/app/api/quests/weekly/route";
import { GET as getPersonalCalendar } from "@/app/api/calendar/personal/route";
import { GET as getSystemMessages } from "@/app/api/system-messages/route";
import { GET as getAcoustics } from "@/app/api/acoustics/route";
import { GET as getFocusBackgrounds } from "@/app/api/focus-backgrounds/route";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ userId: 42, username: "scholar42" });
  mocks.getUserTimezone.mockResolvedValue("UTC");
  mocks.selectedCompanionsForUsers.mockResolvedValue(new Map());
  mocks.readPersonalCalendar.mockResolvedValue({
    events: [],
    notes: [],
    externalCoverage: { complete: true, warnings: [], connected: 0 },
    sharedCount: 0,
  });
  mocks.getUserActiveParty.mockResolvedValue(null);
  mocks.getUserPendingPartyInvites.mockResolvedValue([]);
});

describe("Phase 2: Cold-start import hygiene", () => {
  it("strips static @google/genai and scope-evaluator imports from GET /api/quests", () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), "app/api/quests/route.ts"),
      "utf8"
    );
    expect(source).not.toMatch(/^import\s+.*scope-evaluator/m);
    expect(source).not.toContain("@google/genai");
    expect(source).toContain('await import("@/lib/ai/scope-evaluator")');
  });

  it("wires /api/quests/[id] and /api/sessions to lean durableSessions instead of durablePlanner", () => {
    for (const relPath of ["app/api/quests/[id]/route.ts", "app/api/sessions/route.ts"]) {
      const source = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
      expect(source).toContain("@/lib/planner/v2/server/sessions-web");
      expect(source).toContain("durableSessions()");
      expect(source).not.toContain("@/lib/planner/v2/server/web");
      expect(source).not.toContain("durablePlanner(");
    }
  });

  it("parallelizes history() and feedbackFor() in studio workflows loadState", () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), "lib/planner/studio/workflows.ts"),
      "utf8"
    );
    expect(source).toMatch(/Promise\.all\(\[\s*history\(userId\),\s*feedbackFor\(userId\)/);
  });
});

describe("Phase 2: GET /api/native/home consolidated bootstrap", () => {
  it("rejects unauthenticated requests with 401 without touching the database", async () => {
    mocks.getSession.mockResolvedValueOnce(null);
    const res = await getNativeHome(new NextRequest("http://localhost/api/native/home"));
    expect(res.status).toBe(401);
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.quest.findMany).not.toHaveBeenCalled();
  });

  it("returns a payload matching Native homeBootstrapSchema scoped strictly to session.userId", async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    mocks.prisma.user.findUnique.mockResolvedValue({
      id: 42,
      email: "scholar@example.com",
      username: "scholar42",
      name: "Scholar",
      password: "hashed-secret-value",
      scholarId: "SCH-0042",
      verificationStatus: "VERIFIED",
      avatarUrl: null,
      bannerUrl: null,
      bio: "Focused",
      activeAvatar: "class_scholar",
      activeFrame: "none",
      activeTitle: "title_novice",
      activeAura: "none",
      activeNameColor: null,
      activeTheme: null,
      activeBackground: null,
      socialLinks: null,
      hunterRank: "C",
      level: 12,
      currentXP: 320,
      hp: 100,
      maxHp: 100,
      streakDays: 5,
      totalStudyMinutes: 600,
      totalStudySeconds: 36000,
      lastActiveDate: today,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      sylph: 250,
      timezone: "UTC",
      hasCompletedOnboarding: true,
      isAdmin: false,
      dailyGoalMinutes: 90,
      restDays: [0, 6],
      stats: { endurance: 10, tenacity: 5 },
    });

    mocks.prisma.studySession.findMany
      .mockResolvedValueOnce([
        {
          id: 101,
          subjectId: 10,
          questId: 55,
          durationMinutes: 30,
          durationSeconds: 1800,
          startedAt: now,
          endedAt: now,
          executionState: "ENDED",
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 101,
          durationMinutes: 30,
          durationSeconds: 1800,
          startedAt: now,
          endedAt: now,
          subject: { id: 10, name: "Mathematics", color: "#3b82f6" },
        },
      ]);

    const questRow = {
      id: 55,
      userId: 42,
      goalId: 7,
      subjectId: 10,
      subjectNodeId: null,
      title: "Calculus drills",
      description: "Chain rule",
      difficulty: "NORMAL",
      status: "ACTIVE",
      xpReward: 100,
      sylphReward: 15,
      targetMinutes: 45,
      requiredMinutes: 45,
      elapsedSeconds: 1800,
      plannedMinutes: null,
      remainingMinutesEstimate: null,
      remainingEstimateBasisActualSeconds: null,
      remainingDisposition: null,
      executionVersion: 0,
      scopeWeight: 0.25,
      scheduledFor: today,
      isGateKeyApplied: false,
      isKamishWardActive: false,
      completedAt: null,
      createdAt: now,
      goal: { id: 7, title: "Ace Calculus", color: "EMERALD" },
      subject: { id: 10, name: "Mathematics", code: "MATH", color: "#3b82f6" },
      subjectNode: null,
    };

    mocks.prisma.quest.findMany
      .mockResolvedValueOnce([questRow])
      .mockResolvedValueOnce([questRow]);

    mocks.prisma.goal.findMany.mockResolvedValue([
      {
        id: 7,
        userId: 42,
        title: "Ace Calculus",
        description: null,
        targetWeeks: 4,
        effortLevel: "NORMAL",
        status: "ACTIVE",
        targetDate: new Date("2026-12-31T00:00:00Z"),
        color: "EMERALD",
        createdAt: now,
        quests: [{ id: 55, status: "ACTIVE" }],
      },
    ]);

    mocks.readPersonalCalendar.mockResolvedValue({
      events: [
        {
          id: "evt-1",
          title: "Mock exam",
          allDay: true,
          startDate: today,
          endDate: today,
          startsAt: null,
          endsAt: null,
          category: "personal",
          occurrenceDate: null,
        },
      ],
      notes: [],
      externalCoverage: { complete: true, warnings: [], connected: 0 },
      sharedCount: 0,
    });

    mocks.prisma.subject.findMany.mockResolvedValue([
      {
        id: 10,
        name: "Mathematics",
        code: "MATH",
        examBoard: "CAIE",
        level: "A-Level",
        color: "#3b82f6",
        syllabusNote: null,
        createdAt: now,
        lastCompiledAt: null,
        _count: { nodes: 48 },
      },
    ]);

    mocks.prisma.inventoryItem.findFirst.mockResolvedValue({ quantity: 2 });

    mocks.prisma.friendship.findMany.mockResolvedValue([
      {
        id: 1,
        userId: 42,
        friendId: 99,
        user: { id: 42 },
        friend: {
          id: 99,
          name: "Ada",
          username: "ada",
          hunterRank: "S",
          level: 50,
          totalStudyMinutes: 1200,
          totalStudySeconds: 72000,
          lastSeenAt: now,
          privacy: {
            showOnlineStatus: "PUBLIC",
            showCurrentSession: "PUBLIC",
            showStudyHours: "PUBLIC",
            showRank: "PRIVATE",
          },
        },
      },
    ]);

    // BlockedUser, completedRows, activeRows
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ userId: 99, seconds: 2400, todaySeconds: 2400 }])
      .mockResolvedValueOnce([]);

    mocks.prisma.friendRequest.findMany.mockResolvedValue([
      { id: 301, sender: { id: 77, name: "Grace", username: "grace" } },
    ]);

    mocks.getUserActiveParty.mockResolvedValue({
      id: 8,
      name: "Finals Sprint",
      memberCount: 2,
    });
    mocks.getUserPendingPartyInvites.mockResolvedValue([
      { id: 12, partyName: "Physics Lab", senderName: "Alan", senderUsername: "alan" },
    ]);

    mocks.prisma.systemMessage.findMany.mockResolvedValue([
      { id: 500, content: "Good morning!", type: "DAILY_BRIEFING", sessionId: null, attachmentUrl: null },
    ]);

    mocks.prisma.aiInsight.findMany.mockResolvedValue([
      { id: 600, category: "pattern", content: "You focus best in the morning.", createdAt: now },
    ]);

    const res = await getNativeHome(new NextRequest("http://localhost/api/native/home"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");

    const payload = await res.json();
    const parsed = homeBootstrapSchema.safeParse(payload);
    expect(parsed.success).toBe(true);

    // Ownership scoping & privacy & no secret leakage
    expect(payload.stats).not.toHaveProperty("password");
    expect(payload.stats.hasPassword).toBe(true);
    expect(payload.stats.todayStudySeconds).toBe(1800);
    expect(payload.schedule).toEqual({ dailyGoalMinutes: 90, restDays: [0, 6] });
    expect(payload.questsToday[0].todaySeconds).toBe(1800);
    expect(payload.subjects[0].todaySeconds).toBe(1800);
    expect(payload.weeklyQuest.hasStreakFreeze).toBe(true);
    expect(payload.weeklyQuest.freezeCount).toBe(2);
    expect(payload.friends[0].hunterRank).toBeNull();
    expect(payload.friends[0].level).toBeNull();
    expect(payload.friends[0].todaySeconds).toBe(2400);
    expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();

    // Every query was scoped to authenticated userId 42
    expect(mocks.prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 42 } })
    );
    expect(mocks.prisma.goal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 42 } })
    );
    expect(mocks.prisma.aiInsight.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: 42 }) })
    );
    expect(mocks.readPersonalCalendar).toHaveBeenCalledWith(
      42,
      today,
      expect.any(String),
      expect.objectContaining({ eventsOnly: true, timezone: "UTC" })
    );

    // Friend raw SQL must never use to_jsonb()
    for (const call of mocks.prisma.$queryRaw.mock.calls) {
      const sqlText = Array.isArray(call[0]) ? call[0].join("?") : String(call[0]);
      expect(sqlText).not.toContain("to_jsonb");
    }
  });

  it("never leaks internal errors on 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.prisma.user.findUnique.mockRejectedValueOnce(new Error("SECRET_DB_CONN_STRING"));
    const res = await getNativeHome(new NextRequest("http://localhost/api/native/home"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: "Internal server error" });
  });
});

describe("Phase 2: Friends compact mode & SQL rewrite", () => {
  const friendshipFixture = [
    {
      id: 1,
      userId: 42,
      friendId: 99,
      user: { id: 42 },
      friend: {
        id: 99,
        name: "Ada",
        username: "ada",
        hunterRank: "A",
        level: 20,
        totalStudyMinutes: 300,
        totalStudySeconds: 18000,
        lastSeenAt: new Date(),
        avatarUrl: null,
        activeAvatar: null,
        activeFrame: null,
        activeTitle: null,
        activeAura: null,
        characterConfig: null,
        privacy: null,
      },
    },
  ];

  it("skips selectedCompanionsForUsers on GET /api/friends?compact=1 and uses index-backed SQL without to_jsonb", async () => {
    mocks.prisma.friendship.findMany.mockResolvedValue(friendshipFixture);
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ userId: 99, seconds: 600, todaySeconds: 600 }])
      .mockResolvedValueOnce([]);

    const res = await getFriends(new NextRequest("http://localhost/api/friends?compact=1"));
    expect(res.status).toBe(200);
    expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.getUserTimezone).toHaveBeenCalledWith(42);

    const studySql = mocks.prisma.$queryRaw.mock.calls[1][0].join("?");
    const activeSql = mocks.prisma.$queryRaw.mock.calls[2][0].join("?");
    expect(studySql).not.toContain("to_jsonb");
    expect(studySql).toContain(`"executionContext"->>'actualCivilDate'`);
    expect(activeSql).not.toContain("to_jsonb");
    expect(activeSql).toContain(`"executionState" = 'RUNNING'`);
  });

  it("preserves companion enrichment for web GET /api/friends without compact=1", async () => {
    mocks.prisma.friendship.findMany.mockResolvedValue(friendshipFixture);
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const res = await getFriends(new NextRequest("http://localhost/api/friends"));
    expect(res.status).toBe(200);
    expect(mocks.selectedCompanionsForUsers).toHaveBeenCalledWith([99], 42, "friends");
  });

  it("skips selectedCompanionsForUsers on GET /api/friends/requests?compact=1 while preserving web default", async () => {
    mocks.prisma.friendRequest.findMany.mockResolvedValue([
      { id: 10, sender: { id: 77, name: "Grace", username: "grace" } },
    ]);

    const compactRes = await getFriendRequests(
      new NextRequest("http://localhost/api/friends/requests?compact=1")
    );
    expect(compactRes.status).toBe(200);
    expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();

    const fullRes = await getFriendRequests(
      new NextRequest("http://localhost/api/friends/requests")
    );
    expect(fullRes.status).toBe(200);
    expect(mocks.selectedCompanionsForUsers).toHaveBeenCalledWith([77], 42, "public");
  });
});

describe("Phase 2: Calendar ?eventsOnly=1", () => {
  it("skips after() sync batch and passes eventsOnly:true when ?eventsOnly=1 is set", async () => {
    const res = await getPersonalCalendar(
      new NextRequest("http://localhost/api/calendar/personal?start=2026-10-01&end=2026-10-02&eventsOnly=1")
    );
    expect(res.status).toBe(200);
    expect(mocks.after).not.toHaveBeenCalled();
    expect(mocks.readPersonalCalendar).toHaveBeenCalledWith(
      42,
      "2026-10-01",
      "2026-10-02",
      { eventsOnly: true }
    );
  });

  it("preserves after() sync batch and 3-arg readPersonalCalendar call when eventsOnly is absent", async () => {
    const res = await getPersonalCalendar(
      new NextRequest("http://localhost/api/calendar/personal?start=2026-10-01&end=2026-10-02")
    );
    expect(res.status).toBe(200);
    expect(mocks.after).toHaveBeenCalledTimes(1);
    expect(mocks.readPersonalCalendar).toHaveBeenCalledWith(42, "2026-10-01", "2026-10-02");
  });

  it("readPersonalCalendar({ eventsOnly: true }) skips CalendarNote, SharedCalendar, and user.findUniqueOrThrow", () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), "lib/calendar/personal-service.ts"),
      "utf8"
    );
    expect(source).not.toContain("user.findUniqueOrThrow");
    expect(source).toContain("getUserTimezone(userId)");
    expect(source).toContain("if (options?.eventsOnly)");
  });
});

describe("Phase 2: Parallelized route waves & catalog Cache-Control", () => {
  it("parallelizes user.findUnique and studySession.findMany in GET /api/user/stats", async () => {
    const userDef = deferred<Record<string, unknown>>();
    const sessionsDef = deferred<unknown[]>();
    mocks.prisma.user.findUnique.mockReturnValue(userDef.promise);
    mocks.prisma.studySession.findMany.mockReturnValue(sessionsDef.promise);

    const pending = getUserStats(new NextRequest("http://localhost/api/user/stats"));
    await vi.waitFor(() => {
      expect(mocks.prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.studySession.findMany).toHaveBeenCalledTimes(1);
    });

    userDef.resolve({
      id: 42,
      password: null,
      level: 1,
      timezone: "UTC",
      hp: 100,
      maxHp: 100,
      isAdmin: false,
      verificationStatus: "VERIFIED",
      email: "a@b.c",
    });
    sessionsDef.resolve([]);
    const res = await pending;
    expect(res.status).toBe(200);
  });

  it("uses getUserTimezone and parallelizes subject.findMany + groupBy totals in GET /api/subjects?totals=1", async () => {
    const subjectsDef = deferred<unknown[]>();
    const currentDef = deferred<unknown[]>();
    const legacyDef = deferred<unknown[]>();
    mocks.prisma.subject.findMany.mockReturnValue(subjectsDef.promise);
    mocks.prisma.studySession.groupBy
      .mockReturnValueOnce(currentDef.promise)
      .mockReturnValueOnce(legacyDef.promise);

    const pending = getSubjects(new NextRequest("http://localhost/api/subjects?totals=1"));
    await vi.waitFor(() => {
      expect(mocks.prisma.subject.findMany).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.studySession.groupBy).toHaveBeenCalledTimes(2);
    });
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled();

    subjectsDef.resolve([
      { id: 5, name: "Physics", code: "PHY", examBoard: "CAIE", level: "A-Level", color: "#fff", syllabusNote: null, createdAt: new Date(), lastCompiledAt: null, _count: { nodes: 48 }, sessions: [] },
    ]);
    currentDef.resolve([{ subjectId: 5, _sum: { durationSeconds: 3600 } }]);
    legacyDef.resolve([]);
    const res = await pending;
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data[0].totalSeconds).toBe(3600);
  });

  it("parallelizes user + sessions + quest.groupBy + goal.groupBy in GET /api/user/detailed-stats?summary=true", async () => {
    const userDef = deferred<Record<string, unknown>>();
    const sessionsDef = deferred<unknown[]>();
    const questGroupDef = deferred<unknown[]>();
    const goalGroupDef = deferred<unknown[]>();

    mocks.prisma.user.findUnique.mockReturnValue(userDef.promise);
    mocks.prisma.studySession.findMany.mockReturnValue(sessionsDef.promise);
    mocks.prisma.quest.groupBy.mockReturnValue(questGroupDef.promise);
    mocks.prisma.goal.groupBy.mockReturnValue(goalGroupDef.promise);

    const pending = getDetailedStats(
      new NextRequest("http://localhost/api/user/detailed-stats?summary=true")
    );
    await vi.waitFor(() => {
      expect(mocks.prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.studySession.findMany).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.quest.groupBy).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.goal.groupBy).toHaveBeenCalledTimes(1);
    });
    expect(mocks.prisma.goal.findMany).not.toHaveBeenCalled();

    userDef.resolve({ id: 42, username: "s", name: "S", hunterRank: "E", level: 1, currentXP: 0, xpToNextLevel: 100, hp: 100, maxHp: 100, streakDays: 0, totalStudyMinutes: 0, totalStudySeconds: 0, createdAt: new Date(), timezone: "UTC" });
    sessionsDef.resolve([]);
    questGroupDef.resolve([{ status: "COMPLETED", _count: { _all: 3 }, _sum: { xpReward: 300 } }]);
    goalGroupDef.resolve([{ status: "ACTIVE", _count: { _all: 2 } }, { status: "COMPLETED", _count: { _all: 1 } }]);

    const res = await pending;
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.questStats.completed).toBe(3);
    expect(body.goalStats).toEqual({ total: 3, active: 2, completed: 1 });
  });

  it("parallelizes readAchievementFacts and userAchievement.findMany in GET /api/achievements", async () => {
    const factsDef = deferred<Record<string, unknown>>();
    const claimedDef = deferred<unknown[]>();
    mocks.readAchievementFacts.mockReturnValue(factsDef.promise);
    mocks.prisma.userAchievement.findMany.mockReturnValue(claimedDef.promise);

    const pending = getAchievements(new Request("http://localhost/api/achievements"));
    await vi.waitFor(() => {
      expect(mocks.readAchievementFacts).toHaveBeenCalledWith(42);
      expect(mocks.prisma.userAchievement.findMany).toHaveBeenCalledTimes(1);
    });

    factsDef.resolve({
      studySeconds: 3600,
      completedQuests: 1,
      streakWeeks: 1,
      hunterRank: "E",
      level: 1,
      distinctFriends: 0,
      validSessions: 1,
      subjectsCount: 1,
      activePlans: 0,
      partySessions: 0,
      customBackgrounds: 0,
      inventoryItems: 0,
      sylphSpent: 0,
    });
    claimedDef.resolve([]);
    const res = await pending;
    expect(res.status).toBe(200);
  });

  it("parallelizes user + studySession.aggregate + inventoryItem.findFirst in GET /api/quests/weekly", async () => {
    const userDef = deferred<Record<string, unknown>>();
    const aggDef = deferred<Record<string, unknown>>();
    const invDef = deferred<Record<string, unknown> | null>();
    mocks.prisma.user.findUnique.mockReturnValue(userDef.promise);
    mocks.prisma.studySession.aggregate.mockReturnValue(aggDef.promise);
    mocks.prisma.inventoryItem.findFirst.mockReturnValue(invDef.promise);

    const pending = getWeeklyQuest(new NextRequest("http://localhost/api/quests/weekly"));
    await vi.waitFor(() => {
      expect(mocks.prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.studySession.aggregate).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.inventoryItem.findFirst).toHaveBeenCalledTimes(1);
    });

    userDef.resolve({ id: 42, level: 5, streakDays: 2, lastActiveDate: null, timezone: "UTC", stats: { tenacity: 0 } });
    aggDef.resolve({ _sum: { durationMinutes: 90, durationSeconds: 5400 } });
    invDef.resolve({ quantity: 1 });
    const res = await pending;
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.progressMinutes).toBe(90);
    expect(body.hasStreakFreeze).toBe(true);
  });

  it("parallelizes findMany and count in GET /api/system-messages", async () => {
    const findDef = deferred<unknown[]>();
    const countDef = deferred<number>();
    mocks.prisma.systemMessage.findMany.mockReturnValue(findDef.promise);
    mocks.prisma.systemMessage.count.mockReturnValue(countDef.promise);

    const pending = getSystemMessages(new NextRequest("http://localhost/api/system-messages?limit=1"));
    await vi.waitFor(() => {
      expect(mocks.prisma.systemMessage.findMany).toHaveBeenCalledTimes(1);
      expect(mocks.prisma.systemMessage.count).toHaveBeenCalledTimes(1);
    });

    findDef.resolve([]);
    countDef.resolve(4);
    const res = await pending;
    expect(res.status).toBe(200);
    expect((await res.json()).unreadCount).toBe(4);
  });

  it("sets public Cache-Control headers on /api/acoustics and /api/focus-backgrounds", async () => {
    mocks.getCachedAcousticTracks.mockResolvedValue([]);
    const acousticsRes = await getAcoustics();
    expect(acousticsRes.status).toBe(200);
    expect(acousticsRes.headers.get("cache-control")).toBe(
      "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400"
    );

    mocks.prisma.focusBackgroundCategory.findMany.mockResolvedValue([]);
    const bgRes = await getFocusBackgrounds();
    expect(bgRes.status).toBe(200);
    expect(bgRes.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=300, stale-while-revalidate=3600"
    );
  });
});
