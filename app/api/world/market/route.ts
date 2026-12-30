// Buys from the World's Market. The request names a thing and how many; the price is the server's.
import type { NextRequest } from "next/server";
import { buy } from "@/lib/world/server/actions";
import { handle, readBody } from "@/lib/world/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handle(req, "POST /api/world/market", { key: "world-market", limit: 60, windowMs: 60_000 }, async (userId) => buy(userId, await readBody(req)));
}
