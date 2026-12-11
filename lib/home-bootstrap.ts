import "server-only";
import { prisma } from "@/lib/prisma";
import { getUserTimezone } from "@/lib/timezone-server";
import { TimezoneService } from "@/lib/timezone-service";
import { xpForNextLevel, getWeeklyBounds, calculateWeeklyQuestReward } from "@/lib/game-engine";
import { formatScholarId } from "@/lib/scholar-id";
import { getCognitiveEffects } from "@/lib/cognitive-stats";
import { storedStudySeconds, studySessionIsRunning } from "@/lib/session-math";
import { toCompactUserMediaUrl } from "@/lib/user-media";
import { resourcesStatusOf } from "@/lib/resources/server/access";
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
import { getDbNotificationPreferences } from "@/lib/db-notification-preferences";
import { isNotificationAllowed, type NotificationPreferences } from "@/lib/notification-preferences";

export type BootstrapMode = "native" | "dashboard";

const QUESTS_ALL_LIMIT = 100;

const NOTIFICATION_TYPES = [
  "WARNING",
  "REWARD",
  "LEVEL_UP",
  "STREAK",
  "SYSTEM",
  "INFO",
  "QUEST",
  "DAILY_BRIEFING",
] as const;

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

const FRIEND_PRIVACY_SELECT = {
  select: {
    showOnlineStatus: true,
    showCurrentSession: true,
    showStudyHours: true,
    showRank: true,
  },
} as const;

const NATIVE_COMPACT_FRIEND_SELECT = {
  id: true,
  name: true,
  username: true,
  hunterRank: true,
  level: true,
  totalStudyMinutes: true,
  totalStudySeconds: true,
  lastSeenAt: true,
  privacy: FRIEND_PRIVACY_SELECT,
} as const;

const DASHBOARD_COMPACT_FRIEND_SELECT = {
  ...NATIVE_COMPACT_FRIEND_SELECT,
  avatarUrl: true,
  activeAvatar: true,
  activeFrame: true,
  activeTitle: true,
  activeAura: true,
} as const;

const USER_BASE_SELECT = {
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
  resourcesAccess: true,
  dailyGoalMinutes: true,
  restDays: true,
  stats: { select: { endurance: true, tenacity: true } },
} as const;

function studyAggregateFailed(error: unknown): never[] {
  console.error("[home-bootstrap] friend study aggregate failed:", error);
  return [];
}

interface TodaySessionRow {
  id: number;
  subjectId: number | null;
  questId: number | null;
  durationMinutes: number;
  durationSeconds: number;
  startedAt: Date;
  endedAt: Date | null;
  executionState: string | null;
}

interface FriendPrivacy {
  showOnlineStatus: string;
  showCurrentSession: string;
  showStudyHours: string;
  showRank: string;
}

interface FriendUserRow {
  id: number;
  name: string | null;
  username: string;
  hunterRank: string;
  level: number;
  totalStudyMinutes: number;
  totalStudySeconds: number;
  lastSeenAt: Date | null;
  avatarUrl?: string | null;
  activeAvatar?: string | null;
  activeFrame?: string | null;
  activeTitle?: string | null;
  activeAura?: string | null;
  privacy: FriendPrivacy | null;
}

interface FriendshipRow {
  id: number;
  userId: number;
  friendId: number;
  user: FriendUserRow;
  friend: FriendUserRow;
}

function deriveStatsAndSessionMaps(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: Record<string, any>,
  todaySessions: TodaySessionRow[],
  now: Date
) {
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
    resourcesAccess,
    ...userStatsFields
  } = user;
  // The same Resources fields as /api/user/stats: the dashboard seeds the signed-in user from this copy, and without them
  // the Resources space vanished whenever this answer landed after the stats one.
  const resourceFields = { resources: resourcesStatusOf({ isAdmin: user.isAdmin, resourcesAccess }) };
  const hasPassword = password !== null;
  const effectiveMaxHp =
    (user.maxHp || 100) + getCognitiveEffects({ endurance: userCognitiveStats?.endurance ?? undefined }).bonusMaxHp;

  const stats = {
    ...userStatsFields,
    ...resourceFields,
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

  return {
    stats,
    dailyGoalMinutes: dailyGoalMinutes as number | null | undefined,
    restDays: restDays as number[] | null | undefined,
    tenacity: userCognitiveStats?.tenacity as number | undefined,
    subjectTodaySeconds,
    questTodaySeconds,
  };
}

