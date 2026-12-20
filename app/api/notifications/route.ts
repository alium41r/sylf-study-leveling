import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { isNotificationAllowed } from "@/lib/notification-preferences";
import { getDbNotificationPreferences } from "@/lib/db-notification-preferences";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

const NOTIFICATION_TYPES = [
  "WARNING",
  "REWARD",
  "LEVEL_UP",
  "STREAK",
  "SYSTEM",
  "INFO",
  "QUEST",
] as const;

/**
 * Queries only EVENT notifications (sessionId NULL). Chat transcripts —
 * both the AI chat and planner conversations — live in the same table
 * with a sessionId set, and must never surface as notifications.
 */
const notificationWhere = (userId: number) => ({
  userId,
  sessionId: null,
  type: {
    in: [...NOTIFICATION_TYPES],
  },
});

export async function GET(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;

    let preferences;
    let rawNotifications: Array<{
      id: number;
      content: string;
      type: string;
      read: boolean;
      createdAt: Date;
    }> = [];
    let messagesResult:
      | { ok: true; rows: typeof rawNotifications }
      | { ok: false; error: unknown };

    try {
      [preferences, messagesResult] = await Promise.all([
        getDbNotificationPreferences(userId),
        prisma.systemMessage
          .findMany({
            where: notificationWhere(userId),
            select: {
              id: true,
              content: true,
              type: true,
              read: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
            take: 100,
          })
          .then((rows) => ({ ok: true as const, rows }))
          .catch((error: unknown) => ({ ok: false as const, error })),
      ]);
    } catch (dbError: unknown) {
      const msg = dbError instanceof Error ? dbError.message : String(dbError);
      console.warn("Transient database connection error in /api/notifications:", msg);
      return NextResponse.json({ error: "Notifications temporarily unavailable" }, { status: 503, headers: NO_STORE_HEADERS });
    }

    // Master Switch: If alerts are silenced, return empty list
    if (!preferences.masterEnabled) {
      return NextResponse.json([], { status: 200, headers: NO_STORE_HEADERS });
    }

    if (!messagesResult.ok) {
      const msg = messagesResult.error instanceof Error ? messagesResult.error.message : String(messagesResult.error);
      console.warn("Transient database connection error in /api/notifications:", msg);
      return NextResponse.json({ error: "Notifications temporarily unavailable" }, { status: 503, headers: NO_STORE_HEADERS });
    }
    rawNotifications = messagesResult.rows;

    // Apply granular user preferences filter + chat message hard-block
    // (text-message echoes and stale legacy rows must never render).
    const filtered = rawNotifications.filter((n) => {
      const lower = (n.content || "").toLowerCase();
      if (
        lower.includes("[direct_message]") ||
        lower.includes("[group_chat]") ||
        lower.includes("sent you a direct message")
      ) {
        return false;
      }
      return isNotificationAllowed(n.type, n.content, preferences);
    });

    return NextResponse.json(filtered.slice(0, 15), { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET /api/notifications error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;

    // Mark all unread notifications as read (chat transcripts excluded —
    // session-bound messages are never touched by the notification system)
    await prisma.systemMessage.updateMany({
      where: {
        ...notificationWhere(userId),
        read: false,
      },
      data: {
        read: true,
      },
    });

    return NextResponse.json({ success: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload || !payload.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;
    const idParam = req.nextUrl.searchParams.get("id");

    // Delete a single owned non-briefing notification when ?id=<number> is supplied
    if (idParam !== null) {
      const parsedId = Number(idParam);
      if (!/^\d+$/.test(idParam) || !Number.isSafeInteger(parsedId) || parsedId <= 0) {
        return NextResponse.json({ error: "Invalid notification id" }, { status: 400, headers: NO_STORE_HEADERS });
      }

      const deleted = await prisma.systemMessage.deleteMany({
        where: {
          ...notificationWhere(userId),
          id: parsedId,
        },
      });

      if (deleted.count === 0) {
        return NextResponse.json({ error: "Notification not found" }, { status: 404, headers: NO_STORE_HEADERS });
      }

      return NextResponse.json({ success: true, deletedId: parsedId }, { status: 200, headers: NO_STORE_HEADERS });
    }

    // Delete all visible non-briefing notifications for the user (chat transcripts
    // and DAILY_BRIEFING rows excluded).
    await prisma.systemMessage.deleteMany({
      where: notificationWhere(userId),
    });

    return NextResponse.json({ success: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("DELETE /api/notifications error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
