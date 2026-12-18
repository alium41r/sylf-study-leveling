import { NextRequest } from "next/server";
import { jsonError, jsonOk, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { unbanMember } from "@/lib/social-rooms/server/study-server-service";
import { parseDbInt } from "@/lib/social-rooms/server/study-server-validation";

type Ctx = { params: Promise<{ id: string }> };

/** DELETE /api/servers/[id]/bans?userId= (owner/admin) → { unbanned: true }. The person can rejoin with the invite code. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(
    req,
    "DELETE /api/servers/[id]/bans",
    { limit: { key: "study-server-unban", limit: 30, windowMs: 60_000 } },
    async (userId) => {
      const target = parseDbInt(req.nextUrl.searchParams.get("userId"));
      if (target === null) return jsonError("userId is required.", 400);
      const result = await unbanMember(userId, id, target);
      return result.ok ? jsonOk({ unbanned: true }) : respond(result, () => null);
    }
  );
}