function deriveWeeklyQuest(params: {
  weekMinutes: number;
  weekSeconds: number;
  weeklyBounds: ReturnType<typeof getWeeklyBounds>;
  userLevel: number;
  streakDays: number;
  tenacity: number | undefined;
  freezeQuantity: number;
}) {
  const weeklyTargetMinutes = getCognitiveEffects({
    tenacity: params.tenacity,
  }).weeklyTargetMinutes;
  const progressMinutes = params.weekMinutes;
  const progressSeconds = params.weekSeconds || progressMinutes * 60;
  const isCompleted = progressMinutes >= weeklyTargetMinutes;
  const percentComplete = Math.min(100, Math.round((progressMinutes / weeklyTargetMinutes) * 100));
  const weeklyRewards = calculateWeeklyQuestReward(params.userLevel);

  return {
    targetMinutes: weeklyTargetMinutes,
    targetSeconds: weeklyTargetMinutes * 60,
    progressMinutes,
    progressSeconds,
    percentComplete,
    isCompleted,
    weekKey: params.weeklyBounds.weekKey,
    weekStart: params.weeklyBounds.weekStart.toISOString(),
    weekEnd: params.weeklyBounds.weekEnd.toISOString(),
    timeRemainingMs: params.weeklyBounds.timeRemainingMs,
    daysRemaining: params.weeklyBounds.daysRemaining,
    xpReward: weeklyRewards.xpReward,
    sylphReward: weeklyRewards.sylphReward,
    streakWeeks: params.streakDays,
    hasStreakFreeze: params.freezeQuantity > 0,
    freezeCount: params.freezeQuantity,
  };
}

