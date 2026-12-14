import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import { parseStrictPositiveInt, readJsonBody } from "@/lib/api-validation";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * PATCH /api/invites/[id]
 * Accept or decline a session invite.
 * Body: { action: "ACCEPTED" | "DECLINED" }
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await getSession(req);
    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const { id } = await params;
    const inviteId = parseStrictPositiveInt(id);
    if (inviteId === null) {
      return NextResponse.json({ error: "Invalid invite ID" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const userId = payload.userId as number;
    const parsedBody = await readJsonBody<{ action?: unknown }>(req, { headers: NO_STORE_HEADERS });
    if (!parsedBody.ok) {
      return parsedBody.response;
    }
    const { action } = parsedBody.data;

    if (action !== "ACCEPTED" && action !== "DECLINED") {
      return NextResponse.json({ error: "Invalid action" }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const invite = await prisma.sessionInvite.findUnique({
      where: { id: inviteId }
    });

    if (!invite) {
      return NextResponse.json({ error: "Invite not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    if (invite.receiverId !== userId) {
      return NextResponse.json({ error: "Not your invite" }, { status: 403, headers: NO_STORE_HEADERS });
    }

    await prisma.sessionInvite.update({
      where: { id: inviteId },
      data: { status: action }
    });

    return NextResponse.json({ success: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("PATCH invite error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
