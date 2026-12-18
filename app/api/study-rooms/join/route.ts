import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { rateLimit } from "@/lib/rate-limit";
import { joinScopedStudyRoom } from "@/lib/study-rooms/server/room-service";
import { parseStudyRoomScope } from "@/lib/study-rooms/room-validation";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/**
 * POST /api/study-rooms/join  body: { scope: StudyRoomScope }
 * Finds or creates the study room for a DM, group or server channel and joins it,
 * leaving any room the caller was already in.
 */
export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE });
  }

  const limit = await rateLimit(`study-room-join:${session.userId}`, { limit: 30, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "You're joining rooms too quickly. Please wait a moment.", code: "RATE_LIMITED" },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400, headers: NO_STORE });
  }

  const scope = parseStudyRoomScope((body as { scope?: unknown } | null)?.scope);
  if (!scope) {
    return NextResponse.json({ error: "Invalid study room scope", code: "INVALID_REQUEST" }, { status: 400, headers: NO_STORE });
  }

  const result = await joinScopedStudyRoom(session.userId, scope);
  if (!result.success) {
    return NextResponse.json(
      { error: result.error.message, code: result.error.code },
      { status: result.error.statusCode, headers: NO_STORE }
    );
  }
  return NextResponse.json(result.data, { headers: NO_STORE });
}
