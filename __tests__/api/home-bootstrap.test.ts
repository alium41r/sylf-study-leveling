/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { z } from "zod";
import {
  calendarRangeSchema,
  chatMessagesSchema,
  focusPartySchema,
  friendRequestsSchema,
  friendsSchema,
  goalsSchema,
  insightsSchema,
  questDaySchema,
  questPageSchema,
  studyScheduleSchema,
  studySummarySchema,
  subjectsSchema,
  userStatsSchema,
} from "@/native/packages/backend/src/contracts";

const weeklyQuestSchema = z
  .object({
    targetMinutes: z.number(),
    progressMinutes: z.number(),
    percentComplete: z.number(),
    isCompleted: z.boolean(),
    weekKey: z.string().optional(),
    daysRemaining: z.number().optional(),
    timeRemainingMs: z.number().optional(),
    xpReward: z.number().optional(),
    sylphReward: z.number().optional(),
    streakWeeks: z.number().optional(),
    hasStreakFreeze: z.boolean().optional(),
    freezeCount: z.number().optional(),
  })
  .loose();

const homeBootstrapSchema = z
  .object({
    today: z.string(),
    stats: userStatsSchema,
    schedule: studyScheduleSchema,
    questsToday: questDaySchema,
    questsAll: questPageSchema,
    goals: goalsSchema,
    todayEvents: calendarRangeSchema,
    summary: studySummarySchema,
    subjects: subjectsSchema,
    weeklyQuest: weeklyQuestSchema,
    friends: friendsSchema,
    friendRequests: friendRequestsSchema,
    party: focusPartySchema,
    briefing: chatMessagesSchema,
    insights: insightsSchema,
  })
  .loose();

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUserTimezone: vi.fn(),
  selectedCompanionsForUsers: vi.fn(),
  readPersonalCalendar: vi.fn(),
  getUserActiveParty: vi.fn(),
  getUserPendingPartyInvites: vi.fn(),
  getDbNotificationPreferences: vi.fn(),
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    studySession: { findMany: vi.fn(), aggregate: vi.fn() },
    quest: { findMany: vi.fn() },
    goal: { findMany: vi.fn() },
    subject: { findMany: vi.fn() },
    inventoryItem: { findFirst: vi.fn() },
    friendship: { findMany: vi.fn() },
    friendRequest: { findMany: vi.fn() },
    systemMessage: { findMany: vi.fn() },
    aiInsight: { findMany: vi.fn() },
    sessionInvite: { findMany: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn(),
  },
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
}));
vi.mock("@/lib/db-notification-preferences", () => ({
  getDbNotificationPreferences: mocks.getDbNotificationPreferences,
}));

import { GET as getNativeHome } from "@/app/api/native/home/route";
import { GET as getDashboardBootstrap } from "@/app/api/dashboard/bootstrap/route";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@/lib/notification-preferences";

function makeBaseUser(now: Date, today: string, withCharacterConfig = false) {
  return {
    id: 42,
    email: "scholar@example.com",
    username: "scholar42",
    name: "Scholar",
    password: "hashed-secret-value",
    scholarId: "SCH-0042",
    verificationStatus: "VERIFIED",
    avatarUrl: `data:image/png;base64,${"A".repeat(1200)}`,
    bannerUrl: null,
    bio: "Focused",
    activeAvatar: "class_scholar",
    activeFrame: "frame_gold",
    activeTitle: "title_novice",
    activeAura: "none",
    activeNameColor: null,
    activeTheme: null,
    activeBackground: null,
    socialLinks: null,
    hunterRank: "C",
    level: 12,
    currentXP: 320,
    hp: 95,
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
    stats: { endurance: 50, tenacity: 50 },
    ...(withCharacterConfig ? { characterConfig: { outfit: "user:9", cape: "obsidian" } } : {}),
  };
}

