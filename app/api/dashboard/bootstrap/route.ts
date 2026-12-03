import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { expireSessionCookie } from "@/lib/auth-session-service";
import { readDashboardBootstrap } from "@/lib/home-bootstrap";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * GET /api/dashboard/bootstrap
 * Consolidated Web Dashboard bootstrap endpoint.
 * Authenticates once via getSession() and returns stats, weeklyQuest, quests,
 * compact friends, briefing, insights, notifications + unreadCount, invites,
 * and civil today/timezone in a single parallel Wave 1 (+ optional Wave 2
 * friend study aggregates only when friendIds.length > 0).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.userId) {
      const res = NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
      expireSessionCookie(res, req);
      return res;
    }

    const payload = await readDashboardBootstrap(session.userId);
    if (!payload) {
      const res = NextResponse.json({ error: "User not found" }, { status: 401, headers: NO_STORE_HEADERS });
      expireSessionCookie(res, req, session);
      return res;
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("GET /api/dashboard/bootstrap error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
