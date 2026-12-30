import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth-server";
import { invalidateUserSessionViews } from "@/lib/active-study-server";
import { durableSessions } from "@/lib/planner/v2/server/sessions-web";
import { DurablePlannerError } from "@/lib/planner/v2/server/database";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

const endActiveSchema = z.object({
  sessionId: z.number().int().positive().optional(),
  focusSeconds: z.number().int().min(0).optional(),
  breakSeconds: z.number().int().min(0).optional(),
  endedAt: z.string().datetime().optional(),
  expectedOwnerId: z.number().int().positive().optional(),
});

/**
 * POST /api/sessions/end
 * Atomically ends all open StudySession rows (or a specific sessionId) owned by
 * the authenticated user. Used when leaving a focus room or stopping a running
 * or glitched study session from the global Studying bar.
 */
export async function POST(req: NextRequest) {
  try {
    const authSession = await getSession(req);
    if (!authSession) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    let rawBody: unknown = {};
    try {
      const text = await req.text();
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text);
      }
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const validation = endActiveSchema.safeParse(rawBody);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validation.error.format() },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { sessionId, focusSeconds, breakSeconds, endedAt, expectedOwnerId } = validation.data;
    if (expectedOwnerId !== undefined && expectedOwnerId !== authSession.userId) {
      return NextResponse.json(
        { error: "ACCOUNT_CHANGED", message: "Sign in to the original account to end this session." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const result = await durableSessions().endOpenSessions(authSession.userId, {
      sessionId,
      focusSeconds,
      breakSeconds,
      endedAt,
    });

    if (result.endedCount > 0) {
      invalidateUserSessionViews(authSession.userId);
    }

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof DurablePlannerError) {
      const status = error.detail.code === "INVALID_OUTPUT" ? 400 : 409;
      return NextResponse.json(
        { error: error.detail.code, message: error.detail.message, detail: error.detail },
        { status, headers: NO_STORE_HEADERS }
      );
    }
    console.error("POST /api/sessions/end error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
