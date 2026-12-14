import { executionTransaction } from "@/lib/execution-coordination";
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { DIFFICULTY_CONFIG } from "@/lib/difficulty-engine";
import { TimezoneService } from "@/lib/timezone-service";
import { repairBeforeDeadline, studioOwnedQuests } from "@/lib/planner/studio/events";

export async function GET(req: NextRequest) {
  try {
    // S4: fail closed + constant-time comparison.
    const authHeader = req.headers.get("authorization") || "";
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const provided = authHeader.split(" ")[1] || "";
    const a = Buffer.from(provided);
    const b = Buffer.from(cronSecret);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Quests that are still open and dated before the latest calendar day anywhere on Earth, which is the most any timezone can be ahead by.
    // Only what the filter needs is read here, in a bounded batch. The next run takes up whatever this one leaves.
    const latestDate = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const pendingQuests = await prisma.quest.findMany({
      where: {
        status: { in: ["PENDING", "ACTIVE", "IN_PROGRESS"] },
        scheduledFor: { not: "", lt: latestDate },
      },
      orderBy: { scheduledFor: "asc" },
      take: 2000,
      select: { id: true, userId: true, scheduledFor: true, user: { select: { timezone: true } } },
    });

    // Filter quests that are overdue in the user's specific local timezone
    const overdueQuests = pendingQuests.filter((quest) => {
      if (!quest.scheduledFor) return false;
      const userTimezone = quest.user.timezone || "UTC";
      const userLocalDate = TimezoneService.getUserLocalDate(userTimezone);
      return quest.scheduledFor < userLocalDate;
    });

    // Planning Studio quests get one repair first: missed work moves inside the student's slack before anything is failed. The transaction below
    // re-reads each quest, so a quest the repair moved to today or later is skipped.
    const studio = await studioOwnedQuests(overdueQuests.map((q) => q.id));
    const studioUserIds = new Set(studio.values());

    // Group overdue quests by user so each user's quests run under a single
    // executionTransaction, and process users in bounded concurrent chunks to
    // respect the production PG pool size while avoiding sequential timeouts.
    const questsByUser = new Map<number, typeof overdueQuests>();
    for (const snapshot of overdueQuests) {
      const list = questsByUser.get(snapshot.userId);
      if (list) {
        list.push(snapshot);
      } else {
        questsByUser.set(snapshot.userId, [snapshot]);
      }
    }

    const USER_CHUNK_CONCURRENCY = 4;
    const userEntries = Array.from(questsByUser.entries());
    let processed = 0;

    for (let i = 0; i < userEntries.length; i += USER_CHUNK_CONCURRENCY) {
      const chunk = userEntries.slice(i, i + USER_CHUNK_CONCURRENCY);
      const counts = await Promise.all(
        chunk.map(async ([userId, userSnapshots]) => {
          if (studioUserIds.has(userId)) {
            await repairBeforeDeadline(userId);
          }

          return executionTransaction(userId, async (tx) => {
            // Re-read execution and HP after the shared user lock; snapshots above
            // select candidates, never determine a penalty or overwrite fresh HP.
            await tx.$queryRaw`SELECT id FROM "StudySession" WHERE "userId"=${userId} ORDER BY id FOR UPDATE`;

            let userProcessed = 0;
            let currentHp: number | null = null;
            let hpDirty = false;

            for (const snapshot of userSnapshots) {
              await tx.$queryRaw`SELECT id FROM "Quest" WHERE id=${snapshot.id} AND "userId"=${userId} FOR UPDATE`;
              const quest = await tx.quest.findFirst({
                where: { id: snapshot.id, userId },
                include: { user: true },
              });
              if (
                !quest ||
                !quest.scheduledFor ||
                !["PENDING", "ACTIVE", "IN_PROGRESS"].includes(quest.status) ||
                quest.scheduledFor >= TimezoneService.getUserLocalDate(quest.user.timezone || "UTC")
              ) {
                continue;
              }
              if (quest.plannedMinutes !== null) {
                const running = await tx.studySession.findFirst({
                  where: {
                    questId: quest.id,
                    endedAt: null,
                    OR: [{ executionState: "RUNNING" }, { executionState: null }],
                  },
                  select: { id: true },
                });
                if (running || quest.remainingDisposition !== "OPEN") continue;
                await tx.$queryRaw`SELECT set_config('sylf.planner_v2_execution_quest',${String(quest.id)},true)`;
              }
              const user = quest.user;
              if (currentHp === null) {
                currentHp = user.hp;
              }
              let penalty: number = DIFFICULTY_CONFIG[quest.difficulty].hpPenalty;
              if (quest.isGateKeyApplied) penalty *= 3;
              if (quest.isKamishWardActive || user.enableHpPenalty === false) penalty = 0;
              currentHp = Math.max(0, currentHp - penalty);
              hpDirty = true;

              await tx.quest.update({
                where: { id: quest.id },
                data: {
                  status: "FAILED",
                  ...(quest.plannedMinutes !== null ? { executionVersion: { increment: 1 } } : {}),
                },
              });
              if (penalty > 0) {
                await tx.hpLedger.create({
                  data: { userId: user.id, amount: -penalty, source: "QUEST_FAILED_LATE" },
                });
              }
              const shieldText = quest.isKamishWardActive
                ? `\n\nKamish's Ward intercepted all damage.`
                : `\n\nPenalty: -${penalty} HP`;
              await tx.systemMessage.create({
                data: {
                  userId: user.id,
                  content: `**Quest Failed (Overdue)**\n\n"${quest.title}" was not completed by its deadline of ${quest.scheduledFor}.${shieldText}`,
                  type: "WARNING",
                },
              });
              userProcessed += 1;
            }

            if (hpDirty && currentHp !== null) {
              await tx.user.update({ where: { id: userId }, data: { hp: currentHp } });
            }

            return userProcessed;
          });
        })
      );

      for (const count of counts) {
        processed += count;
      }
    }

    return NextResponse.json({ processed }, { status: 200 });
  } catch (error) {
    console.error("Cron check-deadlines error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
