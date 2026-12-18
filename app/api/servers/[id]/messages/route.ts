import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { parseDbInt } from "@/lib/social-rooms/server/study-server-validation";
import { NO_STORE, jsonError, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { listMessages, postMessage } from "@/lib/social-rooms/server/study-server-service";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/servers/[id]/messages?channelId=&after= → { messages } oldest first (max 100). */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "GET /api/servers/[id]/messages", undefined, async (userId) => {
    const channelId = req.nextUrl.searchParams.get("channelId");
    const afterRaw = req.nextUrl.searchParams.get("after");
    let after: number | null = null;
    if (afterRaw !== null && afterRaw !== "") {
      after = /^0+$/.test(afterRaw) ? 0 : parseDbInt(afterRaw);
      if (after === null) return jsonError("Invalid 'after' parameter.", 400);
    }
    return respond(await listMessages(userId, id, channelId, after), (messages) => ({ messages }));
  });
}

/** POST /api/servers/[id]/messages { channelId, content, replyToId? } → 201 { message } */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(
    req,
    "POST /api/servers/[id]/messages",
    { limit: { key: "study-server-msg", limit: 30, windowMs: 60_000 } },
    async (userId) => {
      const body = await readJsonBody<Record<string, unknown>>(req, { headers: NO_STORE });
      if (!body.ok) return body.response;
      return respond(await postMessage(userId, id, body.data), (message) => ({ message }), 201);
    }
  );
}
