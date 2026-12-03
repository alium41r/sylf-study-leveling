import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { getWeeklyBounds, calculateWeeklyQuestReward } from "@/lib/game-engine";
import { TimezoneService } from "@/lib/timezone-service";
import { getUserTimezone } from "@/lib/timezone-server";
import { getCognitiveEffects } from "@/lib/cognitive-stats";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * GET /api/quests/weekly
 * Returns current weekly 3-hour focus quest progress, level-scaled rewards,
 * weekly streak info, and time remaining until the Sunday reset.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = session.userId;
    const now = new Date();
    const primedTimezone = await getUserTimezone(userId);
    const initialBounds = getWeeklyBounds(now, primedTimezone);

    const [user, initialWeekSessions, freezeItem] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          level: true,
          streakDays: true,
          lastActiveDate: true,
          timezone: true,
          stats: { select: { tenacity: true } },
        },
      }),
      prisma.studySession.aggregate({
        _sum: {
          durationMinutes: true,
          durationSeconds: true,
        },
        where: {
          userId,
          startedAt: {
            gte: initialBounds.weekStart,
            lte: initialBounds.weekEnd,
          },
        },
      }),
      prisma.inventoryItem.findFirst({
        where: {
          userId,
          itemKey: "STREAK_FREEZE",
        },
      }),
    ]);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const userTimezone = user.timezone && TimezoneService.validateTimezone(user.timezone) ? user.timezone : "UTC";
    const bounds = userTimezone === primedTimezone ? initialBounds : getWeeklyBounds(now, userTimezone);
    // Tenacity (Iron Will): each ability tier drops the standard 3-hour
    // weekly milestone by 5% (max −30% → 126 minutes).
    const TARGET_MINUTES = getCognitiveEffects({
      tenacity: user.stats?.tenacity ?? undefined,
    }).weeklyTargetMinutes;

    // Aggregate all focus sessions in the current week (only re-query if DB timezone differed from primed)
    const weekSessions = userTimezone === primedTimezone
      ? initialWeekSessions
      : await prisma.studySession.aggregate({
          _sum: {
            durationMinutes: true,
            durationSeconds: true,
          },
          where: {
            userId,
            startedAt: {
              gte: bounds.weekStart,
              lte: bounds.weekEnd,
            },
          },
        });

    const progressMinutes = weekSessions._sum.durationMinutes || 0;
    const progressSeconds = weekSessions._sum.durationSeconds || (progressMinutes * 60);
    const isCompleted = progressMinutes >= TARGET_MINUTES;
    const percentComplete = Math.min(100, Math.round((progressMinutes / TARGET_MINUTES) * 100));

    // Calculate level-scaled rewards
    const rewards = calculateWeeklyQuestReward(user.level);

    return NextResponse.json({
      targetMinutes: TARGET_MINUTES,
      targetSeconds: TARGET_MINUTES * 60,
      progressMinutes,
      progressSeconds,
      percentComplete,
      isCompleted,
      weekKey: bounds.weekKey,
      weekStart: bounds.weekStart.toISOString(),
      weekEnd: bounds.weekEnd.toISOString(),
      timeRemainingMs: bounds.timeRemainingMs,
      daysRemaining: bounds.daysRemaining,
      xpReward: rewards.xpReward,
      sylphReward: rewards.sylphReward,
      streakWeeks: user.streakDays,
      hasStreakFreeze: (freezeItem?.quantity || 0) > 0,
      freezeCount: freezeItem?.quantity || 0,
    }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET /api/quests/weekly error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
