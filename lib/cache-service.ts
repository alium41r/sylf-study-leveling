import "server-only";
import { unstable_cache, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { cachedWithRedis, invalidateRedisKeys } from "@/lib/redis";

export type RankingsSortBy = "level" | "studyHours" | "streak" | "quests";

export interface CachedLeaderboardEntry {
  id: number;
  username: string;
  name: string | null;
  hunterRank: string;
  level: number;
  currentXP: number;
  totalStudyMinutes: number;
  studyHours: number;
  streakDays: number;
  questsCompleted: number;
  /** The person's own settings, kept with the entry because this list is shared and each viewer sees it differently. */
  privacy: { profileVisibility: string; showRank: string; showStudyHours: string };
}

export const GLOBAL_RANKINGS_REDIS_KEY = "rankings:global:v2";
export const GLOBAL_RANKINGS_LIMIT = 100;
const TOTAL_PLAYERS_REDIS_KEY = "rankings:total-players:v1";
const AUX_RANKINGS_REDIS_KEYS = [
  `${GLOBAL_RANKINGS_REDIS_KEY}:studyHours`,
  `${GLOBAL_RANKINGS_REDIS_KEY}:streak`,
  `${GLOBAL_RANKINGS_REDIS_KEY}:quests`,
  TOTAL_PLAYERS_REDIS_KEY,
] as const;

export const LEADERBOARD_USER_SELECT = {
  id: true,
  username: true,
  name: true,
  hunterRank: true,
  level: true,
  currentXP: true,
  totalStudyMinutes: true,
  streakDays: true,
  privacy: { select: { profileVisibility: true, showRank: true, showStudyHours: true } },
  _count: { select: { quests: { where: { status: "COMPLETED" as const } } } },
} as const;

export interface RawLeaderboardUser {
  id: number;
  username: string;
  name: string | null;
  hunterRank: string;
  level: number;
  currentXP: number;
  totalStudyMinutes: number;
  streakDays: number;
  privacy: { profileVisibility: string; showRank: string; showStudyHours: string } | null;
  _count: { quests: number };
}

export function mapUserToLeaderboardEntry(u: RawLeaderboardUser): CachedLeaderboardEntry {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    hunterRank: u.hunterRank,
    level: u.level,
    currentXP: u.currentXP,
    totalStudyMinutes: u.totalStudyMinutes,
    studyHours: Math.floor(u.totalStudyMinutes / 60),
    streakDays: u.streakDays,
    questsCompleted: u._count.quests,
    // Older accounts may have no privacy row, and every other route reads that as public.
    privacy: u.privacy ?? { profileVisibility: "PUBLIC", showRank: "PUBLIC", showStudyHours: "PUBLIC" },
  };
}

/**
 * In-memory cached global leaderboard data (bounded to top GLOBAL_RANKINGS_LIMIT users by level/XP).
 * Revalidates every 5 minutes (300s) or on-demand via tag 'global-rankings'.
 */
export const getCachedGlobalRankings = unstable_cache(
  async (): Promise<CachedLeaderboardEntry[]> => {
    // Redis (or in-process fallback) absorbs the leaderboard reads across
    // serverless instances; the DB only recomputes every 120s per key.
    const topUsers = await cachedWithRedis(GLOBAL_RANKINGS_REDIS_KEY, 120, async () => {
      return prisma.user.findMany({
        orderBy: [{ level: "desc" }, { currentXP: "desc" }],
        take: GLOBAL_RANKINGS_LIMIT,
        select: LEADERBOARD_USER_SELECT,
      });
    });

    return topUsers.map(mapUserToLeaderboardEntry);
  },
  ["global-rankings-cache-key"],
  {
    revalidate: 300,
    tags: ["global-rankings", "leaderboard"],
  }
);

const getCachedGlobalRankingsByStudyHours = unstable_cache(
  async (): Promise<CachedLeaderboardEntry[]> => {
    const topUsers = await cachedWithRedis(`${GLOBAL_RANKINGS_REDIS_KEY}:studyHours`, 120, async () => {
      return prisma.user.findMany({
        orderBy: [{ totalStudyMinutes: "desc" }, { level: "desc" }, { currentXP: "desc" }],
        take: GLOBAL_RANKINGS_LIMIT,
        select: LEADERBOARD_USER_SELECT,
      });
    });
    return topUsers.map(mapUserToLeaderboardEntry);
  },
  ["global-rankings-study-hours-cache-key"],
  {
    revalidate: 300,
    tags: ["global-rankings", "leaderboard"],
  }
);

const getCachedGlobalRankingsByStreak = unstable_cache(
  async (): Promise<CachedLeaderboardEntry[]> => {
    const topUsers = await cachedWithRedis(`${GLOBAL_RANKINGS_REDIS_KEY}:streak`, 120, async () => {
      return prisma.user.findMany({
        orderBy: [{ streakDays: "desc" }, { level: "desc" }, { currentXP: "desc" }],
        take: GLOBAL_RANKINGS_LIMIT,
        select: LEADERBOARD_USER_SELECT,
      });
    });
    return topUsers.map(mapUserToLeaderboardEntry);
  },
  ["global-rankings-streak-cache-key"],
  {
    revalidate: 300,
    tags: ["global-rankings", "leaderboard"],
  }
);