function makeQuestRow(now: Date, today: string) {
  return {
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
}

function makeFriendships(now: Date, includeMedia: boolean) {
  return [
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
        ...(includeMedia
          ? {
              avatarUrl: `data:image/png;base64,${"B".repeat(1200)}`,
              activeAvatar: "class_mage",
              activeFrame: "frame_silver",
              activeTitle: "title_ace",
              activeAura: "aura_blue",
            }
          : {}),
        privacy: {
          showOnlineStatus: "PUBLIC",
          showCurrentSession: "PUBLIC",
          showStudyHours: "PUBLIC",
          showRank: "PRIVATE",
        },
      },
    },
  ];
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
  mocks.getDbNotificationPreferences.mockResolvedValue({ ...DEFAULT_NOTIFICATION_PREFERENCES });
});

describe("Home & Dashboard Bootstrap Routes", () => {
  it("rejects unauthenticated requests on both endpoints with 401 and zero DB calls", async () => {
    mocks.getSession.mockResolvedValue(null);

    const nativeRes = await getNativeHome(new NextRequest("http://localhost/api/native/home"));
    expect(nativeRes.status).toBe(401);
    expect(nativeRes.headers.get("cache-control")).toBe("private, no-store");

    const dashRes = await getDashboardBootstrap(new NextRequest("http://localhost/api/dashboard/bootstrap"));
    expect(dashRes.status).toBe(401);
    expect(dashRes.headers.get("cache-control")).toBe("private, no-store");

    expect(mocks.getUserTimezone).not.toHaveBeenCalled();
    expect(mocks.prisma.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.prisma.studySession.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.studySession.aggregate).not.toHaveBeenCalled();
    expect(mocks.prisma.quest.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.systemMessage.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.sessionInvite.findMany).not.toHaveBeenCalled();
    expect(mocks.prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("returns 401 with private, no-store when authenticated user row does not exist", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue(null);
    mocks.prisma.studySession.findMany.mockResolvedValue([]);
    mocks.prisma.studySession.aggregate.mockResolvedValue({ _sum: { durationMinutes: 0, durationSeconds: 0 } });
    mocks.prisma.quest.findMany.mockResolvedValue([]);
    mocks.prisma.goal.findMany.mockResolvedValue([]);
    mocks.prisma.subject.findMany.mockResolvedValue([]);
    mocks.prisma.inventoryItem.findFirst.mockResolvedValue(null);
    mocks.prisma.friendship.findMany.mockResolvedValue([]);
    mocks.prisma.friendRequest.findMany.mockResolvedValue([]);
    mocks.prisma.systemMessage.findMany.mockResolvedValue([]);
    mocks.prisma.aiInsight.findMany.mockResolvedValue([]);
    mocks.prisma.sessionInvite.findMany.mockResolvedValue([]);
    mocks.prisma.$queryRaw.mockResolvedValue([]);

    const nativeRes = await getNativeHome(new NextRequest("http://localhost/api/native/home"));
    expect(nativeRes.status).toBe(401);
    expect(nativeRes.headers.get("cache-control")).toBe("private, no-store");

    const dashRes = await getDashboardBootstrap(new NextRequest("http://localhost/api/dashboard/bootstrap"));
    expect(dashRes.status).toBe(401);
    expect(dashRes.headers.get("cache-control")).toBe("private, no-store");
  });

  it("GET /api/native/home matches Native homeBootstrapSchema, enforces userId scoping, and uses indexed SQL", async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    mocks.prisma.user.findUnique.mockResolvedValue(makeBaseUser(now, today, false));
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

    const questRow = makeQuestRow(now, today);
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
    mocks.prisma.friendship.findMany.mockResolvedValue(makeFriendships(now, false));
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

    expect(payload.today).toBe(today);
    expect(payload.stats).not.toHaveProperty("password");
    expect(payload.stats).not.toHaveProperty("characterConfig");
    expect(payload.stats.hasPassword).toBe(true);
    expect(payload.stats.avatarUrl).toMatch(/^\/api\/media\/user\/42\/avatar\?v=/);
    expect(payload.stats.todayStudySeconds).toBe(1800);
    expect(payload.stats.effectiveMaxHp).toBe(115);
    expect(payload.schedule).toEqual({ dailyGoalMinutes: 90, restDays: [0, 6] });
    expect(payload.questsToday[0].todaySeconds).toBe(1800);
    expect(payload.subjects[0].todaySeconds).toBe(1800);
    expect(payload.weeklyQuest.hasStreakFreeze).toBe(true);
    expect(payload.weeklyQuest.freezeCount).toBe(2);
    expect(payload.friends[0].hunterRank).toBeNull();
    expect(payload.friends[0].level).toBeNull();
    expect(payload.friends[0].todaySeconds).toBe(2400);
    expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();

    // Strict userId scoping & zero HP/user mutation on read
    expect(mocks.prisma.user.update).not.toHaveBeenCalled();
    expect(mocks.prisma.user.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 42 } })
    );
    expect(mocks.prisma.goal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 42 } })
    );
    expect(mocks.prisma.aiInsight.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: 42 }) })
    );

    // Direct indexed predicates, zero to_jsonb(s)
    expect(mocks.prisma.$queryRaw).toHaveBeenCalledTimes(3);
    const sqlStrings = mocks.prisma.$queryRaw.mock.calls.map((call) =>
      Array.isArray(call[0]) ? call[0].join("?") : String(call[0])
    );
    for (const sql of sqlStrings) {
      expect(sql).not.toContain("to_jsonb");
    }
    expect(sqlStrings[1]).toContain('"executionState"');
    expect(sqlStrings[1]).toContain("actualCivilDate");
    expect(sqlStrings[2]).toContain('"executionState"');
  });

  it("GET /api/dashboard/bootstrap returns full dashboard payload parity with notification preferences and compact friends", async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    mocks.prisma.user.findUnique.mockResolvedValue(makeBaseUser(now, today, true));
    mocks.prisma.studySession.findMany.mockResolvedValue([
      {
        id: 101,
        subjectId: 10,
        questId: 55,
        durationMinutes: 30,
        durationSeconds: 1800,
        startedAt: now,
        endedAt: null,
        executionState: "RUNNING",
      },
    ]);
    mocks.prisma.quest.findMany.mockResolvedValue([makeQuestRow(now, today)]);
    mocks.prisma.studySession.aggregate.mockResolvedValue({
      _sum: { durationMinutes: 90, durationSeconds: 5400 },
    });
    mocks.prisma.inventoryItem.findFirst.mockResolvedValue({ quantity: 1 });
    mocks.prisma.friendship.findMany.mockResolvedValue(makeFriendships(now, true));
    mocks.prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ userId: 99, seconds: 1800, todaySeconds: 2400 }])
      .mockResolvedValueOnce([{ userId: 99, startedAt: now }]);

    // briefingRows, then rawNotifications
    mocks.prisma.systemMessage.findMany
      .mockResolvedValueOnce([
        { id: 500, content: "Daily Briefing ready.", type: "DAILY_BRIEFING", sessionId: null, attachmentUrl: null },
      ])
      .mockResolvedValueOnce([
        { id: 801, content: "Quest assigned: Calculus", type: "QUEST", read: false, createdAt: now },
        { id: 802, content: "[direct_message] Hello", type: "INFO", read: false, createdAt: now },
        { id: 803, content: "Level up to 12!", type: "LEVEL_UP", read: false, createdAt: now },
        { id: 804, content: "Streak milestone reached", type: "STREAK", read: true, createdAt: now },
      ]);

    mocks.getDbNotificationPreferences.mockResolvedValue({
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      levelRankPromotions: false,
    });

    mocks.prisma.aiInsight.findMany.mockResolvedValue([
      { id: 600, category: "coaching", content: "Stay consistent.", createdAt: now },
    ]);
    mocks.prisma.sessionInvite.findMany.mockResolvedValue([
      {
        id: 901,
        senderId: 99,
        receiverId: 42,
        subjectId: 10,
        status: "PENDING",
        createdAt: now,
        sender: { id: 99, name: "Ada", username: "ada", hunterRank: "S" },
        subject: { id: 10, name: "Mathematics" },
      },
    ]);

    const res = await getDashboardBootstrap(new NextRequest("http://localhost/api/dashboard/bootstrap"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");

    const payload = await res.json();

    // today (civil date + timezone)
    expect(payload.today).toEqual({ date: today, timezone: "UTC" });

    // stats matching UserStats / AuthProvider / DashboardScreen
    expect(payload.stats).not.toHaveProperty("password");
    expect(payload.stats.characterConfig).toEqual({ outfit: "user:9", cape: "obsidian" });
    expect(payload.stats.avatarUrl).toMatch(/^\/api\/media\/user\/42\/avatar\?v=/);
    expect(payload.stats.todayStudySeconds).toBe(1800);
    expect(payload.stats.todayStudyMinutes).toBe(30);
    expect(payload.stats.completedTodaySeconds).toBe(0);
    expect(payload.stats.activeSessionId).toBe(101);
    expect(payload.stats.activeSessionStartedAt).toBe(now.toISOString());
    expect(payload.stats.effectiveMaxHp).toBe(115);

    // weeklyQuest matching /api/quests/weekly (tenacity 5 -> 135m target)
    expect(payload.weeklyQuest.progressMinutes).toBe(90);
    expect(payload.weeklyQuest.progressSeconds).toBe(5400);
    expect(payload.weeklyQuest.hasStreakFreeze).toBe(true);
    expect(payload.weeklyQuest.freezeCount).toBe(1);

    // quests matching /api/quests
    expect(payload.quests).toHaveLength(1);
    expect(payload.quests[0].todaySeconds).toBe(1800);

    // compact friends matching /api/friends?compact=1
    expect(payload.friends).toHaveLength(1);
    expect(payload.friends[0]).toMatchObject({
      id: 99,
      name: "Ada",
      username: "ada",
      hunterRank: null,
      level: null,
      todayMinutes: 40,
      todaySeconds: 2400,
      completedTodaySeconds: 1800,
      isOnline: true,
      isStudying: true,
      characterConfig: null,
    });
    expect(payload.friends[0].avatarUrl).toMatch(/^\/api\/media\/user\/99\/avatar\?v=/);
    expect(mocks.selectedCompanionsForUsers).not.toHaveBeenCalled();

    // briefing & insights
    expect(payload.briefing.messages).toHaveLength(1);
    expect(payload.briefing.messages[0].content).toBe("Daily Briefing ready.");
    expect(payload.insights).toHaveLength(1);

    // notifications & unreadCount respecting preferences + chat hard-block
    expect(payload.notifications.map((n: { id: number }) => n.id)).toEqual([801, 804]);
    expect(payload.unreadCount).toBe(1);

    // invites pending non-expired without DB mutation
    expect(payload.invites).toHaveLength(1);
    expect(payload.invites[0].id).toBe(901);
    expect(mocks.prisma.sessionInvite.updateMany).not.toHaveBeenCalled();
    expect(mocks.prisma.sessionInvite.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          receiverId: 42,
          status: "PENDING",
          createdAt: { gte: expect.any(Date) },
        }),
      })
    );

    // Strict userId scoping on preferences & aggregate
    expect(mocks.getDbNotificationPreferences).toHaveBeenCalledWith(42);
    expect(mocks.prisma.studySession.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 42 }),
      })
    );
  });

  it("skips Wave 2 friend study SQL queries when user has no visible friends", async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    mocks.prisma.user.findUnique.mockResolvedValue(makeBaseUser(now, today, true));
    mocks.prisma.studySession.findMany.mockResolvedValue([]);
    mocks.prisma.quest.findMany.mockResolvedValue([]);
    mocks.prisma.studySession.aggregate.mockResolvedValue({
      _sum: { durationMinutes: 0, durationSeconds: 0 },
    });
    mocks.prisma.inventoryItem.findFirst.mockResolvedValue(null);
    // 1 blocked friendship -> 0 visible friends
    mocks.prisma.friendship.findMany.mockResolvedValue(makeFriendships(now, true));
    mocks.prisma.$queryRaw.mockResolvedValueOnce([{ userId: 42, blockedId: 99 }]);
    mocks.prisma.systemMessage.findMany.mockResolvedValue([]);
    mocks.prisma.aiInsight.findMany.mockResolvedValue([]);
    mocks.prisma.sessionInvite.findMany.mockResolvedValue([]);

    const res = await getDashboardBootstrap(new NextRequest("http://localhost/api/dashboard/bootstrap"));
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.friends).toEqual([]);
    // Only Wave 1 BlockedUser query ran; Wave 2 friend SQL queries were skipped
    expect(mocks.prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it("returns empty notifications and unreadCount 0 when masterEnabled is false", async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    mocks.prisma.user.findUnique.mockResolvedValue(makeBaseUser(now, today, true));
    mocks.prisma.studySession.findMany.mockResolvedValue([]);
    mocks.prisma.quest.findMany.mockResolvedValue([]);
    mocks.prisma.studySession.aggregate.mockResolvedValue({
      _sum: { durationMinutes: 0, durationSeconds: 0 },
    });
    mocks.prisma.inventoryItem.findFirst.mockResolvedValue(null);
    mocks.prisma.friendship.findMany.mockResolvedValue([]);
    mocks.prisma.$queryRaw.mockResolvedValueOnce([]);
    mocks.prisma.systemMessage.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 801, content: "Quest assigned", type: "QUEST", read: false, createdAt: now },
      ]);
    mocks.getDbNotificationPreferences.mockResolvedValue({
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      masterEnabled: false,
    });
    mocks.prisma.aiInsight.findMany.mockResolvedValue([]);
    mocks.prisma.sessionInvite.findMany.mockResolvedValue([]);

    const res = await getDashboardBootstrap(new NextRequest("http://localhost/api/dashboard/bootstrap"));
    expect(res.status).toBe(200);
    const payload = await res.json();
    expect(payload.notifications).toEqual([]);
    expect(payload.unreadCount).toBe(0);
  });

  it("never leaks internal errors on 500 and sets Cache-Control: private, no-store", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.prisma.user.findUnique.mockRejectedValue(new Error("SECRET_DB_URL_LEAK"));
    mocks.prisma.studySession.findMany.mockResolvedValue([]);
    mocks.prisma.studySession.aggregate.mockResolvedValue({ _sum: { durationMinutes: 0, durationSeconds: 0 } });
    mocks.prisma.quest.findMany.mockResolvedValue([]);
    mocks.prisma.goal.findMany.mockResolvedValue([]);
    mocks.prisma.subject.findMany.mockResolvedValue([]);
    mocks.prisma.inventoryItem.findFirst.mockResolvedValue(null);
    mocks.prisma.friendship.findMany.mockResolvedValue([]);
    mocks.prisma.friendRequest.findMany.mockResolvedValue([]);
    mocks.prisma.systemMessage.findMany.mockResolvedValue([]);
    mocks.prisma.aiInsight.findMany.mockResolvedValue([]);
    mocks.prisma.sessionInvite.findMany.mockResolvedValue([]);
    mocks.prisma.$queryRaw.mockResolvedValue([]);

    const nativeRes = await getNativeHome(new NextRequest("http://localhost/api/native/home"));
    expect(nativeRes.status).toBe(500);
    expect(nativeRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await nativeRes.json()).toEqual({ error: "Internal server error" });

    const dashRes = await getDashboardBootstrap(new NextRequest("http://localhost/api/dashboard/bootstrap"));
    expect(dashRes.status).toBe(500);
    expect(dashRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await dashRes.json()).toEqual({ error: "Internal server error" });
  });
});
