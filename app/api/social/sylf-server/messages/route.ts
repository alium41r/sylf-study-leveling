import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { rateLimit } from "@/lib/rate-limit";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";
import {
  deleteOfficialSylfMessage,
  editOfficialSylfMessage,
  postOfficialSylfMessage,
} from "@/lib/social-rooms/server/sylf-official-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const limit = await rateLimit(`sylf-server-msg:${session.userId}`, {
      limit: 30,
      windowMs: 60_000,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "You're sending messages too quickly. Please wait a moment." },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(limit.retryAfterSeconds),
          },
        }
      );
    }

    const bodyResult = await readJsonBody<{
      channelId?: unknown;
      content?: unknown;
      replyToId?: unknown;
    }>(req, { headers: NO_STORE_HEADERS });
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const { channelId, content, replyToId } = bodyResult.data;
    if (typeof channelId !== "string" || typeof content !== "string") {
      return NextResponse.json(
        { error: "channelId and content are required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const result = await postOfficialSylfMessage({
      userId: session.userId,
      username: session.username,
      channelId,
      content,
      replyToId: typeof replyToId === "string" ? replyToId : undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { message: result.message },
      { status: 201, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("POST /api/social/sylf-server/messages error:", error);
    return NextResponse.json(
      { error: "Failed to send message" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const bodyResult = await readJsonBody<{
      channelId?: unknown;
      messageId?: unknown;
      content?: unknown;
    }>(req, { headers: NO_STORE_HEADERS });
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const { channelId, messageId, content } = bodyResult.data;
    const numericId = parseStrictPositiveInt(
      typeof messageId === "number" ? String(messageId) : String(messageId ?? "")
    );
    if (typeof channelId !== "string" || numericId === null || typeof content !== "string") {
      return NextResponse.json(
        { error: "channelId, messageId, and content are required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const result = await editOfficialSylfMessage({
      userId: session.userId,
      channelId,
      messageId: numericId,
      content,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ message: result.message }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("PATCH /api/social/sylf-server/messages error:", error);
    return NextResponse.json(
      { error: "Failed to edit message" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const bodyResult = await readJsonBody<{
      channelId?: unknown;
      messageId?: unknown;
    }>(req, { headers: NO_STORE_HEADERS });
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const { channelId, messageId } = bodyResult.data;
    const numericId = parseStrictPositiveInt(
      typeof messageId === "number" ? String(messageId) : String(messageId ?? "")
    );
    if (typeof channelId !== "string" || numericId === null) {
      return NextResponse.json(
        { error: "channelId and messageId are required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const result = await deleteOfficialSylfMessage({
      userId: session.userId,
      username: session.username,
      channelId,
      messageId: numericId,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ deleted: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("DELETE /api/social/sylf-server/messages error:", error);
    return NextResponse.json(
      { error: "Failed to delete message" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
