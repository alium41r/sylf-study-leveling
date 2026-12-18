import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { parseDbInt } from "@/lib/social-rooms/server/study-server-validation";
import { NO_STORE, jsonError, jsonOk, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { deleteMessage, editMessage } from "@/lib/social-rooms/server/study-server-service";

type Ctx = { params: Promise<{ id: string; messageId: string }> };

/** PATCH /api/servers/[id]/messages/[messageId] { content } (own message) → { message } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id, messageId } = await params;
  return withServerSession(
    req,
    "PATCH /api/servers/[id]/messages/[messageId]",
    { limit: { key: "study-server-msg-edit", limit: 30, windowMs: 60_000 } },
    async (userId) => {
      const mid = parseDbInt(messageId);
      if (mid === null) return jsonError("Invalid message id.", 400);
      const body = await readJsonBody<{ content?: unknown }>(req, { headers: NO_STORE });
      if (!body.ok) return body.response;
      return respond(await editMessage(userId, id, mid, body.data.content), (message) => ({ message }));
    }
  );
}

/** DELETE /api/servers/[id]/messages/[messageId] (own, or owner/admin) → { deleted: true } (soft delete) */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id, messageId } = await params;
  return withServerSession(req, "DELETE /api/servers/[id]/messages/[messageId]", undefined, async (userId) => {
    const mid = parseDbInt(messageId);
    if (mid === null) return jsonError("Invalid message id.", 400);
    const result = await deleteMessage(userId, id, mid);
    return result.ok ? jsonOk({ deleted: true }) : respond(result, () => null);
  });
}
