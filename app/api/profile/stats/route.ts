import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { xpForNextLevel } from "@/lib/game-engine";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function GET(request: Request) {
  try {
    const session = await getSession(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = session.userId;

    const [user, questsCompleted, achievementsEarned] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          totalStudyMinutes: true,
          streakDays: true,
          createdAt: true,
          level: true,
          currentXP: true,
        },
      }),
      prisma.quest.count({
        where: { userId, status: "COMPLETED" },
      }),
      prisma.userAchievement.count({
        where: { userId },
      }),
    ]);

    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404, headers: NO_STORE_HEADERS });

    const nextLevelXP = xpForNextLevel(user.level);

    return NextResponse.json({
      stats: {
        totalStudyHours: Math.floor(user.totalStudyMinutes / 60),
        questsCompleted,
        achievementsEarned,
        joinedDate: user.createdAt,
        streakDays: user.streakDays
      },
      nextUnlock: {
        currentXP: user.currentXP,
        requiredXP: nextLevelXP,
        nextLevel: user.level + 1
      }
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error("Profile Stats Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
