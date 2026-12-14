import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { messageRefusal } from "@/lib/message-limits";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";
import { toCompactUserMediaUrl } from "@/lib/user-media";

/**
 * PATCH /api/conversations/[id]/messages/[messageId]
 * Edit message content (only allowed for message sender).
 * Body: { content: string }
 */
export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string; messageId: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, messageId } = await props.params;
    const conversationId = parseStrictPositiveInt(id);
    const msgId = parseStrictPositiveInt(messageId);
    if (conversationId === null || msgId === null) {
      return NextResponse.json({ error: "Invalid conversation or message ID" }, { status: 400 });
    }
    const userId = session.userId;
    const parsedBody = await readJsonBody<{ content?: unknown }>(req);
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const body = parsedBody.data;

    const refusal = messageRefusal(body.content);
    if (refusal) return NextResponse.json({ error: refusal }, { status: 400 });
    const content = (body.content as string).trim();

    // S3: current membership is required at mutation time, not just at fetch.
    const participant = await prisma.conversationParticipant.findUnique({
      where: { userId_conversationId: { userId, conversationId } },
    });
    if (!participant) {
      return NextResponse.json({ error: "Not a participant" }, { status: 403 });
    }

    // Verify message exists and belongs to conversation
    const message = await prisma.message.findUnique({
      where: { id: msgId },
    });

    if (!message || message.conversationId !== conversationId) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    // Only sender can edit their message
    if (message.senderId !== userId) {
      return NextResponse.json({ error: "Forbidden: You can only edit your own messages" }, { status: 403 });
    }

    const updatedMessage = await prisma.message.update({
      where: { id: msgId },
      data: {
        content,
      },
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
    });

    return NextResponse.json(
      {
        ...updatedMessage,
        sender: updatedMessage.sender
          ? {
              ...updatedMessage.sender,
              avatarUrl: toCompactUserMediaUrl(
                updatedMessage.sender.id,
                "avatar",
                updatedMessage.sender.avatarUrl
              ),
            }
          : updatedMessage.sender,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("PATCH message error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * DELETE /api/conversations/[id]/messages/[messageId]
 * Delete a message (allowed for sender or conversation creator).
 */
export async function DELETE(
  req: NextRequest,
  props: { params: Promise<{ id: string; messageId: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, messageId } = await props.params;
    const conversationId = parseStrictPositiveInt(id);
    const msgId = parseStrictPositiveInt(messageId);
    if (conversationId === null || msgId === null) {
      return NextResponse.json({ error: "Invalid conversation or message ID" }, { status: 400 });
    }
    const userId = session.userId;

    // S3: current membership is required at mutation time.
    const participant = await prisma.conversationParticipant.findUnique({
      where: { userId_conversationId: { userId, conversationId } },
    });
    if (!participant) {
      return NextResponse.json({ error: "Not a participant" }, { status: 403 });
    }

    const message = await prisma.message.findUnique({
      where: { id: msgId },
      include: {
        conversation: true,
      },
    });

    if (!message || message.conversationId !== conversationId) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const isSender = message.senderId === userId;
    const isGroupCreator = message.conversation.isGroup && message.conversation.createdBy === userId;

    if (!isSender && !isGroupCreator) {
      return NextResponse.json({ error: "Forbidden: You cannot delete this message" }, { status: 403 });
    }

    await prisma.message.delete({
      where: { id: msgId },
    });

    return NextResponse.json({ success: true, messageId: msgId }, { status: 200 });
  } catch (error) {
    console.error("DELETE message error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
