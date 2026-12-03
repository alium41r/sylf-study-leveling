import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { rateLimit } from "@/lib/rate-limit";
import { areUsersBlocked } from "@/lib/block-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

const createInviteSchema = z.object({
  receiverId: z.number().int().positive(),
  subjectId: z.number().int().positive().nullable().optional(),
});

/**
 * GET /api/invites
 * Returns all pending invites received by the user.
 */
export async function GET(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;
    // Auto-expire invites older than 15 minutes
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);

    // Expire stale invites and fetch active pending invites in parallel
    const [, invites] = await Promise.all([
      prisma.sessionInvite.updateMany({
        where: {
          receiverId: userId,
          status: "PENDING",
          createdAt: { lt: fifteenMinsAgo },
        },
        data: { status: "EXPIRED" },
      }),
      prisma.sessionInvite.findMany({
        where: {
          receiverId: userId,
          status: "PENDING",
          createdAt: { gte: fifteenMinsAgo },
        },
        include: {
          sender: { select: { id: true, name: true, username: true, hunterRank: true } },
          subject: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return NextResponse.json(invites, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("GET invites error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}

/**
 * POST /api/invites
 * Send a session invite to a friend.
 * Body: { receiverId: number, subjectId?: number }
 */
export async function POST(req: NextRequest) {
  try {
    const payload = await getSession(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const userId = payload.userId as number;
    const rawBody = await req.json().catch(() => null);
    const parsed = createInviteSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid receiverId or subjectId" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const { receiverId, subjectId } = parsed.data;

    if (receiverId === userId) {
      return NextResponse.json({ error: "Cannot invite yourself" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const limit = await rateLimit(`session-invites:${userId}`, { limit: 20, windowMs: 60_000 });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many invitations. Wait a moment." },
        { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
    const [blocked, isFriend, existing, activeSub] = await Promise.all([
      areUsersBlocked(userId, receiverId, { failClosed: true }),
      prisma.friendship.findFirst({
        where: {
          OR: [
            { userId, friendId: receiverId },
            { userId: receiverId, friendId: userId },
          ],
        },
        select: { id: true },
      }),
      prisma.sessionInvite.findFirst({
        where: {
          senderId: userId,
          receiverId,
          status: "PENDING",
          createdAt: { gte: fifteenMinsAgo },
        },
        select: { id: true },
      }),
      subjectId
        ? prisma.subject.findFirst({
            where: { id: subjectId, userId, archivedAt: null },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    if (blocked) {
      return NextResponse.json({ error: "Cannot invite this user" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    if (!isFriend) {
      return NextResponse.json({ error: "Can only invite friends" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    if (existing) {
      return NextResponse.json({ error: "Invite already sent recently" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    if (subjectId && !activeSub) {
      return NextResponse.json({ error: "Subject not found or archived" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const invite = await prisma.sessionInvite.create({
      data: {
        senderId: userId,
        receiverId,
        subjectId: subjectId ?? null,
      },
    });

    return NextResponse.json(invite, { status: 201, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("POST invite error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
