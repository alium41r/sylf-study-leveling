// A student's worksheets: GET lists them, POST makes one from a builder request (lib/resources/worksheets/contracts.ts). The
// engine chooses the questions; nothing here trusts the client beyond the validated request.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { createWorksheet, listWorksheets } from "@/lib/resources/server/worksheets";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });

export async function GET(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  try {
    return NextResponse.json({ worksheets: await listWorksheets(access.userId) }, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/worksheets] list failed", error);
    return fail(500, "Your worksheets could not be loaded.");
  }
}

export async function POST(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const limited = await rateLimit(`resource-worksheet:${access.userId}`, { limit: 10, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Making worksheets too quickly. Wait a moment.");
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "Invalid request.");
  try {
    const result = await createWorksheet(access.userId, body, "builder");
    if (!result.ok) return fail(result.status, result.error);
    return NextResponse.json({ id: result.id, notes: result.plan.notes }, { status: 201, headers: HEADERS });
  } catch (error) {
    console.error("[resources/worksheets] create failed", error);
    return fail(500, "The worksheet could not be made.");
  }
}
