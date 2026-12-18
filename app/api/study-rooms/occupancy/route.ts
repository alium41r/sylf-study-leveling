import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { getStudyRoomOccupancy } from "@/lib/study-rooms/server/room-service";
import { parseOccupancyQuery } from "@/lib/study-rooms/room-validation";
import type { StudyRoomOccupancyResponse } from "@/lib/study-rooms/contracts";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/**
 * GET /api/study-rooms/occupancy?conversationIds=1,2,3
 * GET /api/study-rooms/occupancy?serverId=<id>
 * Active rooms (and who is studying in them) for scopes the caller may see.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE });
    }

    const query = parseOccupancyQuery(req.nextUrl.searchParams);
    if (!query) {
      return NextResponse.json({ error: "Provide conversationIds or serverId", code: "INVALID_REQUEST" }, { status: 400, headers: NO_STORE });
    }

    const rooms = await getStudyRoomOccupancy(session.userId, query);
    const body: StudyRoomOccupancyResponse = { rooms };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (err) {
    console.error("study-rooms occupancy error:", err);
    return NextResponse.json({ error: "Internal server error", code: "INTERNAL_ERROR" }, { status: 500, headers: NO_STORE });
  }
}
