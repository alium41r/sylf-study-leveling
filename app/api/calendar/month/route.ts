import { NextRequest, NextResponse, after } from "next/server";
import { getSession } from "@/lib/auth-server";
import { isNativeSession } from "@/lib/auth";
import { StudyScheduleService } from "@/lib/study-schedule-service";
import { HpPenaltyService } from "@/lib/hp-penalty-service";
import { TimezoneService } from "@/lib/timezone-service";
import { getUserTimezone } from "@/lib/timezone-server";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const reconciledDayByUser = new Map<number, string>();

function markReconciledToday(userId: number, today: string): boolean {
  if (reconciledDayByUser.get(userId) === today) return false;
  if (reconciledDayByUser.size >= 5000) reconciledDayByUser.clear();
  reconciledDayByUser.set(userId, today);
  return true;
}

/**
 * GET /api/calendar/month?year=YYYY&month=M
 * Returns the calendar month grid with enriched day statistics, targets, rest days,
 * and subject/quest breakdowns.
 * Schedules HP penalty reconciliation non-blockingly via after() at most once per local day.
 */
export async function GET(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;
    const { searchParams } = new URL(req.url);

    const now = new Date();
    let year = parseInt(searchParams.get("year") || "", 10);
    let month = parseInt(searchParams.get("month") || "", 10);

    if (isNaN(year) || year < 2000 || year > 2100) {
      year = now.getFullYear();
    }

    // Accept 0-11 or 1-12. If month is 1-12 from some clients, or 0-11:
    // Normalize to 0-indexed month (0 = Jan, 11 = Dec)
    if (isNaN(month) || month < 0 || month > 11) {
      month = now.getMonth();
    }

    // Fetch enriched calendar month data immediately without blocking on HP reconciliation.
    const [timezone, monthData] = await Promise.all([
      getUserTimezone(userId),
      StudyScheduleService.getMonthCalendarData(userId, year, month),
    ]);

    // Trigger lazy HP penalty reconciliation non-blockingly at most once per local day.
    // Sylf Native has no HP, so reading its calendar never charges anyone.
    const todayLocal = TimezoneService.getUserLocalDate(timezone, now);
    if (!isNativeSession(payload) && markReconciledToday(userId, todayLocal)) {
      try {
        after(async () => {
          try {
            await HpPenaltyService.reconcileDailyHpPenalty(userId, timezone);
          } catch (penaltyError) {
            reconciledDayByUser.delete(userId);
            console.warn("Lazy HP penalty reconciliation blip in calendar API:", penaltyError);
          }
        });
      } catch {
        // Direct unit tests may have no Next.js request lifecycle for after().
      }
    }

    return NextResponse.json(monthData, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET /api/calendar/month error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
