// My library: GET lists the student's own work on Resources (ink and worksheets) with their folders, names and pins.
import { NextRequest, NextResponse } from "next/server";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { listLibrary } from "@/lib/resources/server/library";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;

export async function GET(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  try {
    return NextResponse.json(await listLibrary(access.userId), { headers: HEADERS });
  } catch (error) {
    console.error("[resources/library] list failed", error);
    return NextResponse.json({ error: "Your library could not be loaded." }, { status: 500, headers: HEADERS });
  }
}
