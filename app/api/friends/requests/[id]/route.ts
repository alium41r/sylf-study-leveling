import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * PATCH /api/friends/requests/[id]
 * Accept or reject a friend request.
 * Body: { action: "ACCEPT" | "REJECT" }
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
    const requestId = parseStrictPositiveInt(id);
    if (requestId === null) {
      return NextResponse.json({ error: "Invalid request ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const userId = session.userId;
    const parsedBody = await readJsonBody<{ action?: unknown }>(req, { headers: NO_STORE_HEADERS });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const { action } = parsedBody.data;

    if (action !== "ACCEPT" && action !== "REJECT") {
      return NextResponse.json({ error: "Invalid action" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    // Verify the request exists and is for this user
    const friendRequest = await prisma.friendRequest.findFirst({
      where: { id: requestId, receiverId: userId, status: "PENDING" },
    });

    if (!friendRequest) {
      return NextResponse.json({ error: "Request not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    if (action === "ACCEPT") {
      // Create friendship (lower ID first for uniqueness)
      const lowId = Math.min(friendRequest.senderId, friendRequest.receiverId);
      const highId = Math.max(friendRequest.senderId, friendRequest.receiverId);

      const receiver = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, username: true },
      }).catch(() => null);
      const receiverLabel = receiver?.name ? `${receiver.name} (@${receiver.username})` : `@${receiver?.username || "A scholar"}`;

      await prisma.$transaction([
        prisma.friendRequest.update({
          where: { id: requestId },
          data: { status: "ACCEPTED" },
        }),
        prisma.friendship.create({
          data: { userId: lowId, friendId: highId },
        }),
        prisma.systemMessage.create({
          data: {
            userId: friendRequest.senderId,
            type: "INFO",
            content: `[FRIEND_REQUEST] **${receiverLabel}** accepted your friend request. You are now study friends!`,
          },
        }),
      ]);
    } else {
      await prisma.friendRequest.update({
        where: { id: requestId },
        data: { status: "REJECTED" },
      });
    }

    return NextResponse.json({ success: true, action }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("PATCH friend request error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
