import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { NO_STORE, jsonError, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { createChannel, deleteChannel, renameChannel } from "@/lib/social-rooms/server/study-server-service";

type Ctx = { params: Promise<{ id: string }> };
const LIMIT = { key: "study-server-channel", limit: 30, windowMs: 60_000 };

/** POST /api/servers/[id]/channels (owner/admin) → 201 { server } */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "POST /api/servers/[id]/channels", { limit: LIMIT }, async (userId) => {
    const body = await readJsonBody<Record<string, unknown>>(req, { headers: NO_STORE });
    if (!body.ok) return body.response;
    return respond(await createChannel(userId, id, body.data), (server) => ({ server }), 201);
  });
}

/** PATCH /api/servers/[id]/channels { channelId, name?, topic? } → { server } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "PATCH /api/servers/[id]/channels", { limit: LIMIT }, async (userId) => {
    const body = await readJsonBody<Record<string, unknown>>(req, { headers: NO_STORE });
    if (!body.ok) return body.response;
    return respond(await renameChannel(userId, id, body.data), (server) => ({ server }));
  });
}

/** DELETE /api/servers/[id]/channels?channelId= → { server } */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "DELETE /api/servers/[id]/channels", { limit: LIMIT }, async (userId) => {
    const channelId = req.nextUrl.searchParams.get("channelId");
    if (!channelId) return jsonError("channelId is required.", 400);
    return respond(await deleteChannel(userId, id, channelId), (server) => ({ server }));
  });
}
