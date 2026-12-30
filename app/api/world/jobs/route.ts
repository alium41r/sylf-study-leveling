// Takes, finishes or leaves a job.
import type { NextRequest } from "next/server";
import { jobs } from "@/lib/world/server/actions";
import { handle, readBody } from "@/lib/world/server/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  return handle(req, "POST /api/world/jobs", { key: "world-jobs", limit: 30, windowMs: 60_000 }, async (userId) => jobs(userId, await readBody(req)));
}
