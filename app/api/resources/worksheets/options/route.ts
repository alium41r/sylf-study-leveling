// What the worksheet builder can offer for a subject: its papers, chapters and concepts with how many questions each has, and
// the student's own mastery per chapter once there is enough evidence.
import { NextRequest, NextResponse } from "next/server";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { worksheetOptions } from "@/lib/resources/server/worksheets";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;

export async function GET(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const subject = req.nextUrl.searchParams.get("subject") ?? "";
  if (!/^\d{4}$/.test(subject)) return NextResponse.json({ error: "Choose a subject." }, { status: 400, headers: HEADERS });
  try {
    const options = await worksheetOptions(access.userId, subject);
    if (!options) return NextResponse.json({ error: "Not found" }, { status: 404, headers: HEADERS });
    return NextResponse.json(options, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/worksheets/options] failed", error);
    return NextResponse.json({ error: "The options could not be loaded." }, { status: 500, headers: HEADERS });
  }
}
