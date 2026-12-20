import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { isClearOrSafeImageAddress } from "@/lib/image-address";
import { rateLimit } from "@/lib/rate-limit";
import { areUsersBlocked, mayAddToConversation } from "@/lib/block-service";
import { toCompactConversationAvatarUrl, toCompactUserMediaUrl } from "@/lib/user-media";
import { SYLF_CHANNEL_CONVO_PREFIX } from "@/lib/social-rooms/sylf-official-server";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * GET /api/conversations
 * Returns all conversations the user participates in, with last message preview and unread count.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = session.userId;
    const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000);

    const participantRecords = await prisma.conversationParticipant.findMany({
      where: {
        userId,
        conversation: {
          OR: [
            { name: null },
            {
              NOT: {
                name: { startsWith: SYLF_CHANNEL_CONVO_PREFIX },
              },
            },
          ],
        },
      },
      include: {
        conversation: {
          include: {
            participants: {
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    username: true,
                    hunterRank: true,
                    level: true,
                    avatarUrl: true,
                    activeAvatar: true,
                    activeFrame: true,
                    characterConfig: true,
                    lastSeenAt: true,
                  },
                },
              },
            },
            messages: {
              orderBy: { createdAt: "desc" },
              take: 1,
              include: {
                sender: { select: { id: true, name: true, username: true } },
              },
            },
          },
        },
      },
    });

    const conversations = participantRecords.map((pr) => {
      const conv = pr.conversation;
      const lastMessage = conv.messages[0] || null;

      // Count unread messages (messages after user's lastReadAt)
      // We'll do a simple approach: if lastMessage exists and is after lastReadAt
      const hasUnread = lastMessage
        ? lastMessage.createdAt > pr.lastReadAt && lastMessage.senderId !== userId
        : false;

      // For DMs, use the other person's name
      let displayName = conv.name;
      if (!conv.isGroup) {
        const otherParticipant = conv.participants.find((p) => p.userId !== userId);
        displayName = otherParticipant?.user.name || otherParticipant?.user.username || "Unknown";
      }

      return {
        id: conv.id,
        name: displayName,
        avatarUrl: toCompactConversationAvatarUrl(conv.id, conv.avatarUrl),
        isGroup: conv.isGroup,
        participants: conv.participants.map((p) => ({
          id: p.user.id,
          name: p.user.name,
          username: p.user.username,
          hunterRank: p.user.hunterRank,
          level: p.user.level || 1,
          avatarUrl: toCompactUserMediaUrl(p.user.id, "avatar", p.user.avatarUrl),
          activeAvatar: p.user.activeAvatar || "class_scholar",
          activeFrame: p.user.activeFrame || "frame_default",
          characterConfig: p.user.characterConfig ?? null,
          isOnline: p.user.lastSeenAt ? p.user.lastSeenAt >= twoMinAgo : false,
        })),
        lastMessage: lastMessage
          ? {
              content: lastMessage.content,
              senderName: lastMessage.sender.name || lastMessage.sender.username,
              senderId: lastMessage.senderId,
              createdAt: lastMessage.createdAt,
            }
          : null,
        hasUnread,
        updatedAt: conv.updatedAt,
      };
    });

    // Sort by most recent activity
    conversations.sort((a, b) => {
      const aTime = a.lastMessage?.createdAt || a.updatedAt;
      const bTime = b.lastMessage?.createdAt || b.updatedAt;
      return new Date(bTime).getTime() - new Date(aTime).getTime();
    });

    return NextResponse.json(conversations, {
      headers: NO_STORE_HEADERS,
    });
  } catch (error) {
    console.error("GET conversations error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * POST /api/conversations
 * Create a new conversation.
 * Body: { participantIds: number[], name?: string, isGroup?: boolean }
 * For DMs, if one already exists between the two users, return it.
 */
const MAX_PARTICIPANTS = 64;

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.userId;
    const body = await req.json();
    const { participantIds, name, isGroup, avatarUrl } = body;

    if (!isClearOrSafeImageAddress(avatarUrl)) return NextResponse.json({ error: "Use an https image address." }, { status: 400 });
    const limit = await rateLimit(`conversations:${userId}`, { limit: 10, windowMs: 60_000 });
    if (!limit.allowed) return NextResponse.json({ error: "Too many new conversations. Wait a moment." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });

    if (!participantIds || !Array.isArray(participantIds) || participantIds.length === 0) {
      return NextResponse.json({ error: "At least one participant is required" }, { status: 400 });
    }
    if (participantIds.length > MAX_PARTICIPANTS || !participantIds.every((id: unknown) => Number.isSafeInteger(id) && (id as number) > 0)) {
      return NextResponse.json({ error: "Invalid participants" }, { status: 400 });
    }

    // Always include the creator
    const allParticipants: number[] = [...new Set<number>([userId, ...participantIds])];

    // For DMs (2 people, not group), check if conversation already exists
    if (!isGroup && allParticipants.length === 2) {
      const otherId = allParticipants.find((id) => id !== userId)!;

      if (await areUsersBlocked(userId, otherId, { failClosed: true })) {
        return NextResponse.json({ error: "Cannot start conversation with this user" }, { status: 403 });
      }

      // S3: enforce the recipient's allowDirectMessages privacy setting.
      const targetPrivacy = await prisma.userPrivacy.findUnique({
        where: { userId: otherId },
        select: { allowDirectMessages: true },
      });
      const dmPolicy = targetPrivacy?.allowDirectMessages ?? "FRIENDS";
      if (dmPolicy === "PRIVATE") {
        return NextResponse.json(
          { error: "This user has disabled direct messages." },
          { status: 403 }
        );
      }
      if (dmPolicy === "FRIENDS") {
        const friendship = await prisma.friendship.findFirst({
          where: {
            OR: [
              { userId, friendId: otherId },
              { userId: otherId, friendId: userId },
            ],
          },
        });
        if (!friendship) {
          return NextResponse.json(
            { error: "This user only accepts messages from friends." },
            { status: 403 }
          );
        }
      }

      const existingDM = await prisma.conversation.findFirst({
        where: {
          isGroup: false,
          AND: [
            { participants: { some: { userId } } },
            { participants: { some: { userId: otherId } } },
            {
              participants: {
                every: {
                  userId: { in: [userId, otherId] },
                },
              },
            },
          ],
        },
        include: {
          participants: true,
        },
      });

      // Verify it's exactly 2 participants
      if (existingDM && existingDM.participants.length === 2) {
        return NextResponse.json({ id: existingDM.id, existing: true });
      }
    }

    // A group reaches people as a direct message does, so it passes the same rules.
    // Otherwise `isGroup: true` walks around blocks and allowDirectMessages for any user id.
    if (isGroup || allParticipants.length > 2) {
      const allowed = await Promise.all(allParticipants.map((id) => mayAddToConversation(userId, id)));
      if (allowed.includes(false)) {
        return NextResponse.json({ error: "You can only add friends who accept messages." }, { status: 403 });
      }
    }

    // Create the conversation
    const conversation = await prisma.conversation.create({
      data: {
        name: isGroup ? name || "Group Chat" : null,
        avatarUrl: isGroup ? (avatarUrl ? (typeof avatarUrl === "string" ? avatarUrl.trim() : avatarUrl) : null) : null,
        isGroup: !!isGroup,
        createdBy: userId,
        participants: {
          create: allParticipants.map((id) => ({ userId: id })),
        },
      },
    });

    return NextResponse.json({ id: conversation.id }, { status: 201 });
  } catch (error) {
    console.error("POST conversation error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
