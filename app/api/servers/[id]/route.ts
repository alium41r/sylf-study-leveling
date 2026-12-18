import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { NO_STORE, jsonOk, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { deleteServer, getServer, updateServer } from "@/lib/social-rooms/server/study-server-service";
import type { UpdateServerRequest } from "@/lib/social-rooms/server-api-contracts";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/servers/[id] → { server } (members only). */
export async function GET(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "GET /api/servers/[id]", undefined, async (userId) =>
    respond(await getServer(userId, id), (server) => ({ server }))
  );
}

/** PATCH /api/servers/[id] (owner/admin) → { server } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(
    req,
    "PATCH /api/servers/[id]",
    { limit: { key: "study-server-update", limit: 60, windowMs: 60_000 } },
    async (userId) => {
      const body = await readJsonBody<Partial<UpdateServerRequest>>(req, { headers: NO_STORE });
      if (!body.ok) return body.response;
      return respond(await updateServer(userId, id, body.data), (server) => ({ server }));
    }
  );
}

/** DELETE /api/servers/[id] (owner) → { deleted: true } */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return withServerSession(req, "DELETE /api/servers/[id]", undefined, async (userId) => {
    const result = await deleteServer(userId, id);
    return result.ok ? jsonOk({ deleted: true }) : respond(result, () => null);
  });
}
