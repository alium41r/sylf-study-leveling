import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { NO_STORE, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { joinServerByInvite } from "@/lib/social-rooms/server/study-server-service";

/** POST /api/servers/join { inviteCode } → { server, alreadyMember }. Idempotent. */
export async function POST(req: NextRequest) {
  return withServerSession(
    req,
    "POST /api/servers/join",
    { limit: { key: "study-server-join", limit: 20, windowMs: 10 * 60_000 } },
    async (userId) => {
      const body = await readJsonBody<{ inviteCode?: unknown }>(req, { headers: NO_STORE });
      if (!body.ok) return body.response;
      return respond(await joinServerByInvite(userId, body.data.inviteCode), (v) => v);
    }
  );
}
