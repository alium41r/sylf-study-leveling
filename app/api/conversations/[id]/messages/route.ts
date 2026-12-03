import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { messageRefusal, MESSAGES_PER_MINUTE } from "@/lib/message-limits";
import { rateLimit } from "@/lib/rate-limit";
import { areAnyUsersBlocked } from "@/lib/block-service";
import { toCompactUserMediaUrl } from "@/lib/user-media";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

function parseStrictPositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

const SENDER_SELECT = {
  id: true,
  name: true,
  username: true,
  hunterRank: true,
  level: true,
  avatarUrl: true,
  activeAvatar: true,
  activeTitle: true,
} as const;

/**
 * GET /api/conversations/[id]/messages?after=<messageId>
 * Lightweight incremental fetch — returns only messages newer than
 * `after`. Used by live polling so receiving is near-instant and cheap.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const { id } = await params;
    const conversationId = parseStrictPositiveInt(id);
    if (conversationId === null) {
      return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const userId = session.userId;

    const afterParam = req.nextUrl.searchParams.get("after");
    if (!afterParam || !/^\d+$/.test(afterParam)) {
      return NextResponse.json({ error: "Invalid 'after' parameter" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const afterId = Number(afterParam);
    if (!Number.isSafeInteger(afterId)) {
      return NextResponse.json({ error: "Invalid 'after' parameter" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const participant = await prisma.conversationParticipant.findUnique({
      where: { userId_conversationId: { userId, conversationId } },
    });
    if (!participant) {
      return NextResponse.json({ error: "Not a participant" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const messages = (
      await prisma.message.findMany({
        where: { conversationId, id: { gt: afterId } },
        include: { sender: { select: SENDER_SELECT } },
        orderBy: { id: "asc" },
        // Oldest first, so a poller that gets a full page simply asks again from its last id.
        take: 200,
      })
    ).map((m) => ({
      ...m,
      sender: m.sender
        ? {
            ...m.sender,
            avatarUrl: toCompactUserMediaUrl(m.sender.id, "avatar", m.sender.avatarUrl),
          }
        : m.sender,
    }));

    return NextResponse.json({ messages }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET messages error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * POST /api/conversations/[id]/messages
 * Send a message in a conversation.
 * Body: { content: string }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const { id } = await params;
    const conversationId = parseStrictPositiveInt(id);
    if (conversationId === null) {
      return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const userId = session.userId;
    const body = await req.json();

    const refusal = messageRefusal(body.content);
    if (refusal) return NextResponse.json({ error: refusal }, { status: 400 });

    const limit = await rateLimit(`messages:${userId}`, { limit: MESSAGES_PER_MINUTE, windowMs: 60_000 });
    if (!limit.allowed) {
      return NextResponse.json({ error: "You're sending messages quickly. Wait a moment." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    }

    // Verify user is a participant
    const participant = await prisma.conversationParticipant.findUnique({
      where: { userId_conversationId: { userId, conversationId } },
    });
    if (!participant) {
      return NextResponse.json({ error: "Not a participant" }, { status: 403 });
    }

    // S3 block enforcement: a blocked participant (either direction) cannot
    // send into a shared conversation — even if a stale membership row exists.
    // Batched into a single query instead of an N+1 loop across group members.
    const otherParticipants = await prisma.conversationParticipant.findMany({
      where: { conversationId, userId: { not: userId } },
      select: { userId: true },
    });
    if (
      otherParticipants.length > 0 &&
      (await areAnyUsersBlocked(
        userId,
        otherParticipants.map((p) => p.userId),
        { failClosed: true }
      ))
    ) {
      return NextResponse.json(
        { error: "You cannot message this conversation." },
        { status: 403 }
      );
    }

    const [message] = await prisma.$transaction([
      prisma.message.create({
        data: {
          conversationId,
          senderId: userId,
          content: body.content.trim(),
        },
        include: {
          sender: {
            select: SENDER_SELECT,
          },
        },
      }),
      prisma.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      }),
      // Auto-mark as read for the sender
      prisma.conversationParticipant.update({
        where: { userId_conversationId: { userId, conversationId } },
        data: { lastReadAt: new Date() },
      }),
    ]);

    // Chat messages deliberately do NOT create notification entries —
    // the notifications inbox is reserved for important events only
    // (level-ups, quest completions, friend requests, group adds, ...).

    const compactMessage = {
      ...message,
      sender: message.sender
        ? {
            ...message.sender,
            avatarUrl: toCompactUserMediaUrl(message.sender.id, "avatar", message.sender.avatarUrl),
          }
        : message.sender,
    };

    return NextResponse.json(compactMessage, { status: 201, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("POST message error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
