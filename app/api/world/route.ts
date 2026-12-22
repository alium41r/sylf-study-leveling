// The signed in scholar's home island in Sylf World. The session decides whose island it is; nothing in the request can
// name another account. Materials are worked out on the server from study totals (lib/world/economy.ts).
import type { NextRequest } from "next/server";
import { handle, readBody, revisionOf } from "@/lib/world/server/http";
import { loadWorld, saveWorld } from "@/lib/world/server/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handle(req, "GET /api/world", null, loadWorld);
}

export async function PUT(req: NextRequest) {
  return handle(req, "PUT /api/world", { key: "world-save", limit: 60, windowMs: 60_000 }, async (userId) => {
    const body = await readBody(req);
    return saveWorld(userId, body.doc, revisionOf(body.revision));
  });
}
