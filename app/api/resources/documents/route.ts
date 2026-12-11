// A subject's published library documents of one kind, for its list in Resources. Drafts never appear. Opening one goes
// through /api/resources/documents/[id]/file, which checks again and counts the open.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { resourceSection, resourceSubject } from "@/lib/resources/catalog";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { listPublishedDocuments, type LibraryKind } from "@/lib/resources/server/documents";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const KIND_BY_SECTION: Record<string, LibraryKind> = { "past-papers": "PAST_PAPER", topicals: "TOPICAL", notes: "NOTE" };

export async function GET(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const limited = await rateLimit(`resource-list:${access.userId}`, { limit: 60, windowMs: 60_000 });
  if (!limited.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429, headers: { ...HEADERS, "Retry-After": String(limited.retryAfterSeconds) } });
  }
  const params = req.nextUrl.searchParams;
  const section = resourceSection(params.get("section"));
  const subject = resourceSubject(params.get("subject"));
  const kind = section ? KIND_BY_SECTION[section.id] : undefined;
  if (!kind || !subject) return NextResponse.json({ error: "Unknown section or subject." }, { status: 400, headers: HEADERS });
  try {
    return NextResponse.json({ documents: await listPublishedDocuments(kind, subject.code) }, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/documents] failed", error);
    return NextResponse.json({ error: "The list could not be loaded." }, { status: 500, headers: HEADERS });
  }
}
