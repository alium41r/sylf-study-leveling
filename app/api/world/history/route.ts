// Earlier copies of the signed in scholar's island: GET lists them, POST puts one back.
import type { NextRequest } from "next/server";
import { handle, readBody, revisionOf } from "@/lib/world/server/http";
import { listVersions, restoreVersion, WorldError } from "@/lib/world/server/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handle(req, "GET /api/world/history", null, async (userId) => ({ versions: await listVersions(userId) }));
}

export async function POST(req: NextRequest) {
  return handle(req, "POST /api/world/history", { key: "world-restore", limit: 20, windowMs: 60_000 }, async (userId) => {
    const body = await readBody(req);
    if (typeof body.id !== "string" || !body.id || body.id.length > 64) throw new WorldError(400, "invalid-request", "Choose an earlier copy.");
    return restoreVersion(userId, body.id, revisionOf(body.revision));
  });
}
