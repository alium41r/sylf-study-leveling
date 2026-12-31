// The friends a person can meet in Sylf World. Where they are travels over Realtime, never through here.
import type { NextRequest } from "next/server";
import { loadCompany } from "@/lib/world/server/company";
import { handle } from "@/lib/world/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handle(req, "GET /api/world/company", null, loadCompany);
}
