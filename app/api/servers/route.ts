import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { NO_STORE, jsonOk, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { createServer, listServersForUser } from "@/lib/social-rooms/server/study-server-service";
import type { CreateServerRequest } from "@/lib/social-rooms/server-api-contracts";

/** GET /api/servers → { servers } the caller belongs to. */
export async function GET(req: NextRequest) {
  return withServerSession(req, "GET /api/servers", undefined, async (userId) =>
    jsonOk({ servers: await listServersForUser(userId) })
  );
}

/** POST /api/servers → 201 { server } */
export async function POST(req: NextRequest) {
  return withServerSession(
    req,
    "POST /api/servers",
    { limit: { key: "study-server-create", limit: 10, windowMs: 60 * 60_000 } },
    async (userId) => {
      const body = await readJsonBody<Partial<CreateServerRequest>>(req, { headers: NO_STORE });
      if (!body.ok) return body.response;
      return respond(await createServer(userId, body.data), (server) => ({ server }), 201);
    }
  );
}
