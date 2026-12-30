// Begins the story, or finishes a chapter or side quest. The server checks every task and pays once.
import type { NextRequest } from "next/server";
import { story } from "@/lib/world/server/actions";
import { handle, readBody } from "@/lib/world/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handle(req, "POST /api/world/story", { key: "world-story", limit: 30, windowMs: 60_000 }, async (userId) => story(userId, await readBody(req)));
}
