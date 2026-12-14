import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import {
  getCachedGlobalRankings,
  getCachedGlobalRankingsBySort,
  getCachedTotalPlayersCount,
  getUserGlobalRank,
  LEADERBOARD_USER_SELECT,
  mapUserToLeaderboardEntry,
  type CachedLeaderboardEntry,
  type RankingsSortBy,
} from "@/lib/cache-service";
import { isVisible } from "@/lib/privacy";
import { Relationship } from "@/lib/privacy-types";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

function normalizeSortBy(raw: string | null): RankingsSortBy {
  if (raw === "studyHours" || raw === "streak" || raw === "quests") {
    return raw;
  }
  return "level";
}

function canViewerSeeOnLeaderboard(
  entry: CachedLeaderboardEntry,
  viewerId: number,
  friendIds: Set<number>
): boolean {
  if (entry.id === viewerId) return true;
  const relationship = friendIds.has(entry.id) ? Relationship.FRIEND : Relationship.PUBLIC;
  return [
    entry.privacy.profileVisibility,
    entry.privacy.showRank,
    entry.privacy.showStudyHours,
  ].every((setting) => isVisible(setting, relationship));
}

function toPublicEntry(entry: CachedLeaderboardEntry, viewerId: number) {
  return {
    id: entry.id,
    username: entry.username,
    name: entry.name,
    hunterRank: entry.hunterRank,
    level: entry.level,
    currentXP: entry.currentXP,
    totalStudyMinutes: entry.totalStudyMinutes,
    studyHours: entry.studyHours,
    streakDays: entry.streakDays,
    questsCompleted: entry.questsCompleted,
    isCurrentUser: entry.id === viewerId,
  };
}

/**
 * GET /api/user/rankings
 * Returns leaderboard data: global rankings + friend rankings.
 * Sortable by: level, studyHours, streak, quests.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = session.userId;
    const { searchParams } = new URL(req.url);
    const sortBy = normalizeSortBy(searchParams.get("sortBy"));

    // Retrieve bounded cached global leaderboard, friendships, and total player count in parallel.
    const [cachedUsers, friendships, cachedTotalPlayers] = await Promise.all([
      typeof getCachedGlobalRankingsBySort === "function"
        ? getCachedGlobalRankingsBySort(sortBy)
        : getCachedGlobalRankings(),
      prisma.friendship.findMany({
        where: { OR: [{ userId }, { friendId: userId }] },
        select: { userId: true, friendId: true },
      }),
      typeof getCachedTotalPlayersCount === "function"
        ? getCachedTotalPlayersCount()
        : Promise.resolve(0),
    ]);

    const friendIds = new Set<number>();
    friendIds.add(userId); // Include self in friend rankings
    for (const f of friendships) {
      friendIds.add(f.userId === userId ? f.friendId : f.userId);
    }

    const sortFn = (
      a: ReturnType<typeof toPublicEntry>,
      b: ReturnType<typeof toPublicEntry>
    ) => {
      switch (sortBy) {
        case "studyHours":
          return b.totalStudyMinutes - a.totalStudyMinutes;
        case "streak":
          return b.streakDays - a.streakDays;
        case "quests":
          return b.questsCompleted - a.questsCompleted;
        case "level":
        default:
          return b.level === a.level ? b.currentXP - a.currentXP : b.level - a.level;
      }
    };

    // The board shows rank and hours together, so a person is on it only if this viewer
    // may see both. Everyone keeps their own place; the settings travel with the cached entry.
    const globalLeaderboard = cachedUsers
      .filter((entry) => canViewerSeeOnLeaderboard(entry, userId, friendIds))
      .map((entry) => toPublicEntry(entry, userId))
      .sort(sortFn);

    const globalRankings = globalLeaderboard.map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));

    const globalRankById = new Map<number, number>();
    for (const entry of globalRankings) {
      globalRankById.set(entry.id, entry.rank);
    }

    // Query friend users (plus self) explicitly so friends outside the global top-N
    // never vanish from the Friends leaderboard.
    const friendIdList = Array.from(friendIds);
    const friendRows = await prisma.user.findMany({
      where: { id: { in: friendIdList } },
      select: LEADERBOARD_USER_SELECT,
    });

    const visibleFriends = friendRows
      .map(mapUserToLeaderboardEntry)
      .filter((entry) => canViewerSeeOnLeaderboard(entry, userId, friendIds))
      .map((entry) => toPublicEntry(entry, userId))
      .sort(sortFn);

    // Find current user's global rank: use the cached slice if present, otherwise fall back
    // to a targeted COUNT(*) query so users outside top-N still receive their real rank.
    const cachedSelfRank = globalRankById.get(userId) ?? 0;
    const currentUserGlobalRank =
      cachedSelfRank > 0
        ? cachedSelfRank
        : typeof getUserGlobalRank === "function"
          ? await getUserGlobalRank(userId, sortBy)
          : 0;

    const friendRankings = visibleFriends.map((entry, idx) => ({
      ...entry,
      rank: entry.id === userId ? currentUserGlobalRank : (globalRankById.get(entry.id) ?? 0),
      friendRank: idx + 1,
    }));

    return NextResponse.json(
      {
        global: globalRankings.slice(0, 50), // Top 50
        friends: friendRankings,
        currentUserRank: currentUserGlobalRank,
        totalPlayers: Math.max(cachedTotalPlayers, globalRankings.length),
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("GET rankings error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
