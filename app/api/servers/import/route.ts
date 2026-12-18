import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/api-validation";
import { NO_STORE, respond, withServerSession } from "@/lib/social-rooms/server/study-server-http";
import { importServers } from "@/lib/social-rooms/server/study-server-service";
import type { ImportServersRequest } from "@/lib/social-rooms/server-api-contracts";

/** POST /api/servers/import → { servers, idMap }. Idempotent per legacy id. */
export async function POST(req: NextRequest) {
  return withServerSession(
    req,
    "POST /api/servers/import",
    { limit: { key: "study-server-import", limit: 10, windowMs: 60 * 60_000 } },
    async (userId) => {
      const body = await readJsonBody<Partial<ImportServersRequest>>(req, { headers: NO_STORE });
      if (!body.ok) return body.response;
      return respond(await importServers(userId, body.data), (v) => v);
    }
  );
}
