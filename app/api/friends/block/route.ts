import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { blockUser, unblockUser } from "@/lib/block-service";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

function parsePositiveIntId(raw: unknown): number | null {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 ? raw : null;
}

/**
 * POST /api/friends/block
 * Body: { targetUserId: number }
 * Blocks the target user and severs all friendships and pending requests.
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;
    const body = await req.json().catch(() => ({}));
    const rawTarget = body.targetUserId ?? body.friendId ?? body.userId;
    const targetUserId = parsePositiveIntId(rawTarget);

    if (targetUserId === null) {
      return NextResponse.json(
        { error: "Target user ID is required" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (targetUserId === userId) {
      return NextResponse.json(
        { error: "Cannot block yourself" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const success = await blockUser(userId, targetUserId);
    if (!success) {
      return NextResponse.json(
        { error: "Failed to block user" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({
      success: true,
      isBlocked: true,
      message: "Scholar blocked successfully",
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("POST /api/friends/block error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

/**
 * DELETE /api/friends/block
 * Body: { targetUserId: number }
 * Unblocks the target user.
 */
export async function DELETE(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;
    const body = await req.json().catch(() => ({}));
    const rawTarget = body.targetUserId ?? body.friendId ?? body.userId;
    const targetUserId = parsePositiveIntId(rawTarget);

    if (targetUserId === null) {
      return NextResponse.json(
        { error: "Target user ID is required" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const success = await unblockUser(userId, targetUserId);
    if (!success) {
      return NextResponse.json(
        { error: "Failed to unblock user" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({
      success: true,
      isBlocked: false,
      message: "Scholar unblocked successfully",
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("DELETE /api/friends/block error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
