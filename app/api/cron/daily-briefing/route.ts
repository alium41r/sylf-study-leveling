import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DailyBriefingService } from "@/lib/ai/daily-briefing-service";
import crypto from "crypto";

// Ensure the endpoint is dynamically executed and not statically generated
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    // 1. Cron Authentication
    const authHeader = req.headers.get("authorization");
    // S4: fail closed — no fallback cron secret.
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      return NextResponse.json(
        { error: "CRON_SECRET is not configured" },
        { status: 503 }
      );
    }

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const providedSecret = authHeader.split(" ")[1];
    if (providedSecret.length !== cronSecret.length || !crypto.timingSafeEqual(Buffer.from(providedSecret), Buffer.from(cronSecret))) {
      return NextResponse.json({ error: "Invalid cron secret" }, { status: 401 });
    }

    const tzGroups = await prisma.user.groupBy({
      by: ["timezone"],
      where: { hasCompletedOnboarding: true },
    });

    const activeTimezones = tzGroups.map((g) => g.timezone).filter((tz) => {
      let safeTz = tz;
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: safeTz });
      } catch {
        safeTz = "UTC"; // Safely fallback if user timezone is invalid
      }

      try {
        const formatter = new Intl.DateTimeFormat("en-US", { timeZone: safeTz, hour: "numeric", hour12: false });
        const hour = parseInt(formatter.format(new Date()), 10);
        return hour === 6;
      } catch {
        return false;
      }
    });

    if (activeTimezones.length === 0) {
      return NextResponse.json({ message: "No active timezones in the 06:00 window." });
    }

    // 3. Fetch a bounded batch of eligible users
    // We only process users seen in the last 7 days who do not already have a
    // completed or actively-running briefing log for today.
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);

    const parsedBatch = parseInt(process.env.BRIEFING_BATCH_SIZE || "50", 10);
    const BATCH_SIZE = Number.isFinite(parsedBatch) && parsedBatch > 0 ? parsedBatch : 50;
    const parsedConcurrency = parseInt(process.env.BRIEFING_CONCURRENCY || "5", 10);
    const CONCURRENCY_LIMIT = Number.isFinite(parsedConcurrency) && parsedConcurrency > 0 ? parsedConcurrency : 5;

    // Group active timezones by their local dateKey so a timezone already on
    // tomorrow's date (e.g. UTC+13/+14) is never matched against yesterday's
    // completed log from another timezone in the same batch.
    const timezonesByDateKey = new Map<string, string[]>();
    for (const tz of activeTimezones) {
      let safeTz = tz;
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: safeTz });
      } catch {
        safeTz = "UTC";
      }
      let dateKey: string;
      try {
        dateKey = new Intl.DateTimeFormat("en-CA", {
          timeZone: safeTz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(now);
      } catch {
        dateKey = new Intl.DateTimeFormat("en-CA", {
          timeZone: "UTC",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(now);
      }
      const bucket = timezonesByDateKey.get(dateKey) ?? [];
      bucket.push(tz);
      timezonesByDateKey.set(dateKey, bucket);
    }

    const perDateExclusions: Prisma.UserWhereInput[] = Array.from(
      timezonesByDateKey.entries()
    ).map(([dateKey, tzs]) => ({
      timezone: { in: tzs },
      dailyBriefings: {
        some: {
          dateKey,
          OR: [
            { status: "COMPLETED" as const },
            { status: "PENDING" as const, updatedAt: { gte: tenMinutesAgo } },
          ],
        },
      },
    }));

    const eligibleUsers = await prisma.user.findMany({
      where: {
        timezone: { in: activeTimezones },
        hasCompletedOnboarding: true,
        lastSeenAt: { gte: sevenDaysAgo },
        NOT:
          perDateExclusions.length === 1
            ? perDateExclusions[0]
            : { OR: perDateExclusions },
      },
      orderBy: [{ id: "asc" }],
      select: { id: true, timezone: true },
      take: BATCH_SIZE, // Configurable bounded batch
    });

    if (eligibleUsers.length === 0) {
      return NextResponse.json({ message: "No eligible users require a briefing right now." });
    }

    let processedCount = 0;
    const running = new Set<Promise<void>>();

    for (const user of eligibleUsers) {
      let safeTz = user.timezone;
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: safeTz });
      } catch {
        safeTz = "UTC";
      }

      // Compute local dateKey
      let dateKey: string;
      try {
        const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: safeTz, year: "numeric", month: "2-digit", day: "2-digit" });
        dateKey = formatter.format(now);
      } catch {
        console.error("[DailyBriefing Cron] date formatting unavailable");
        continue;
      }

      // Try to claim the slot atomically
      let claimed = false;

      // First, try to update a FAILED or stale PENDING claim
      const updateResult = await prisma.dailyBriefingLog.updateMany({
        where: {
          userId: user.id,
          dateKey,
          OR: [
            { status: "FAILED" },
            { status: "PENDING", updatedAt: { lt: tenMinutesAgo } }
          ],
        },
        data: {
          status: "PENDING",
        },
      });

      if (updateResult.count > 0) {
        claimed = true;
      } else {
        // Try to create a new PENDING claim
        try {
          await prisma.dailyBriefingLog.create({
            data: {
              userId: user.id,
              dateKey,
              status: "PENDING",
            },
          });
          claimed = true;
        } catch {
          // Unique constraint violation means it's already PENDING or COMPLETED
          claimed = false;
        }
      }

      if (!claimed) continue; // Skip if we didn't claim the slot

      // Process the generation in the background pool — isolate per-user failures
      // so one thrown exception never leaves a log stuck in PENDING or aborts the batch.
      const task = async () => {
        try {
          const result = await DailyBriefingService.generateDailyBriefing(user.id, dateKey, safeTz);

          // Update the claim status
          await prisma.dailyBriefingLog.update({
            where: {
              userId_dateKey: { userId: user.id, dateKey },
            },
            data: {
              status: result.success ? "COMPLETED" : "FAILED",
            },
          });
        } catch (err) {
          console.error(`[DailyBriefing Cron] briefing generation failed for user ${user.id}:`, err);
          await prisma.dailyBriefingLog
            .update({
              where: {
                userId_dateKey: { userId: user.id, dateKey },
              },
              data: {
                status: "FAILED",
              },
            })
            .catch(() => {});
        }
      };

      const pending = task().finally(() => { running.delete(pending); processedCount++; });
      running.add(pending);
      // Refill a free slot immediately; a slow member no longer stalls a whole batch.
      if (running.size >= CONCURRENCY_LIMIT) await Promise.race(running);
    }
    await Promise.all(running);

    return NextResponse.json({ message: `Processed ${processedCount} briefings.` });
  } catch {
    console.error("[DailyBriefing Cron] operation unavailable");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
