import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { rateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/api-validation";
import {
  getOfficialSylfServerPayload,
  setSylfServerMembership,
} from "@/lib/social-rooms/server/sylf-official-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * POST /api/social/sylf-server/membership
 * Body: { action: "leave" | "join" }
 * Persists whether the authenticated user has opted out of (or rejoined) the official Sylf server.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const limit = await rateLimit(`sylf-server-membership:${session.userId}`, {
      limit: 15,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many membership updates. Please wait a moment." },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(limit.retryAfterSeconds),
          },
        }
      );
    }

    const bodyResult = await readJsonBody<{ action?: unknown }>(req, {
      headers: NO_STORE_HEADERS,
    });
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const action = bodyResult.data.action;
    if (action !== "leave" && action !== "join") {
      return NextResponse.json(
        { error: "Action must be 'leave' or 'join'." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    await setSylfServerMembership(session.userId, action);
    const payload = await getOfficialSylfServerPayload(
      session.userId,
      session.username
    );
    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("POST /api/social/sylf-server/membership error:", error);
    return NextResponse.json(
      { error: "Failed to update Sylf server membership" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
