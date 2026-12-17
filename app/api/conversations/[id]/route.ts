import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { isClearOrSafeImageAddress } from "@/lib/image-address";
import { mayAddToConversation } from "@/lib/block-service";
import { toCompactConversationAvatarUrl, toCompactUserMediaUrl } from "@/lib/user-media";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";
import { SYLF_CHANNEL_CONVO_PREFIX } from "@/lib/social-rooms/sylf-official-server";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const MAX_GROUP_NAME_LENGTH = 100;
const MAX_ADD_MEMBERS_PER_REQUEST = 50;

/**
 * GET /api/conversations/[id]
 * Returns conversation details + messages (latest 50 by default).
 * Query: ?before=<messageId> for pagination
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

    // Parse pagination
    const beforeParam = req.nextUrl.searchParams.get("before");
    const limit = 50;

    const whereClause: { conversationId: number; id?: { lt: number } } = { conversationId };
    if (beforeParam !== null) {
      const beforeId = parseStrictPositiveInt(beforeParam);
      if (beforeId === null) {
        return NextResponse.json({ error: "Invalid 'before' parameter" }, { status: 400, headers: NO_STORE_HEADERS });
      }
      whereClause.id = { lt: beforeId };
    }

    const [participant, conversation, messages] = await Promise.all([
      prisma.conversationParticipant.findUnique({
        where: { userId_conversationId: { userId, conversationId } },
      }),
      prisma.conversation.findUnique({
        where: { id: conversationId },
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
                  activeTitle: true,
                  characterConfig: true,
                  bio: true,
                  bannerUrl: true,
                  createdAt: true,
                  lastSeenAt: true,
                },
              },
            },
          },
        },
      }),
      prisma.message.findMany({
        where: whereClause,
        include: {
          sender: {
            select: {
              id: true,
              name: true,
              username: true,
              hunterRank: true,
              level: true,
              avatarUrl: true,
              activeAvatar: true,
              activeTitle: true,
            },
          },
        },
        orderBy: { id: "desc" },
        take: limit,
      }),
    ]);

    if (!participant) {
      return NextResponse.json({ error: "Not a participant" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    if (!conversation || conversation.name?.startsWith(SYLF_CHANNEL_CONVO_PREFIX)) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    // Mark as read — only for user-initiated loads when there is an unread
    // message newer than lastReadAt. Background refreshes (?refresh=1) and
    // already-caught-up participants skip this write round-trip.
    const latestMessageAt = messages[0]?.createdAt ? new Date(messages[0].createdAt) : null;
    const needsReadReceiptUpdate =
      !participant.lastReadAt ||
      (latestMessageAt !== null && latestMessageAt > new Date(participant.lastReadAt));
    if (req.nextUrl.searchParams.get("refresh") !== "1" && needsReadReceiptUpdate) {
      await prisma.conversationParticipant.update({
        where: { userId_conversationId: { userId, conversationId } },
        data: { lastReadAt: new Date() },
      });
    }

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        name: conversation.name,
        avatarUrl: toCompactConversationAvatarUrl(conversation.id, conversation.avatarUrl),
        isGroup: conversation.isGroup,
        createdBy: conversation.createdBy,
        createdAt: conversation.createdAt,
        participants: conversation.participants.map((p) => ({
          id: p.user.id,
          name: p.user.name,
          username: p.user.username,
          hunterRank: p.user.hunterRank,
          level: p.user.level || 1,
          avatarUrl: toCompactUserMediaUrl(p.user.id, "avatar", p.user.avatarUrl),
          activeAvatar: p.user.activeAvatar || "class_scholar",
          activeFrame: p.user.activeFrame || "frame_default",
          activeTitle: p.user.activeTitle,
          characterConfig: p.user.characterConfig,
          bio: p.user.bio,
          bannerUrl: toCompactUserMediaUrl(p.user.id, "banner", p.user.bannerUrl),
          createdAt: p.user.createdAt,
          isOnline: p.user.lastSeenAt
            ? p.user.lastSeenAt >= new Date(Date.now() - 2 * 60 * 1000)
            : false,
          lastSeenAt: p.user.lastSeenAt,
        })),
      },
      messages: messages.reverse().map((m) => ({
        ...m,
        sender: m.sender
          ? {
              ...m.sender,
              avatarUrl: toCompactUserMediaUrl(m.sender.id, "avatar", m.sender.avatarUrl),
            }
          : m.sender,
      })), // Return in chronological order
      hasMore: messages.length === limit,
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET conversation error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * PATCH /api/conversations/[id]
 * Update conversation (name/avatar for groups, add/remove members).
 * Body: { name?: string, avatarUrl?: string | null, addMemberIds?: number[], removeMemberIds?: number[] }
 */
