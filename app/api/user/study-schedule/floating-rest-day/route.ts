import { NextRequest, NextResponse } from "next/server";
import { isPlannerConflict } from "@/lib/planner/server/mutation-guards";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { executionTransaction } from "@/lib/execution-coordination";
import {
  StudyScheduleService,
  FLOATING_REST_DAY_QUOTA,
} from "@/lib/study-schedule-service";
import { TimezoneService } from "@/lib/timezone-service";
import { addSupply, takeSupply } from "@/lib/world/server/stock";

export const dynamic = "force-dynamic";

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const toggleSchema = z.object({
  dateKey: z.string().regex(DATE_KEY_RE, "dateKey must be YYYY-MM-DD"),
  enabled: z.boolean().optional(),
});

/**
 * GET /api/user/study-schedule/floating-rest-day?dateKey=YYYY-MM-DD
 * Live toggle + weekly quota status for a single date.
 */
export async function GET(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = payload.userId as number;
    const { searchParams } = new URL(req.url);
    const dateKey = searchParams.get("dateKey") || "";

    if (!DATE_KEY_RE.test(dateKey)) {
      return NextResponse.json({ error: "Invalid dateKey. Expected YYYY-MM-DD." }, { status: 400 });
    }

    const status = await StudyScheduleService.getFloatingRestDayStatus(userId, dateKey);
    return NextResponse.json(status, { status: 200 });
  } catch (error) {
    console.error("GET floating-rest-day error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/user/study-schedule/floating-rest-day  { dateKey }
 *
 * Toggle semantics:
 *  - Existing floating rest day on `dateKey`  -> delete (toggle off) → 200
 *  - dateKey matches a FIXED rest day         -> 400 FIXED_REST_DAY (redundant)
 *  - weekly quota exhausted                   -> 400 WEEKLY_REST_DAY_LIMIT_REACHED, unless a day off from the Market is in
 *    stock: it is used up and allows one extra day that week. Removing a day from such a week, today or later, gives it back.
 *  - otherwise                               -> atomically create the record AND
 *    run the quest-shifting cascade (Workstream B) → 200 with shifted quests
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = payload.userId as number;
    const body = await req.json().catch(() => null);
    const parsed = toggleSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid data", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { dateKey, enabled } = parsed.data;
    return await executionTransaction(userId, async tx => {
      const status = await StudyScheduleService.getFloatingRestDayStatus(userId, dateKey, tx);
      // Supported clients send desired state, making transport retries harmless.
      const wanted = enabled ?? !status.isFloatingRest;
      if (!wanted) {
        const { count } = await tx.floatingRestDay.deleteMany({ where: { userId, dateKey } });
        // Only a removal that took something away gives a pass back, so a retry cannot give it twice. A day that has
        // already passed did its work, so its pass stays used.
        let passReturned = false;
        if (count && status.weekUsage > FLOATING_REST_DAY_QUOTA) {
          const user = await tx.user.findUnique({ where: { id: userId }, select: { timezone: true } });
          if (dateKey >= TimezoneService.getUserLocalDate(user?.timezone || "UTC", new Date())) {
            await addSupply(tx, userId, "good:day-off", 1);
            passReturned = true;
          }
        }
        return NextResponse.json({ action: "removed", dateKey, weekKey: status.weekKey, passes: status.passes + Number(passReturned), passReturned,
          weekUsage: Math.max(0, status.weekUsage - Number(status.isFloatingRest)), weekQuota: FLOATING_REST_DAY_QUOTA, shiftedQuests: [] });
      }
      if (status.isFloatingRest) return NextResponse.json({ action: "added", dateKey, weekKey: status.weekKey,
        weekUsage: status.weekUsage, weekQuota: FLOATING_REST_DAY_QUOTA, passes: status.passes, shiftedQuests: [] });
      if (status.isFixedRest) return NextResponse.json({ error: "FIXED_REST_DAY", message: "This day is already a fixed rest day on your weekly schedule." }, { status: 400 });
      const usesPass = status.weekUsage >= FLOATING_REST_DAY_QUOTA;
      if (usesPass && !(status.weekUsage === FLOATING_REST_DAY_QUOTA && await takeSupply(tx, userId, "good:day-off"))) {
        return NextResponse.json({ error: "WEEKLY_REST_DAY_LIMIT_REACHED",
          message: `You can only designate ${FLOATING_REST_DAY_QUOTA} floating rest day per week.` }, { status: 400 });
      }
      const record = await tx.floatingRestDay.create({ data: { userId, dateKey, weekKey: status.weekKey } });
      const shifts = await StudyScheduleService.cascadeQuestShifts(userId, dateKey, { tx });
      // V2 placements remain sealed until a reviewed apply. The availability
      // change is immediately real and makes their schedule health truthful.
      const affected = await tx.quest.findMany({ where: { userId, scheduledFor: dateKey, plannedMinutes: { not: null },
        remainingDisposition: "OPEN", status: { not: "COMPLETED" } }, select: { id: true } });
      return NextResponse.json({ action: "added", dateKey, weekKey: status.weekKey, weekUsage: status.weekUsage + 1,
        weekQuota: FLOATING_REST_DAY_QUOTA, passes: status.passes - Number(usesPass), usedPass: usesPass, restDay: record, shiftedQuests: shifts,
        plannerReviewRequired: affected.length > 0, affectedPlannerQuestIds: affected.map(quest => quest.id) });
    });
  } catch (error) {
    if (isPlannerConflict(error)) return NextResponse.json({ error: "PLANNER_REVIEW_REQUIRED" }, { status: 409 });
    console.error("POST floating-rest-day error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
