import { prisma } from "./prisma";
import type { Prisma } from "@prisma/client";
import { type AchievementFacts } from "./achievement-progress";

interface AchievementFactsRow {
  userExists: boolean;
  totalStudyMinutes: number;
  totalStudySeconds: number;
  streakDays: number;
  level: number;
  quests: number;
  friends: number;
  sessions: number;
  subjects: number;
  plans: number;
  partySessions: number;
  backgrounds: number;
  items: number;
  sylphSpentNeg: number | string | bigint;
}

// GET and redemption use the same facts and predicates. Database errors must fail
// the request rather than silently presenting earned milestones as zero progress.
export async function readAchievementFacts(
  userId: number, client: Prisma.TransactionClient = prisma
): Promise<AchievementFacts | null> {
  // Fast single-round-trip SQL aggregation on PostgreSQL (1 query instead of
  // 10 queries across 2 sequential waves and transferring all Friendship rows).
  if (typeof client.$queryRaw === "function") {
    const rows = await client.$queryRaw<AchievementFactsRow[]>`
      SELECT
        (u.id IS NOT NULL) AS "userExists",
        COALESCE(u."totalStudyMinutes", 0)::int AS "totalStudyMinutes",
        COALESCE(u."totalStudySeconds", 0)::int AS "totalStudySeconds",
        COALESCE(u."streakDays", 0)::int AS "streakDays",
        COALESCE(u."level", 1)::int AS "level",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "Quest"
          WHERE "userId" = ${userId} AND "status" = 'COMPLETED'
        ) ELSE 0 END AS "quests",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(DISTINCT CASE WHEN "userId" = ${userId} THEN "friendId" ELSE "userId" END)::int
          FROM "Friendship"
          WHERE ("userId" = ${userId} AND "friendId" <> ${userId})
             OR ("friendId" = ${userId} AND "userId" <> ${userId})
        ) ELSE 0 END AS "friends",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "StudySession"
          WHERE "userId" = ${userId}
            AND "endedAt" IS NOT NULL
            AND ("durationSeconds" >= 60 OR "durationMinutes" >= 1)
        ) ELSE 0 END AS "sessions",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "Subject"
          WHERE "userId" = ${userId}
        ) ELSE 0 END AS "subjects",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "PlannerPlan"
          WHERE "userId" = ${userId} AND "activeRevisionId" IS NOT NULL
        ) ELSE 0 END AS "plans",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "FocusSessionMember" fsm
          LEFT JOIN "FocusSession" fs ON fs.id = fsm."sessionId"
          WHERE fsm."userId" = ${userId}
            AND fsm."accumulatedSeconds" >= 60
            AND (fsm."leftAt" IS NOT NULL OR fs."endedAt" IS NOT NULL)
        ) ELSE 0 END AS "partySessions",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "UserFocusBackground"
          WHERE "userId" = ${userId}
        ) ELSE 0 END AS "backgrounds",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COUNT(*)::int FROM "UserInventory"
          WHERE "userId" = ${userId} AND "quantity" > 0
        ) + (
          -- Anything bought in Sylf World to keep counts once: not materials (no "own:" key) and not side quests.
          EXISTS (SELECT 1 FROM "WorldReceipt" WHERE "userId" = ${userId} AND "key" LIKE 'own:%' AND "key" NOT LIKE 'own:quest:%')
        )::int ELSE 0 END AS "items",
        CASE WHEN u.id IS NOT NULL THEN (
          SELECT COALESCE(SUM("amount"), 0)::bigint FROM "SylphLedger"
          WHERE "userId" = ${userId} AND "amount" < 0
        ) ELSE 0 END AS "sylphSpentNeg"
      FROM (SELECT 1) AS _probe
      LEFT JOIN "User" u ON u.id = ${userId}
    `;

    if (Array.isArray(rows) && rows.length === 1 && typeof rows[0]?.userExists === "boolean") {
      const row = rows[0];
      if (!row.userExists) return null;
      return {
        studyMinutes: Math.max(
          Number(row.totalStudyMinutes) || 0,
          Math.floor((Number(row.totalStudySeconds) || 0) / 60)
        ),
        streakWeeks: Number(row.streakDays) || 0,
        level: Math.max(1, Number(row.level) || 1),
        friends: Number(row.friends) || 0,
        quests: Number(row.quests) || 0,
        sessions: Number(row.sessions) || 0,
        subjects: Number(row.subjects) || 0,
        plans: Number(row.plans) || 0,
        partySessions: Number(row.partySessions) || 0,
        backgrounds: Number(row.backgrounds) || 0,
        items: Number(row.items) || 0,
        sylphSpent: Math.abs(Number(row.sylphSpentNeg) || 0),
      };
    }
  }

  // Fallback for mocked Prisma clients in unit tests (still 1 parallel wave).
  const [
    user,
    quests,
    friends,
    sessions,
    subjects,
    plans,
    partySessions,
    backgrounds,
    items,
    ledger,
    worldItem,
  ] = await Promise.all([
    client.user.findUnique({
      where: { id: userId },
      select: {
        totalStudyMinutes: true,
        totalStudySeconds: true,
        streakDays: true,
        level: true,
      },
    }),
    client.quest.count({ where: { userId, status: "COMPLETED" } }),
    client.friendship.findMany({
      where: { OR: [{ userId }, { friendId: userId }] },
      select: { userId: true, friendId: true },
    }),
    client.studySession.count({
      where: {
        userId,
        endedAt: { not: null },
        OR: [{ durationSeconds: { gte: 60 } }, { durationMinutes: { gte: 1 } }],
      },
    }),
    client.subject.count({ where: { userId } }),
    client.plannerPlan.count({
      where: { userId, activeRevisionId: { not: null } },
    }),
    client.focusSessionMember.count({
      where: {
        userId,
        accumulatedSeconds: { gte: 60 },
        OR: [
          { leftAt: { not: null } },
          { session: { endedAt: { not: null } } },
        ],
      },
    }),
    client.userFocusBackground.count({ where: { userId } }),
    client.userInventory.count({ where: { userId, quantity: { gt: 0 } } }),
    client.sylphLedger.aggregate({
      where: { userId, amount: { lt: 0 } },
      _sum: { amount: true },
    }),
    client.worldReceipt.findFirst({ where: { userId, key: { startsWith: "own:" }, NOT: { key: { startsWith: "own:quest:" } } }, select: { id: true } }),
  ]);
  if (!user) return null;
  return {
    studyMinutes: Math.max(
      user.totalStudyMinutes || 0,
      Math.floor((user.totalStudySeconds || 0) / 60)
    ),
    streakWeeks: user.streakDays || 0,
    level: Math.max(1, user.level || 1),
    friends: new Set(
      friends
        .map((friend) =>
          friend.userId === userId ? friend.friendId : friend.userId
        )
        .filter((id) => id !== userId)
    ).size,
    quests,
    sessions,
    subjects,
    plans,
    partySessions,
    backgrounds,
    items: items + (worldItem ? 1 : 0),
    sylphSpent: Math.abs(ledger._sum.amount || 0),
  };
}
