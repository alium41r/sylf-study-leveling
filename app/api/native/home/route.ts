import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { getUserTimezone } from "@/lib/timezone-server";
import { TimezoneService } from "@/lib/timezone-service";
import { xpForNextLevel, getWeeklyBounds, calculateWeeklyQuestReward } from "@/lib/game-engine";
import { formatScholarId } from "@/lib/scholar-id";
import { getCognitiveEffects } from "@/lib/cognitive-stats";
import { storedStudySeconds, studySessionIsRunning } from "@/lib/session-math";
import { toCompactUserMediaUrl } from "@/lib/user-media";
import { projectQuestDuration } from "@/lib/planner/v2/quest-read";
import { nextPage } from "@/lib/pagination";
import { activeSubjectWhere } from "@/lib/subject-service";
import { readPersonalCalendar } from "@/lib/calendar/personal-service";
import { isVisible } from "@/lib/privacy";
import { Relationship } from "@/lib/privacy-types";
import { getUserActiveParty, getUserPendingPartyInvites } from "@/lib/focus-party-service";
import { exposeChatImages } from "@/lib/ai/sylvie/image-storage";
import { stripSylvieAction } from "@/lib/ai/sylvie/action";
import { parseSylvieAction } from "@/lib/ai/sylvie/action-server";
import { parsePlannerHandoff } from "@/lib/ai/sylvie/planner-message";
import { hasOutputLimit } from "@/lib/ai/sylvie/completion";

export const dynamic = "force-dynamic";

const QUESTS_ALL_LIMIT = 100;

const QUEST_SELECT = {
  id: true,
  userId: true,
  goalId: true,
  subjectId: true,
  subjectNodeId: true,
  title: true,
  description: true,
  difficulty: true,
  status: true,
  xpReward: true,
  sylphReward: true,
  targetMinutes: true,
  requiredMinutes: true,
  elapsedSeconds: true,
  plannedMinutes: true,
  remainingMinutesEstimate: true,
  remainingEstimateBasisActualSeconds: true,
  remainingDisposition: true,
  executionVersion: true,
  scopeWeight: true,
  scheduledFor: true,
  isGateKeyApplied: true,
  isKamishWardActive: true,
  completedAt: true,
  createdAt: true,
  goal: { select: { id: true, title: true, color: true } },
  subject: { select: { id: true, name: true, code: true, color: true } },
  subjectNode: {
    select: {
      id: true,
      nodeId: true,
      title: true,
      tier: true,
      progress: true,
      isMastered: true,
      spAward: true,
    },
  },
} as const;

const COMPACT_FRIEND_SELECT = {
  id: true,
  name: true,
  username: true,
  hunterRank: true,
  level: true,
  totalStudyMinutes: true,
  totalStudySeconds: true,
  lastSeenAt: true,
  privacy: {
    select: {
      showOnlineStatus: true,
      showCurrentSession: true,
      showStudyHours: true,
      showRank: true,
    },
  },
} as const;

function studyAggregateFailed(error: unknown): never[] {
  console.error("[native/home] friend study aggregate failed:", error);
  return [];
}

