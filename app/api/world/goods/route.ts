// What a scholar has from the Market, for the rest of Sylf, and their candle. Reading it also pays a candle's XP.
import type { NextRequest } from "next/server";
import { WorldError } from "@/lib/world/server/db";
import { collectCandle, lightCandle, readGoods } from "@/lib/world/server/goods";
import { handle, readBody } from "@/lib/world/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handle(req, "GET /api/world/goods", null, readGoods);
}

export async function POST(req: NextRequest) {
  return handle(req, "POST /api/world/goods", { key: "world-goods", limit: 30, windowMs: 60_000 }, async (userId) => {
    const { action } = await readBody(req);
    if (action === "light-candle") return lightCandle(userId);
    if (action === "collect-candle") return collectCandle(userId);
    throw new WorldError(400, "invalid-request", "The request could not be read.");
  });
}
