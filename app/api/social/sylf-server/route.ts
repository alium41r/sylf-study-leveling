import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { getOfficialSylfServerPayload } from "@/lib/social-rooms/server/sylf-official-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * GET /api/social/sylf-server
 * Returns the official Sylf community server for every user by default
 * (unless they opted to leave it), with @d4rk as Owner and everyone else as Member.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const payload = await getOfficialSylfServerPayload(
      session.userId,
      session.username
    );
    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET /api/social/sylf-server error:", error);
    return NextResponse.json(
      { error: "Failed to load Sylf server" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