const getCachedGlobalRankingsByQuests = unstable_cache(
  async (): Promise<CachedLeaderboardEntry[]> => {
    const topUsers = await cachedWithRedis(`${GLOBAL_RANKINGS_REDIS_KEY}:quests`, 120, async () => {
      const topQuestGroups = await prisma.quest.groupBy({
        by: ["userId"],
        where: { status: "COMPLETED" },
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: GLOBAL_RANKINGS_LIMIT,
      });
      const topIds = topQuestGroups.map((row) => row.userId);
      const users =
        topIds.length > 0
          ? await prisma.user.findMany({
              where: { id: { in: topIds } },
              select: LEADERBOARD_USER_SELECT,
            })
          : [];

      // If fewer than GLOBAL_RANKINGS_LIMIT users have completed quests, pad with top level users.
      if (users.length < GLOBAL_RANKINGS_LIMIT) {
        const remaining = GLOBAL_RANKINGS_LIMIT - users.length;
        const extraUsers = await prisma.user.findMany({
          where: topIds.length > 0 ? { id: { notIn: topIds } } : undefined,
          orderBy: [{ level: "desc" }, { currentXP: "desc" }],
          take: remaining,
          select: LEADERBOARD_USER_SELECT,
        });
        return [...users, ...extraUsers];
      }
      return users;
    });
    return topUsers.map(mapUserToLeaderboardEntry);
  },
  ["global-rankings-quests-cache-key"],
  {
    revalidate: 300,
    tags: ["global-rankings", "leaderboard"],
  }
);

/**
 * Retrieves bounded top-N global leaderboard entries for the requested sort metric.
 */
export async function getCachedGlobalRankingsBySort(
  sortBy: RankingsSortBy
): Promise<CachedLeaderboardEntry[]> {
  switch (sortBy) {
    case "studyHours":
      return getCachedGlobalRankingsByStudyHours();
    case "streak":
      return getCachedGlobalRankingsByStreak();
    case "quests":
      return getCachedGlobalRankingsByQuests();
    case "level":
    default:
      return getCachedGlobalRankings();
  }
}

/**
 * Cached total player count so `totalPlayers` reflects the full roster without
 * scanning or loading all User rows into memory.
 */
export const getCachedTotalPlayersCount = unstable_cache(
  async (): Promise<number> => {
    return cachedWithRedis(TOTAL_PLAYERS_REDIS_KEY, 120, async () => {
      return prisma.user.count();
    });
  },
  ["global-rankings-total-players-cache-key"],
  {
    revalidate: 300,
    tags: ["global-rankings", "leaderboard"],
  }
);

/**
 * Computes a single user's 1-based global rank via a targeted COUNT(*) query,
 * avoiding full User table scans for users outside the top GLOBAL_RANKINGS_LIMIT.
 */
export async function getUserGlobalRank(
  userId: number,
  sortBy: RankingsSortBy = "level"
): Promise<number> {
  if (sortBy === "quests") {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { _count: { select: { quests: { where: { status: "COMPLETED" } } } } },
    });
    if (!user) return 0;

    const usersAhead = await prisma.quest.groupBy({
      by: ["userId"],
      where: { status: "COMPLETED" },
      _count: { id: true },
      having: { id: { _count: { gt: user._count.quests } } },
    });
    return usersAhead.length + 1;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { level: true, currentXP: true, totalStudyMinutes: true, streakDays: true },
  });
  if (!user) return 0;

  if (sortBy === "studyHours") {
    const aheadCount = await prisma.user.count({
      where: { totalStudyMinutes: { gt: user.totalStudyMinutes } },
    });
    return aheadCount + 1;
  }

  if (sortBy === "streak") {
    const aheadCount = await prisma.user.count({
      where: { streakDays: { gt: user.streakDays } },
    });
    return aheadCount + 1;
  }

  const aheadCount = await prisma.user.count({
    where: {
      OR: [
        { level: { gt: user.level } },
        { level: user.level, currentXP: { gt: user.currentXP } },
      ],
    },
  });
  return aheadCount + 1;
}

export interface CachedAcousticTrack {
  id: number;
  title: string;
  category: string;
  frequency: string | null;
  audioUrl: string;
  duration: number;
  defaultVolume: number;
  description: string | null;
  tags: string[];
  isPreset: boolean;
  orderIndex: number;
}

/**
 * In-memory cached acoustic soundscape catalog.
 * Revalidates every 1 hour (3600s) or on-demand via tag 'acoustic-tracks'.
 */
export const getCachedAcousticTracks = unstable_cache(
  async (): Promise<CachedAcousticTrack[]> => {
    const tracks = await prisma.acousticTrack.findMany({
      orderBy: { orderIndex: "asc" },
      select: {
        id: true,
        title: true,
        category: true,
        frequency: true,
        audioUrl: true,
        duration: true,
        defaultVolume: true,
        description: true,
        tags: true,
        isPreset: true,
        orderIndex: true,
      },
    });

    return tracks;
  },
  ["acoustic-tracks-cache-key"],
  {
    revalidate: 3600,
    tags: ["acoustic-tracks", "acoustics"],
  }
);

/**
 * Invalidate cached leaderboard rankings upon quest or session completion.
 */
export function invalidateRankingsCache() {
  try {
    revalidateTag("global-rankings", "max");
  } catch (err) {
    console.error("Failed to revalidate rankings cache tag:", err);
  }
  // Best-effort Redis invalidation so other serverless instances pick up
  // the fresh leaderboard immediately.
  invalidateRedisKeys(GLOBAL_RANKINGS_REDIS_KEY).catch((err) =>
    console.warn("Failed to invalidate rankings Redis key:", err)
  );
  invalidateRedisKeys(...AUX_RANKINGS_REDIS_KEYS).catch((err) =>
    console.warn("Failed to invalidate auxiliary rankings Redis keys:", err)
  );
}