function deriveCompactFriends(params: {
  userId: number;
  visibleFriendships: FriendshipRow[];
  friendCompletedRows: Array<{ userId: number; seconds: number; todaySeconds: number }>;
  friendActiveRows: Array<{ userId: number; startedAt: Date }>;
  twoMinAgo: Date;
  includeProfileMedia: boolean;
}) {
  const completedMap = new Map<number, number>();
  const todayMap = new Map<number, number>();
  const activeSessionMap = new Map<number, Date>();

  for (const row of params.friendCompletedRows) {
    completedMap.set(Number(row.userId), Number(row.seconds) || 0);
    todayMap.set(Number(row.userId), Number(row.todaySeconds ?? row.seconds) || 0);
  }
  for (const row of params.friendActiveRows) {
    const started = new Date(row.startedAt);
    if (!Number.isNaN(started.getTime())) {
      activeSessionMap.set(Number(row.userId), started);
    }
  }

  const friends = params.visibleFriendships.map((f) => {
    const friendData = f.userId === params.userId ? f.friend : f.user;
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
        ? new Date(friendData.lastSeenAt) >= params.twoMinAgo
        : false;
    const isStudying = Boolean(activeSession) || (isOnline && hasActiveSession);

    const base = {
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

    if (!params.includeProfileMedia) {
      return base;
    }

    return {
      ...base,
      friendshipId: f.id,
      totalStudyMinutes: showHours ? friendData.totalStudyMinutes : 0,
      totalStudySeconds: showHours ? friendData.totalStudySeconds || friendData.totalStudyMinutes * 60 : 0,
      todayMinutes: Math.floor(friendTodaySec / 60),
      completedTodaySeconds: completedSeconds,
      avatarUrl: toCompactUserMediaUrl(friendData.id, "avatar", friendData.avatarUrl),
      activeAvatar: friendData.activeAvatar || "class_scholar",
      activeFrame: friendData.activeFrame || "none",
      activeTitle: friendData.activeTitle || "title_novice",
      activeAura: friendData.activeAura || "none",
      characterConfig: null,
      lastSeenAt: showOnline ? friendData.lastSeenAt : null,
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

  return friends;
}

function deriveBriefing(
  briefingRows: Array<{
    id: number;
    content: string;
    type: string;
    sessionId: number | null;
    attachmentUrl?: string | null;
  }>,
  userId: number
) {
  return {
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
}

function filterNotifications(
  rawNotifications: Array<{
    id: number;
    content: string;
    type: string;
    read: boolean;
    createdAt: Date;
  }>,
  preferences: NotificationPreferences
) {
  if (!preferences.masterEnabled) {
    return { notifications: [], unreadCount: 0 };
  }

  const filtered = rawNotifications
    .filter((n) => {
      const lower = (n.content || "").toLowerCase();
      if (
        lower.includes("[direct_message]") ||
        lower.includes("[group_chat]") ||
        lower.includes("sent you a direct message")
      ) {
        return false;
      }
      return isNotificationAllowed(n.type, n.content, preferences);
    })
    .slice(0, 15);

  return {
    notifications: filtered,
    unreadCount: filtered.filter((n) => !n.read).length,
  };
}

async function readFriendStudyAggregates(
  friendIds: number[],
  today: string,
  todayStart: Date,
  threeMinAgo: Date,
  twelveHoursAgo: Date
) {
  if (friendIds.length === 0) {
    return [[], []] as [
      Array<{ userId: number; seconds: number; todaySeconds: number }>,
      Array<{ userId: number; startedAt: Date }>,
    ];
  }

  // Wave 2 (only when user has non-blocked friends): index-backed friend study aggregates (zero to_jsonb)
  return Promise.all([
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
  ]);
}

function getVisibleFriends(
  userId: number,
  friendships: FriendshipRow[],
  blockedRows: Array<{ blockedId: number; userId: number }>
) {
  const blockedUserIds = new Set(
    blockedRows.flatMap((r) => [r.blockedId, r.userId]).filter((id) => id !== userId)
  );
  const visibleFriendships = friendships.filter((f) => {
    const otherId = f.userId === userId ? f.friendId : f.userId;
    return !blockedUserIds.has(otherId);
  });
  const friendIds = visibleFriendships.map((f) => (f.userId === userId ? f.friendId : f.userId));
  return { visibleFriendships, friendIds };
}

/**
 * Shared consolidated Home/Dashboard bootstrap reader.
 * Executes a single Wave 1 `Promise.all` strictly scoped to `userId`,
 * followed by optional Wave 2 friend study aggregates only when `friendIds.length > 0`.
 * Never mutates HP or user state on read.
 */
async function executeHomeBootstrap(userId: number, mode: BootstrapMode) {
  const isNative = mode === "native";
  const now = new Date();
  const timezone = await getUserTimezone(userId);
  const today = TimezoneService.getUserLocalDate(timezone, now);
  const todayStart = TimezoneService.getStartOfDayUTC(timezone, now);
  const weeklyBounds = getWeeklyBounds(now, timezone);
  const twoMinAgo = new Date(now.getTime() - 2 * 60 * 1000);
  const threeMinAgo = new Date(now.getTime() - 180_000);
  const twelveHoursAgo = new Date(now.getTime() - 12 * 3600 * 1000);

  const userPromise = prisma.user.findUnique({
    where: { id: userId },
    select: isNative
      ? USER_BASE_SELECT
      : {
          ...USER_BASE_SELECT,
          characterConfig: true,
        },
  });

  const todaySessionsPromise = prisma.studySession.findMany({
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
  });

  const questsTodayPromise = prisma.quest.findMany({
    where: { userId, scheduledFor: today },
    select: QUEST_SELECT,
    orderBy: { createdAt: "asc" },
  });

  const freezeItemPromise = prisma.inventoryItem.findFirst({
    where: { userId, itemKey: "STREAK_FREEZE" },
    select: { quantity: true },
  });

  const friendshipsPromise = prisma.friendship.findMany({
    where: { OR: [{ userId }, { friendId: userId }] },
    include: {
      user: { select: isNative ? NATIVE_COMPACT_FRIEND_SELECT : DASHBOARD_COMPACT_FRIEND_SELECT },
      friend: { select: isNative ? NATIVE_COMPACT_FRIEND_SELECT : DASHBOARD_COMPACT_FRIEND_SELECT },
    },
  });

  const blockedRowsPromise = prisma.$queryRaw<Array<{ blockedId: number; userId: number }>>`
    SELECT "blockedId", "userId" FROM "BlockedUser"
    WHERE "userId" = ${userId} OR "blockedId" = ${userId}
  `.catch(() => []);

  const briefingRowsPromise = prisma.systemMessage.findMany({
    where: {
      userId,
      type: "DAILY_BRIEFING",
      sessionId: null,
      read: false,
    },
    orderBy: { createdAt: "desc" },
    take: 1,
  });

  const insightsPromise = prisma.aiInsight.findMany({
    where: {
      userId,
      dismissed: false,
      category: { not: "warning" },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  if (isNative) {
    const tomorrow = TimezoneService.getUserLocalDateOffset(timezone, 1, now);
    const thirtyFiveDaysAgo = new Date(now);
    thirtyFiveDaysAgo.setDate(thirtyFiveDaysAgo.getDate() - 35);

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
      userPromise,
      todaySessionsPromise,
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
      questsTodayPromise,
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
      freezeItemPromise,
      friendshipsPromise,
      blockedRowsPromise,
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
      briefingRowsPromise,
      insightsPromise,
    ]);

    if (!user) return null;

    const { visibleFriendships, friendIds } = getVisibleFriends(
      userId,
      friendships as FriendshipRow[],
      blockedRows
    );
    const [friendCompletedRows, friendActiveRows] = await readFriendStudyAggregates(
      friendIds,
      today,
      todayStart,
      threeMinAgo,
      twelveHoursAgo
    );

    const {
      stats,
      dailyGoalMinutes,
      restDays,
      tenacity,
      subjectTodaySeconds,
      questTodaySeconds,
    } = deriveStatsAndSessionMaps(user, todaySessions, now);

    const schedule = {
      dailyGoalMinutes: dailyGoalMinutes ?? 120,
      restDays: restDays ?? [0],
    };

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

    const todayEvents = { events: calendarRange.events };

    // Summary & weekly hours from recent 35-day sessions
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

    const weeklyQuest = deriveWeeklyQuest({
      weekMinutes,
      weekSeconds,
      weeklyBounds,
      userLevel: user.level,
      streakDays: user.streakDays,
      tenacity,
      freezeQuantity: freezeItem?.quantity || 0,
    });

    const friends = deriveCompactFriends({
      userId,
      visibleFriendships,
      friendCompletedRows,
      friendActiveRows,
      twoMinAgo,
      includeProfileMedia: false,
    });

    const party = { activeParty, pendingInvites };
    const briefing = deriveBriefing(briefingRows, userId);

    return {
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
    };
  }

  // ── Dashboard Mode: single parallel Wave 1 for web /dashboard ──
  const fifteenMinsAgo = new Date(now.getTime() - 15 * 60 * 1000);

  const [
    user,
    todaySessions,
    questsTodayRows,
    weekSessionAggregate,
    freezeItem,
    friendships,
    blockedRows,
    briefingRows,
    insights,
    notificationPreferences,
    rawNotifications,
    invites,
  ] = await Promise.all([
    userPromise,
    todaySessionsPromise,
    questsTodayPromise,
    prisma.studySession.aggregate({
      _sum: {
        durationMinutes: true,
        durationSeconds: true,
      },
      where: {
        userId,
        startedAt: {
          gte: weeklyBounds.weekStart,
          lte: weeklyBounds.weekEnd,
        },
      },
    }),
    freezeItemPromise,
    friendshipsPromise,
    blockedRowsPromise,
    briefingRowsPromise,
    insightsPromise,
    getDbNotificationPreferences(userId),
    prisma.systemMessage.findMany({
      where: {
        userId,
        sessionId: null,
        type: { in: [...NOTIFICATION_TYPES] },
      },
      select: {
        id: true,
        content: true,
        type: true,
        read: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.sessionInvite.findMany({
      where: {
        receiverId: userId,
        status: "PENDING",
        createdAt: { gte: fifteenMinsAgo },
      },
      include: {
        sender: { select: { id: true, name: true, username: true, hunterRank: true } },
        subject: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (!user) return null;

  const { visibleFriendships, friendIds } = getVisibleFriends(
    userId,
    friendships as FriendshipRow[],
    blockedRows
  );
  const [friendCompletedRows, friendActiveRows] = await readFriendStudyAggregates(
    friendIds,
    today,
    todayStart,
    threeMinAgo,
    twelveHoursAgo
  );

  const { stats, tenacity, questTodaySeconds } = deriveStatsAndSessionMaps(user, todaySessions, now);

  const quests = questsTodayRows.map((q) => ({
    ...projectQuestDuration(q),
    todaySeconds: questTodaySeconds.get(q.id) ?? 0,
  }));

  const weekMinutes = weekSessionAggregate._sum.durationMinutes || 0;
  const weekSeconds = weekSessionAggregate._sum.durationSeconds || 0;
  const weeklyQuest = deriveWeeklyQuest({
    weekMinutes,
    weekSeconds,
    weeklyBounds,
    userLevel: user.level,
    streakDays: user.streakDays,
    tenacity,
    freezeQuantity: freezeItem?.quantity || 0,
  });

  const friends = deriveCompactFriends({
    userId,
    visibleFriendships,
    friendCompletedRows,
    friendActiveRows,
    twoMinAgo,
    includeProfileMedia: true,
  });

  const briefing = deriveBriefing(briefingRows, userId);
  const { notifications, unreadCount } = filterNotifications(rawNotifications, notificationPreferences);

  const payload = {
    today: {
      date: today,
      timezone,
    },
    stats,
    weeklyQuest,
    quests,
    friends,
    briefing,
    insights,
    notifications,
    unreadCount,
    invites,
  };
  return payload;
}

export async function readNativeHomeBootstrap(userId: number, _requestSession?: unknown) {
  void _requestSession;
  return executeHomeBootstrap(userId, "native") as Promise<NativeHomeBootstrap | null>;
}

export async function readDashboardBootstrap(userId: number) {
  return executeHomeBootstrap(userId, "dashboard") as Promise<DashboardBootstrap | null>;
}

export async function readHomeBootstrap(
  userId: number,
  options: { mode: "native" }
): Promise<NativeHomeBootstrap | null>;
export async function readHomeBootstrap(
  userId: number,
  options: { mode: "dashboard" }
): Promise<DashboardBootstrap | null>;
export async function readHomeBootstrap(
  userId: number,
  options: { mode: BootstrapMode }
): Promise<NativeHomeBootstrap | DashboardBootstrap | null> {
  return options.mode === "native" ? readNativeHomeBootstrap(userId) : readDashboardBootstrap(userId);
}

export type NativeHomeFriend = {
  id: number;
  name: string | null;
  username: string;
  visible: { hours: boolean; session: boolean; online: boolean; rank: boolean };
  hunterRank: string | null;
  level: number | null;
  todaySeconds: number;
  isOnline: boolean;
  isStudying: boolean;
  activeSessionStartedAt: string | null;
};

export type DashboardCompactFriend = NativeHomeFriend & {
  friendshipId: number;
  totalStudyMinutes: number;
  totalStudySeconds: number;
  todayMinutes: number;
  completedTodaySeconds: number;
  avatarUrl: string | null;
  activeAvatar: string;
  activeFrame: string;
  activeTitle: string;
  activeAura: string;
  characterConfig: null;
  lastSeenAt: Date | null;
};

export type NativeHomeBootstrap = {
  today: string;
  stats: ReturnType<typeof deriveStatsAndSessionMaps>["stats"];
  schedule: { dailyGoalMinutes: number; restDays: number[] };
  questsToday: Array<Record<string, unknown>>;
  questsAll: { quests: Array<Record<string, unknown>>; nextCursor: number | null };
  goals: Array<Record<string, unknown>>;
  todayEvents: { events: Array<Record<string, unknown>> };
  summary: {
    dailyStudy: Array<{ date: string; minutes: number }>;
    subjectBreakdown: Array<{ name: string; color: string; seconds: number; minutes: number; sessions: number }>;
    todayDate: string;
    summary: {
      totalSessions: number;
      activeDaysLast30: number;
      avgSessionSeconds: number;
      longestSessionSeconds: number;
    };
  };
  subjects: Array<Record<string, unknown>>;
  weeklyQuest: ReturnType<typeof deriveWeeklyQuest>;
  friends: NativeHomeFriend[];
  friendRequests: Array<{ id: number; sender: { id: number; name: string | null; username: string } }>;
  party: { activeParty: unknown; pendingInvites: unknown };
  briefing: ReturnType<typeof deriveBriefing>;
  insights: Array<Record<string, unknown>>;
};

export type DashboardBootstrap = {
  today: { date: string; timezone: string };
  stats: ReturnType<typeof deriveStatsAndSessionMaps>["stats"];
  weeklyQuest: ReturnType<typeof deriveWeeklyQuest>;
  quests: Array<Record<string, unknown>>;
  friends: DashboardCompactFriend[];
  briefing: ReturnType<typeof deriveBriefing>;
  insights: Array<Record<string, unknown>>;
  notifications: Array<{
    id: number;
    content: string;
    type: string;
    read: boolean;
    createdAt: Date;
  }>;
  unreadCount: number;
  invites: Array<Record<string, unknown>>;
};