export async function PATCH(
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
    const parsedBody = await readJsonBody<{
      name?: unknown;
      avatarUrl?: unknown;
      addMemberIds?: unknown;
      removeMemberIds?: unknown;
    }>(req, { headers: NO_STORE_HEADERS });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const body = parsedBody.data;

    if (
      body.removeMemberIds !== undefined &&
      (!Array.isArray(body.removeMemberIds) ||
        !body.removeMemberIds.every((mid: unknown) => Number.isSafeInteger(mid) && (mid as number) > 0))
    ) {
      return NextResponse.json({ error: "Invalid members" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Verify user is a participant and load conversation in parallel
    const [participant, conversation] = await Promise.all([
      prisma.conversationParticipant.findUnique({
        where: { userId_conversationId: { userId, conversationId } },
      }),
      prisma.conversation.findUnique({
        where: { id: conversationId },
      }),
    ]);

    if (conversation?.name?.startsWith(SYLF_CHANNEL_CONVO_PREFIX)) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }
    if (!participant) {
      return NextResponse.json({ error: "Not a participant" }, { status: 403, headers: NO_STORE_HEADERS });
    }
    if (!conversation || !conversation.isGroup) {
      return NextResponse.json({ error: "Can only modify group conversations" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // S3: group administration is creator-only. A normal participant must not
    // rename the group, change its avatar, or add/remove members (including
    // promoting themselves), except removing only themselves to leave the group.
    const isSelfLeaveOnly =
      body.name === undefined &&
      body.avatarUrl === undefined &&
      (!Array.isArray(body.addMemberIds) || body.addMemberIds.length === 0) &&
      Array.isArray(body.removeMemberIds) &&
      body.removeMemberIds.length === 1 &&
      body.removeMemberIds[0] === userId;
    const isGroupMutation =
      body.name !== undefined ||
      body.avatarUrl !== undefined ||
      (Array.isArray(body.addMemberIds) && body.addMemberIds.length > 0) ||
      (Array.isArray(body.removeMemberIds) && body.removeMemberIds.length > 0);
    if (isGroupMutation && !isSelfLeaveOnly && conversation.createdBy !== userId) {
      return NextResponse.json(
        { error: "Only the group creator can manage this group." },
        { status: 403 }
      );
    }

    // Adding answers to the same rules as creating: see mayAddToConversation.
    let uniqueAddMemberIds: number[] = [];
    if (body.addMemberIds !== undefined) {
      if (!Array.isArray(body.addMemberIds)) {
        return NextResponse.json({ error: "Invalid members" }, { status: 400, headers: NO_STORE_HEADERS });
      }
      if (body.addMemberIds.length > MAX_ADD_MEMBERS_PER_REQUEST) {
        return NextResponse.json(
          { error: `Cannot add more than ${MAX_ADD_MEMBERS_PER_REQUEST} members at once.` },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const parsedMemberIds = body.addMemberIds.map((mid: unknown) => parseStrictPositiveInt(mid));
      if (parsedMemberIds.some((mid: number | null) => mid === null)) {
        return NextResponse.json({ error: "Invalid members" }, { status: 400, headers: NO_STORE_HEADERS });
      }
      uniqueAddMemberIds = [...new Set<number>(parsedMemberIds as number[])];
      // Bound DB pool concurrency rather than fanning out unbounded Promise.all.
      for (const memberId of uniqueAddMemberIds) {
        const isAllowed = await mayAddToConversation(userId, memberId);
        if (!isAllowed) {
          return NextResponse.json(
            { error: "You can only add friends who accept messages." },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
      }
    }

    // Atomically update conversation fields
    const updateData: { name?: string | null; avatarUrl?: string | null } = {};
    if (body.name !== undefined) {
      if (body.name !== null && typeof body.name !== "string") {
        return NextResponse.json({ error: "Group name must be a string" }, { status: 400, headers: NO_STORE_HEADERS });
      }
      const trimmedName = typeof body.name === "string" ? body.name.trim() : "";
      if (trimmedName.length > MAX_GROUP_NAME_LENGTH) {
        return NextResponse.json(
          { error: `Group name must be at most ${MAX_GROUP_NAME_LENGTH} characters` },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      updateData.name = trimmedName || null;
    }
    if (!isClearOrSafeImageAddress(body.avatarUrl)) return NextResponse.json({ error: "Use an https image address." }, { status: 400 });
    if (body.avatarUrl !== undefined) {
      const normalizedAvatar =
        typeof body.avatarUrl === "string" && body.avatarUrl.trim()
          ? body.avatarUrl.trim()
          : null;
      if (!normalizedAvatar || !normalizedAvatar.startsWith(`/api/media/conversation/${conversationId}/avatar`)) {
        updateData.avatarUrl = normalizedAvatar;
      }
    }

    let updatedConversation = conversation;
    if (Object.keys(updateData).length > 0) {
      updatedConversation = await prisma.conversation.update({
        where: { id: conversationId },
        data: updateData,
      });
    }

    // Add members (batched — no N+1 upsert/user.findUnique/systemMessage loop)
    if (uniqueAddMemberIds.length > 0) {
      const otherMemberIds = uniqueAddMemberIds.filter((memberId) => memberId !== userId);

      const [, adder] = await Promise.all([
        prisma.conversationParticipant.createMany({
          data: uniqueAddMemberIds.map((memberId) => ({ userId: memberId, conversationId })),
          skipDuplicates: true,
        }),
        otherMemberIds.length > 0
          ? prisma.user
              .findUnique({
                where: { id: userId },
                select: { name: true, username: true },
              })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      if (otherMemberIds.length > 0) {
        try {
          const adderLabel = adder?.name
            ? `${adder.name} (@${adder.username})`
            : `@${adder?.username || "Someone"}`;
          await prisma.systemMessage.createMany({
            data: otherMemberIds.map((memberId) => ({
              userId: memberId,
              type: "INFO",
              content: `[GROUP_ADDED] **${adderLabel}** added you to the group **"${conversation.name || "Study Group"}"**.`,
            })),
          });
        } catch {}
      }
    }

    // Remove members
    if (Array.isArray(body.removeMemberIds) && body.removeMemberIds.length > 0) {
      const removeIds = body.removeMemberIds as number[];
      await prisma.conversationParticipant.deleteMany({
        where: {
          conversationId,
          userId: { in: removeIds },
        },
      });
      // A-28: a group always keeps someone who can manage it. When its creator leaves, the member who has been in it longest takes over.
      if (conversation.createdBy != null && removeIds.includes(conversation.createdBy)) {
        const successor = await prisma.conversationParticipant.findFirst({
          where: { conversationId },
          orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
          select: { userId: true },
        });
        if (successor) {
          updatedConversation = await prisma.conversation.update({ where: { id: conversationId }, data: { createdBy: successor.userId } });
        }
      }
    }

    return NextResponse.json({
      success: true,
      conversation: {
        id: updatedConversation.id,
        name: updatedConversation.name,
        avatarUrl: updatedConversation.avatarUrl,
        isGroup: updatedConversation.isGroup,
      },
    }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error("PATCH conversation error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
