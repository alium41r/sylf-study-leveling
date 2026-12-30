import "server-only";
import { after } from "next/server";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { invalidateRankingsCache } from "@/lib/cache-service";
import { MAX_LIVE_STUDY_PRESENCE_SECONDS } from "@/lib/session-math";

const LEGACY_FRESH_WINDOW_MS = 180_000;
const LIVE_PRESENCE_WINDOW_MS = MAX_LIVE_STUDY_PRESENCE_SECONDS * 1000;

/**
 * Shared Prisma query config for reading an authenticated owner's study
 * sessions for today PLUS any open V2 session started earlier (so lingering
 * or glitched sessions always surface on the owner's account).
 */
export function buildOwnerTodayAndOpenSessionsQuery(
  userId: number,
  todayStart: Date,
  todayDate: string
) {
  return {
    where: {
      userId,
      OR: [
        { executionState: null, startedAt: { gte: todayStart } },
        {
          executionState: { not: null },
          executionContext: { path: ["actualCivilDate"], equals: todayDate },
        },
        { endedAt: null, executionState: { in: ["RUNNING", "PAUSED"] } },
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
      runningSince: true,
      executionContext: true,
      subject: { select: { name: true } },
    } as const,
  };
}

/**
 * Single authoritative batched query for publicly live ("Studying now") session
 * start timestamps across friends lists, home bootstrap, and study servers.
 *
 * Caps BOTH V2 (`executionState = 'RUNNING'`) and legacy rows at 12 hours
 * (`MAX_LIVE_STUDY_PRESENCE_SECONDS`) so zombie/abandoned sessions never show
 * 38+ hours to other users.
 */
export async function readPubliclyActiveSessionRows(
  userIds: number[],
  options?: {
    threeMinAgo?: Date;
    twelveHoursAgo?: Date;
    onError?: (error: unknown) => never[];
  }
): Promise<Array<{ userId: number; startedAt: Date }>> {
  if (userIds.length === 0) return [];
  const nowMs = Date.now();
  const threeMinAgo = options?.threeMinAgo ?? new Date(nowMs - LEGACY_FRESH_WINDOW_MS);
  const twelveHoursAgo = options?.twelveHoursAgo ?? new Date(nowMs - LIVE_PRESENCE_WINDOW_MS);

  const query = prisma.$queryRaw<Array<{ userId: number; startedAt: Date }>>`
    SELECT "userId", MAX("startedAt") AS "startedAt"
    FROM "StudySession"
    WHERE "userId" = ANY(${userIds}::int[])
      AND "endedAt" IS NULL
      AND (
        (
          "executionState" = 'RUNNING'
          AND "startedAt" >= ${twelveHoursAgo}
          AND COALESCE("runningSince", "startedAt") >= ${twelveHoursAgo}
        )
        OR (
          "executionState" IS NULL
          AND ("startedAt" >= ${threeMinAgo} OR ("durationSeconds" > 0 AND "startedAt" >= ${twelveHoursAgo}))
        )
      )
    GROUP BY "userId"
  `;

  return options?.onError ? query.catch(options.onError) : query;
}

/**
 * Shared post-settlement cache/tag invalidation for `/api/sessions` and
 * `/api/sessions/end`. Safe in both Next.js request lifecycles and direct tests.
 */
export function invalidateUserSessionViews(userId: number): void {
  invalidateRankingsCache();
  try {
    after(async () => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: userId },
          select: { username: true },
        });
        if (user?.username) {
          revalidateTag(`user-${user.username.toLowerCase()}`, "max");
          revalidateTag(`profile-stats-${user.username.toLowerCase()}`, "max");
        }
      } catch {
        /* Cache refresh cannot invalidate a committed settlement. */
      }
    });
  } catch {
    /* Direct route tests have no Next.js request lifecycle. */
  }
}
