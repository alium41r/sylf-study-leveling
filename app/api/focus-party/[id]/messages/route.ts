import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { listStudyRoomMessages, postStudyRoomMessage } from "@/lib/study-rooms/server/room-service";
import { parseAfterId, positiveInt } from "@/lib/study-rooms/room-validation";
import type { PostStudyRoomMessageResponse, StudyRoomMessagesResponse } from "@/lib/study-rooms/contracts";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

function parsePartyId(raw: string): number | null {
  return positiveInt(raw);
}

/**
 * GET /api/focus-party/[id]/messages?after=<messageId>
 * Room chat, oldest first: the latest page, or only messages newer than `after`. Members only.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE });
    }
    const partyId = parsePartyId((await params).id);
    if (partyId === null) {
      return NextResponse.json({ error: "Invalid party ID", code: "PARTY_NOT_FOUND" }, { status: 400, headers: NO_STORE });
    }
    const after = parseAfterId(req.nextUrl.searchParams.get("after"));
    if (after === null) {
      return NextResponse.json({ error: "Invalid 'after' parameter", code: "INVALID_REQUEST" }, { status: 400, headers: NO_STORE });
    }

    const result = await listStudyRoomMessages(session.userId, partyId, after);
    if (!result.success) {
      return NextResponse.json({ error: result.error.message, code: result.error.code }, { status: result.error.statusCode, headers: NO_STORE });
    }
    const body: StudyRoomMessagesResponse = { messages: result.data };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (err) {
    console.error("room messages GET error:", err);
    return NextResponse.json({ error: "Internal server error", code: "INTERNAL_ERROR" }, { status: 500, headers: NO_STORE });
  }
}

/**
 * POST /api/focus-party/[id]/messages  body: { content }
 * Posts a chat message to the room. Members only; rate limited.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401, headers: NO_STORE });
    }
    const partyId = parsePartyId((await params).id);
    if (partyId === null) {
      return NextResponse.json({ error: "Invalid party ID", code: "PARTY_NOT_FOUND" }, { status: 400, headers: NO_STORE });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body", code: "INVALID_REQUEST" }, { status: 400, headers: NO_STORE });
    }

    const result = await postStudyRoomMessage(session.userId, partyId, (body as { content?: unknown } | null)?.content);
    if (!result.success) {
      const headers = result.error.code === "RATE_LIMITED" ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE;
      return NextResponse.json({ error: result.error.message, code: result.error.code }, { status: result.error.statusCode, headers });
    }
    const payload: PostStudyRoomMessageResponse = { message: result.data };
    return NextResponse.json(payload, { status: 201, headers: NO_STORE });
  } catch (err) {
    console.error("room messages POST error:", err);
    return NextResponse.json({ error: "Internal server error", code: "INTERNAL_ERROR" }, { status: 500, headers: NO_STORE });
  }
}
