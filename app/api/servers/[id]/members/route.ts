import { NextRequest } from "next/server";
import { parseDbInt } from "@/lib/social-rooms/server/study-server-validation";
import { jsonError, jsonOk, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { kickMember, listBans, listMembers, setMyNickname } from "@/lib/social-rooms/server/study-server-service";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/servers/[id]/members → { members, bans? } (`bans` only for the owner and admins) */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "GET /api/servers/[id]/members", undefined, async (userId) => {
    const members = await listMembers(userId, id);
    if (!members.ok) return respond(members, () => null);
    // listBans refuses plain members, so a failure just means "no bans field".
    const bans = await listBans(userId, id);
    return jsonOk({ members: members.value, ...(bans.ok ? { bans: bans.value } : {}) });
  });
}

/** DELETE /api/servers/[id]/members?userId= (owner/admin) → { removed: true }. Also bans the person from rejoining. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "DELETE /api/servers/[id]/members", undefined, async (userId) => {
    const target = parseDbInt(req.nextUrl.searchParams.get("userId"));
    if (target === null) return jsonError("userId is required.", 400);
    const result = await kickMember(userId, id, target);
    return result.ok ? jsonOk({ removed: true }) : respond(result, () => null);
  });
}

/** PATCH /api/servers/[id]/members { nickname: string | null } → { server } (caller's own nickname) */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(
    req,
    "PATCH /api/servers/[id]/members",
    { limit: { key: "server-nickname", limit: 20, windowMs: 60_000 } },
    async (userId) => {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return jsonError("Invalid JSON.", 400);
      }
      const nickname = (body as { nickname?: unknown } | null)?.nickname;
      return respond(await setMyNickname(userId, id, nickname), (server) => ({ server }));
    }
  );
}
