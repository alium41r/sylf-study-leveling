// One of the student's worksheets. GET returns its laid-out pages and short-lived URLs for the papers they crop from, so the
// browser composes the PDF itself; PATCH swaps or removes a question; DELETE removes the worksheet. Always the owner's only.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { isDocumentId } from "@/lib/resources/papers";
import { NO_INDEX, SIGNED_URL_SECONDS, requireResourcesAccess } from "@/lib/resources/server/access";
import { presignPdfRead, r2Config } from "@/lib/resources/server/r2";
import { deleteWorksheet, editWorksheet, worksheetDetail } from "@/lib/resources/server/worksheets";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: HEADERS });

export async function GET(req: NextRequest, { params }: Params) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { id } = await params;
  if (!isDocumentId(id)) return fail(404, "Not found");
  const limited = await rateLimit(`resource-worksheet-open:${access.userId}`, { limit: 30, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Opening worksheets too often. Wait a moment.");
  try {
    const detail = await worksheetDetail(access.userId, id);
    if (!detail) return fail(404, "Not found");
    // Only the preview is needed without files; ?files=1 adds the URLs the composer reads from.
    if (req.nextUrl.searchParams.get("files") !== "1") return NextResponse.json({ ...detail, documents: undefined }, { headers: HEADERS });
    const config = r2Config();
    if (!config) return fail(503, "Files are not available right now.");
    const now = new Date();
    const sources = Object.fromEntries(detail.documents.map((d) => [d.id, presignPdfRead(config, d.sha256, SIGNED_URL_SECONDS, now)]));
    return NextResponse.json({ ...detail, documents: undefined, sources }, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/worksheets/id] read failed", error);
    return fail(500, "The worksheet could not be opened.");
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { id } = await params;
  if (!isDocumentId(id)) return fail(404, "Not found");
  const body = (await req.json().catch(() => null)) as { swap?: unknown; remove?: unknown } | null;
  const edit = typeof body?.swap === "number" ? { swap: body.swap } : typeof body?.remove === "number" ? { remove: body.remove } : null;
  if (!edit) return fail(400, "Invalid request.");
  try {
    const result = await editWorksheet(access.userId, id, edit);
    if (result === null) return fail(404, "Not found");
    if (result === "last") return fail(422, "A worksheet needs at least one question.");
    if (result === "none") return fail(422, "There is no other question for this concept.");
    return NextResponse.json({ ok: true }, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/worksheets/id] edit failed", error);
    return fail(500, "The worksheet could not be changed.");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { id } = await params;
  if (!isDocumentId(id)) return fail(404, "Not found");
  try {
    return (await deleteWorksheet(access.userId, id)) ? NextResponse.json({ ok: true }, { headers: HEADERS }) : fail(404, "Not found");
  } catch (error) {
    console.error("[resources/worksheets/id] delete failed", error);
    return fail(500, "The worksheet could not be removed.");
  }
}