/**
 * GET /api/native/home
 * Consolidated Home bootstrap endpoint for Sylf Native.
 * Authenticates once via getSession() and executes minimal parallel DB waves
 * strictly scoped to session.userId, returning payloads matching Native's
 * homeBootstrapSchema with identical domain math to the individual routes.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.userId;
    const now = new Date();
    const timezone = await getUserTimezone(userId);
    const today = TimezoneService.getUserLocalDate(timezone, now);
    const tomorrow = TimezoneService.getUserLocalDateOffset(timezone, 1, now);
    const todayStart = TimezoneService.getStartOfDayUTC(timezone, now);
    const thirtyFiveDaysAgo = new Date(now);
    thirtyFiveDaysAgo.setDate(thirtyFiveDaysAgo.getDate() - 35);
    const weeklyBounds = getWeeklyBounds(now, timezone);
    const twoMinAgo = new Date(now.getTime() - 2 * 60 * 1000);
    const threeMinAgo = new Date(now.getTime() - 180_000);
    const twelveHoursAgo = new Date(now.getTime() - 12 * 3600 * 1000);

    // ── Wave 1: All user-scoped reads in a single parallel fan-out ──
    const [
      user,
      todaySessions,
      recentSessions,
      questsTodayRows,
      questsAllRows,
      goals,
      calendarRange,
      subjectsRows,
      freezeItem,
      friendships,
      blockedRows,
      friendRequests,
      activeParty,
      pendingInvites,
      briefingRows,
      insights,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          username: true,
          name: true,
          password: true,
          scholarId: true,
          verificationStatus: true,
          avatarUrl: true,
          bannerUrl: true,
          bio: true,
          activeAvatar: true,
          activeFrame: true,
          activeTitle: true,
          activeAura: true,
          activeNameColor: true,
          activeTheme: true,
          activeBackground: true,
          socialLinks: true,
          hunterRank: true,
          level: true,
          currentXP: true,
          hp: true,
          maxHp: true,
          streakDays: true,
          totalStudyMinutes: true,
          totalStudySeconds: true,
          lastActiveDate: true,
          createdAt: true,
          sylph: true,
          timezone: true,
          hasCompletedOnboarding: true,
          isAdmin: true,
          dailyGoalMinutes: true,
          restDays: true,
          stats: { select: { endurance: true, tenacity: true } },
        },
      }),
      prisma.studySession.findMany({
        where: {
          userId,
          OR: [
            { executionState: null, startedAt: { gte: todayStart } },
            { executionState: { not: null }, executionContext: { path: ["actualCivilDate"], equals: today } },
          ],
        },
        select: {
          id: true,
          subjectId: true,
          questId: true,
          durationMinutes: true,
          durationSeconds: true,
          startedAt: true,
          endedAt: true,
          executionState: true,
        },
      }),
      prisma.studySession.findMany({
        where: {
          userId,
          startedAt: { gte: thirtyFiveDaysAgo },
        },
        select: {
          id: true,
          durationMinutes: true,
          durationSeconds: true,
          startedAt: true,
          endedAt: true,
          subject: { select: { id: true, name: true, color: true } },
        },
        orderBy: { startedAt: "asc" },
      }),
      prisma.quest.findMany({
        where: { userId, scheduledFor: today },
        select: QUEST_SELECT,
        orderBy: { createdAt: "asc" },
      }),
      prisma.quest.findMany({
        where: { userId },
        select: QUEST_SELECT,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: QUESTS_ALL_LIMIT + 1,
      }),
      prisma.goal.findMany({
        where: { userId },
        select: {
          id: true,
          userId: true,
          title: true,
          description: true,
          targetWeeks: true,
          effortLevel: true,
          status: true,
          targetDate: true,
          color: true,
          createdAt: true,
          quests: {
            select: { id: true, status: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      readPersonalCalendar(userId, today, tomorrow, { eventsOnly: true, timezone }),
      prisma.subject.findMany({
        where: activeSubjectWhere(userId),
        select: {
          id: true,
          name: true,
          code: true,
          examBoard: true,
          level: true,
          color: true,
          syllabusNote: true,
          createdAt: true,
          lastCompiledAt: true,
          _count: { select: { nodes: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.inventoryItem.findFirst({
        where: { userId, itemKey: "STREAK_FREEZE" },
        select: { quantity: true },
      }),
      prisma.friendship.findMany({
        where: { OR: [{ userId }, { friendId: userId }] },
        include: {
          user: { select: COMPACT_FRIEND_SELECT },
          friend: { select: COMPACT_FRIEND_SELECT },
        },
      }),
      prisma.$queryRaw<Array<{ blockedId: number; userId: number }>>`
        SELECT "blockedId", "userId" FROM "BlockedUser"
        WHERE "userId" = ${userId} OR "blockedId" = ${userId}
      `.catch(() => []),
      prisma.friendRequest.findMany({
        where: { receiverId: userId, status: "PENDING" },
        select: {
          id: true,
          sender: {
            select: { id: true, name: true, username: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      getUserActiveParty(userId),
      getUserPendingPartyInvites(userId),
      prisma.systemMessage.findMany({
        where: {
          userId,
          type: "DAILY_BRIEFING",
          sessionId: null,
          read: false,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      }),
      prisma.aiInsight.findMany({
        where: {
          userId,
          dismissed: false,
          category: { not: "warning" },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 401 });
    }

    // ── Wave 2 (only when user has non-blocked friends): index-backed friend study aggregates ──
    const blockedUserIds = new Set(
      blockedRows.flatMap((r) => [r.blockedId, r.userId]).filter((id) => id !== userId)
    );
    const visibleFriendships = friendships.filter((f) => {
      const otherId = f.userId === userId ? f.friendId : f.userId;
      return !blockedUserIds.has(otherId);
    });
    const friendIds = visibleFriendships.map((f) => (f.userId === userId ? f.friendId : f.userId));

    const [friendCompletedRows, friendActiveRows] =
      friendIds.length > 0
        ? await Promise.all([
            prisma.$queryRaw<Array<{ userId: number; seconds: number; todaySeconds: number }>>`
              SELECT "userId",
                COALESCE(SUM(CASE WHEN "endedAt" IS NOT NULL THEN "durationSeconds" ELSE 0 END), 0)::int AS seconds,
                COALESCE(SUM("durationSeconds"), 0)::int AS "todaySeconds"
              FROM "StudySession"
              WHERE "userId" = ANY(${friendIds}::int[])
                AND (
                  ("executionState" IS NOT NULL AND "executionContext"->>'actualCivilDate' = ${today})
                  OR ("executionState" IS NULL AND "startedAt" >= ${todayStart})
                )
              GROUP BY "userId"
            `.catch(studyAggregateFailed),
            prisma.$queryRaw<Array<{ userId: number; startedAt: Date }>>`
              SELECT "userId", MAX("startedAt") AS "startedAt"
              FROM "StudySession"
              WHERE "userId" = ANY(${friendIds}::int[])
                AND "endedAt" IS NULL
                AND (
                  "executionState" = 'RUNNING'
                  OR (
                    "executionState" IS NULL
                    AND ("startedAt" >= ${threeMinAgo} OR ("durationSeconds" > 0 AND "startedAt" >= ${twelveHoursAgo}))
                  )
                )
              GROUP BY "userId"
            `.catch(studyAggregateFailed),
          ])
        : [[], []];

    // ── Derive stats (exact parity with GET /api/user/stats) ──
    let completedTodaySeconds = 0;
    let todayStudySeconds = 0;
    let activeSessionStartedAt: string | null = null;
    const activeTime = todaySessions.find((s) => s.executionState === "PAUSED" || studySessionIsRunning(s));
    const subjectTodaySeconds = new Map<number, number>();
    const questTodaySeconds = new Map<number, number>();

    for (const s of todaySessions) {
      const seconds = storedStudySeconds(s);
      todayStudySeconds += seconds;
      if (s.endedAt || s.executionState === "ENDED") completedTodaySeconds += seconds;
      if (studySessionIsRunning(s) && !activeSessionStartedAt) activeSessionStartedAt = s.startedAt.toISOString();

      if (s.subjectId != null) {
        const subSec = s.durationSeconds || s.durationMinutes * 60 || 0;
        subjectTodaySeconds.set(s.subjectId, (subjectTodaySeconds.get(s.subjectId) ?? 0) + subSec);
      }
      if (s.questId != null) {
        let qSec = 0;
        if (s.executionState != null) {
          qSec = s.durationSeconds || 0;
        } else if (!s.endedAt) {
          const elapsed = Math.floor((now.getTime() - new Date(s.startedAt).getTime()) / 1000);
          qSec = elapsed >= 0 && elapsed <= 180 ? elapsed : 0;
        } else {
          qSec = s.durationSeconds || s.durationMinutes * 60 || 0;
        }
        questTodaySeconds.set(s.questId, (questTodaySeconds.get(s.questId) ?? 0) + qSec);
      }
    }

    const todayStudyMinutes = Math.floor(todayStudySeconds / 60);
    const scholarId = user.scholarId || formatScholarId(user.id);
    const xpToNextLevel = xpForNextLevel(user.level);
    const {
      password,
      stats: userCognitiveStats,
      dailyGoalMinutes,
      restDays,
      ...userStatsFields
    } = user;
    const hasPassword = password !== null;
    const effectiveMaxHp =
      (user.maxHp || 100) + getCognitiveEffects({ endurance: userCognitiveStats?.endurance ?? undefined }).bonusMaxHp;

    const stats = {
      ...userStatsFields,
      avatarUrl: toCompactUserMediaUrl(user.id, "avatar", userStatsFields.avatarUrl),
      bannerUrl: toCompactUserMediaUrl(user.id, "banner", userStatsFields.bannerUrl),
      scholarId,
      xpToNextLevel,
      hasPassword,
      effectiveMaxHp,
      completedTodaySeconds,
      todayStudySeconds,
      todayStudyMinutes,
      activeSessionStartedAt,
      activeSessionId: activeTime?.id ?? null,
      activeSessionSubjectId: activeTime?.subjectId ?? null,
      activeSessionQuestId: activeTime?.questId ?? null,
      activeSessionStudySeconds: activeTime?.durationSeconds ?? 0,
    };

    // ── Derive schedule (exact parity with GET /api/user/study-schedule) ──
    const schedule = {
      dailyGoalMinutes: dailyGoalMinutes ?? 120,
      restDays: restDays ?? [0],
    };

    // ── Derive questsToday & questsAll (exact parity with GET /api/quests) ──
    const enrichQuest = (q: (typeof questsTodayRows)[number]) => ({
      ...projectQuestDuration(q),
      todaySeconds: questTodaySeconds.get(q.id) ?? 0,
    });
    const questsToday = questsTodayRows.map(enrichQuest);
    const pagedAll = nextPage(questsAllRows, QUESTS_ALL_LIMIT);
    const questsAll = {
      quests: pagedAll.page.map(enrichQuest),
      nextCursor: pagedAll.nextCursor,
    };

    // ── Derive todayEvents (matches calendarRangeSchema) ──
    const todayEvents = { events: calendarRange.events };

    // ── Derive summary (exact parity with GET /api/user/detailed-stats?summary=true) ──
    const last30Days = TimezoneService.getDateRangeInUserTimezone(timezone, -29, 0, now);
    const dailyMap: Record<string, number> = {};
    for (const dateStr of last30Days) {
      dailyMap[dateStr] = 0;
    }

    const subjectMap: Record<number, { name: string; color: string; seconds: number; sessions: number }> = {};
    let totalSessionSeconds = 0;
    let longestSessionSeconds = 0;
    let weekMinutes = 0;
    let weekSeconds = 0;
    const weekStartMs = weeklyBounds.weekStart.getTime();
    const weekEndMs = weeklyBounds.weekEnd.getTime();

    for (const s of recentSessions) {
      const sec = s.durationSeconds || s.durationMinutes * 60 || 0;
      totalSessionSeconds += sec;
      if (sec > longestSessionSeconds) longestSessionSeconds = sec;

      const localDay = TimezoneService.getUserLocalDate(timezone, s.startedAt);
      if (dailyMap[localDay] !== undefined) {
        dailyMap[localDay] += sec;
      }

      if (s.subject) {
        if (!subjectMap[s.subject.id]) {
          subjectMap[s.subject.id] = {
            name: s.subject.name,
            color: s.subject.color || "#7c3aed",
            seconds: 0,
            sessions: 0,
          };
        }
        subjectMap[s.subject.id].seconds += sec;
        subjectMap[s.subject.id].sessions += 1;
      }

      const startedMs = new Date(s.startedAt).getTime();
      if (startedMs >= weekStartMs && startedMs <= weekEndMs) {
        weekMinutes += s.durationMinutes || 0;
        weekSeconds += s.durationSeconds || 0;
      }
    }

    const dailyStudy = Object.entries(dailyMap).map(([date, seconds]) => ({
      date,
      minutes: seconds > 0 ? Math.max(0.1, Math.round((seconds / 60) * 10) / 10) : 0,
    }));

    const subjectBreakdown = Object.values(subjectMap)
      .map((sub) => ({
        name: sub.name,
        color: sub.color,
        seconds: sub.seconds,
        minutes: sub.seconds > 0 ? Math.max(0.1, Math.round((sub.seconds / 60) * 10) / 10) : 0,
        sessions: sub.sessions,
      }))
      .sort((a, b) => b.seconds - a.seconds);

    const totalSessions = recentSessions.length;
    const avgSessionSeconds = totalSessions > 0 ? Math.round(totalSessionSeconds / totalSessions) : 0;
    const activeDaysLast30 = Object.values(dailyMap).filter((sec) => sec > 0).length;

    const summary = {
      dailyStudy,
      subjectBreakdown,
      todayDate: today,
      summary: {
        totalSessions,
        activeDaysLast30,
        avgSessionSeconds,
        longestSessionSeconds,
      },
    };

    // ── Derive subjects (exact parity with GET /api/subjects, totals=false) ──
    const subjects = subjectsRows.map((sub) => ({
      id: sub.id,
      name: sub.name,
      code: sub.code,
      examBoard: sub.examBoard,
      level: sub.level,
      color: sub.color,
      syllabusNote: sub.syllabusNote,
      createdAt: sub.createdAt,
      lastCompiledAt: sub.lastCompiledAt,
      nodesCount: sub._count?.nodes || 0,
      todaySeconds: subjectTodaySeconds.get(sub.id) ?? 0,
    }));

    // ── Derive weeklyQuest (exact parity with GET /api/quests/weekly) ──
    const weeklyTargetMinutes = getCognitiveEffects({
      tenacity: userCognitiveStats?.tenacity ?? undefined,
    }).weeklyTargetMinutes;
    const progressMinutes = weekMinutes;
    const progressSeconds = weekSeconds || progressMinutes * 60;
    const isCompleted = progressMinutes >= weeklyTargetMinutes;
    const percentComplete = Math.min(100, Math.round((progressMinutes / weeklyTargetMinutes) * 100));
    const weeklyRewards = calculateWeeklyQuestReward(user.level);

    const weeklyQuest = {
      targetMinutes: weeklyTargetMinutes,
      targetSeconds: weeklyTargetMinutes * 60,
      progressMinutes,
      progressSeconds,
      percentComplete,
      isCompleted,
      weekKey: weeklyBounds.weekKey,
      weekStart: weeklyBounds.weekStart.toISOString(),
      weekEnd: weeklyBounds.weekEnd.toISOString(),
      timeRemainingMs: weeklyBounds.timeRemainingMs,
      daysRemaining: weeklyBounds.daysRemaining,
      xpReward: weeklyRewards.xpReward,
      sylphReward: weeklyRewards.sylphReward,
      streakWeeks: user.streakDays,
      hasStreakFreeze: (freezeItem?.quantity || 0) > 0,
      freezeCount: freezeItem?.quantity || 0,
    };

    // ── Derive compact friends (exact parity with GET /api/friends?compact=1) ──
    const completedMap = new Map<number, number>();
    const todayMap = new Map<number, number>();
    const activeSessionMap = new Map<number, Date>();

    for (const row of friendCompletedRows) {
      completedMap.set(Number(row.userId), Number(row.seconds) || 0);
      todayMap.set(Number(row.userId), Number(row.todaySeconds ?? row.seconds) || 0);
    }
    for (const row of friendActiveRows) {
      const started = new Date(row.startedAt);
      if (!Number.isNaN(started.getTime())) {
        activeSessionMap.set(Number(row.userId), started);
      }
    }

    const friends = visibleFriendships.map((f) => {
      const friendData = f.userId === userId ? f.friend : f.user;
      const friendId = friendData.id;

      const may = (setting: string | undefined) => isVisible(setting ?? "PUBLIC", Relationship.FRIEND);
      const showHours = may(friendData.privacy?.showStudyHours);
      const showSession = may(friendData.privacy?.showCurrentSession);
      const showOnline = may(friendData.privacy?.showOnlineStatus);
      const showRank = may(friendData.privacy?.showRank);

      const completedSeconds = showHours ? completedMap.get(friendId) ?? 0 : 0;
      const hasActiveSession = showSession && activeSessionMap.has(friendId);
      const activeSessionStarted = showSession ? activeSessionMap.get(friendId) : undefined;
      const activeSession = activeSessionStarted ?? null;
      const friendTodaySec = showHours ? todayMap.get(friendId) ?? completedSeconds : 0;
      const isOnline =
        showOnline && friendData.lastSeenAt
          ? new Date(friendData.lastSeenAt) >= twoMinAgo
          : false;
      const isStudying = Boolean(activeSession) || (isOnline && hasActiveSession);

      return {
        id: friendData.id,
        name: friendData.name,
        username: friendData.username,
        visible: { hours: showHours, session: showSession, online: showOnline, rank: showRank },
        hunterRank: showRank ? friendData.hunterRank : null,
        level: showRank ? friendData.level : null,
        todaySeconds: friendTodaySec,
        isOnline,
        isStudying,
        activeSessionStartedAt: activeSession ? activeSession.toISOString() : null,
      };
    });

    friends.sort((a, b) => {
      if (a.isStudying && !b.isStudying) return -1;
      if (!a.isStudying && b.isStudying) return 1;
      if (a.isOnline && !b.isOnline) return -1;
      if (!a.isOnline && b.isOnline) return 1;
      if (b.todaySeconds !== a.todaySeconds) return b.todaySeconds - a.todaySeconds;
      return (a.name || a.username).localeCompare(b.name || b.username);
    });

    // ── Derive party (exact parity with GET /api/focus-party) ──
    const party = {
      activeParty,
      pendingInvites,
    };

    // ── Derive briefing (exact parity with GET /api/system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true) ──
    const briefing = {
      messages: briefingRows.map((message) => ({
        ...exposeChatImages(message),
        content: stripSylvieAction(message.content),
        truncated: message.type === "INFO" && hasOutputLimit(message.content),
        pendingAction:
          message.type === "INFO"
            ? parseSylvieAction(message.content, userId, message.sessionId, message.id)
            : undefined,
        plannerHandoff: message.type === "INFO" ? parsePlannerHandoff(message.content) : undefined,
      })),
    };

    return NextResponse.json(
      {
        today,
        stats,
        schedule,
        questsToday,
        questsAll,
        goals,
        todayEvents,
        summary,
        subjects,
        weeklyQuest,
        friends,
        friendRequests,
        party,
        briefing,
        insights,
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    console.error("GET /api/native/home error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
