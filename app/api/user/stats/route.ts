import { resourcesStatusOf } from "@/lib/resources/server/access";
import { expireSessionCookie } from "@/lib/auth-session-service";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { xpForNextLevel } from "@/lib/game-engine";
import { formatScholarId } from "@/lib/scholar-id";
import { TimezoneService } from "@/lib/timezone-service";
import { getUserTimezone } from "@/lib/timezone-server";
import { getCognitiveEffects } from "@/lib/cognitive-stats";
import { storedStudySeconds, studySessionIsRunning } from "@/lib/session-math";
import { isEmailInAdminBootstrap } from "@/lib/auth-admin";
import { toCompactUserMediaUrl } from "@/lib/user-media";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      const res = NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
      expireSessionCookie(res, req);
      return res;
    }

    const primedTimezone = await getUserTimezone(session.userId);
    const now = new Date();
    const readTodaySessions = (tz: string) => {
      const todayStart = TimezoneService.getStartOfDayUTC(tz, now);
      const todayDate = TimezoneService.getUserLocalDate(tz, now);
      return prisma.studySession.findMany({
        where: {
          userId: session.userId,
          OR: [
            { executionState: null, startedAt: { gte: todayStart } },
            { executionState: { not: null }, executionContext: { path: ["actualCivilDate"], equals: todayDate } },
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
    };

    const [user, initialTodaySessions] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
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
          characterConfig: true,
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
          stats: {
            select: { endurance: true },
          },
        },
      }),
      readTodaySessions(primedTimezone),
    ]);

    if (!user) {
      const res = NextResponse.json({ error: "User not found" }, { status: 401, headers: NO_STORE_HEADERS });
      expireSessionCookie(res, req);
      return res;
    }

    // Controlled admin bootstrap fallback
    if (!user.isAdmin && user.verificationStatus === "VERIFIED" && isEmailInAdminBootstrap(user.email)) {
      await prisma.user.update({
        where: { id: user.id },
        data: { isAdmin: true },
      });
      user.isAdmin = true;
    }

    const userTimezone = user.timezone && TimezoneService.validateTimezone(user.timezone) ? user.timezone : "UTC";
    const todaySessions = userTimezone === primedTimezone
      ? initialTodaySessions
      : await readTodaySessions(userTimezone);

    let completedTodaySeconds = 0;
    let todayStudySeconds = 0;
    let activeSessionStartedAt: string | null = null;
    const activeTime = todaySessions.find(s => s.executionState === "PAUSED" || studySessionIsRunning(s));

    for (const s of todaySessions) {
      const seconds = storedStudySeconds(s);
      todayStudySeconds += seconds;
      if (s.endedAt || s.executionState === "ENDED") completedTodaySeconds += seconds;
      if (studySessionIsRunning(s) && !activeSessionStartedAt) activeSessionStartedAt = s.startedAt.toISOString();
    }
    const todayStudyMinutes = Math.floor(todayStudySeconds / 60);

    const scholarId = user.scholarId || formatScholarId(user.id);
    const xpToNextLevel = xpForNextLevel(user.level);
    const { password, stats: __stats, resourcesAccess, ...userStats } = user;
    // Only whether to show Resources; every Resources route checks again on the server (lib/resources/server/access.ts).
    const resources = resourcesStatusOf({ isAdmin: user.isAdmin, resourcesAccess });
    // Administrators see how many students are waiting, as a badge on the System Hub's Resources tile.
    const resourceRequests = user.isAdmin && resources !== "off" ? await prisma.user.count({ where: { resourcesAccess: "REQUESTED" } }) : undefined;
    const hasPassword = password !== null;

    // Endurance (Aegis): +5 effective max HP per ability tier.
    const effectiveMaxHp =
      (user.maxHp || 100) + getCognitiveEffects({ endurance: __stats?.endurance ?? undefined }).bonusMaxHp;

    return NextResponse.json(
      {
        ...userStats,
        avatarUrl: toCompactUserMediaUrl(user.id, "avatar", userStats.avatarUrl),
        bannerUrl: toCompactUserMediaUrl(user.id, "banner", userStats.bannerUrl),
        scholarId,
        xpToNextLevel,
        hasPassword,
        effectiveMaxHp,
        resources,
        resourceRequests,
        completedTodaySeconds,
        todayStudySeconds,
        todayStudyMinutes,
        activeSessionStartedAt,
        activeSessionId: activeTime?.id ?? null,
        activeSessionSubjectId: activeTime?.subjectId ?? null,
        activeSessionQuestId: activeTime?.questId ?? null,
        activeSessionStudySeconds: activeTime?.durationSeconds ?? 0,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("GET /api/user/stats error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
