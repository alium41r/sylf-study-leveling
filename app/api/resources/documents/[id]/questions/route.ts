// Where one question sits in a library document, for the Focus page: Sylvie is shown that question cut from the paper the student
// has open. Answers the page regions of question `label` ("2", "2(b)", "2(b)(ii)") in a question paper, or its mark-scheme rows when
// the document is the mark scheme. A document the question bank has not covered answers an empty list, and the client falls back to
// the page in view. Same access as the other Resources routes; nothing here is cached.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { publishedDocument } from "@/lib/resources/server/documents";
import { labelMatches, type PageRegion } from "@/lib/resources/question-crop";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const LABEL = /^(\d{1,2})((?:\([a-z]{1,4}\)){0,2})$/;

const regionsOf = (value: unknown): PageRegion[] =>
  Array.isArray(value)
    ? value.filter((r): r is PageRegion => !!r && typeof r === "object" && ["page", "x", "y", "width", "height"].every((k) => Number.isFinite((r as Record<string, unknown>)[k])))
        .map(({ page, x, y, width, height }) => ({ page, x, y, width, height }))
    : [];

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const limited = await rateLimit(`resource-question:${access.userId}`, { limit: 60, windowMs: 60_000 });
  if (!limited.allowed) return NextResponse.json({ error: "Too many requests." }, { status: 429, headers: { ...HEADERS, "Retry-After": String(limited.retryAfterSeconds) } });

  const label = LABEL.exec(req.nextUrl.searchParams.get("label") ?? "");
  if (!label) return NextResponse.json({ error: "Bad request" }, { status: 400, headers: HEADERS });
  try {
    const { id } = await params;
    const document = await publishedDocument(id);
    if (!document) return NextResponse.json({ error: "Not found" }, { status: 404, headers: HEADERS });
    const question = await prisma.resourceQuestion.findFirst({
      where: { number: Number(label[1]), status: { not: "REJECTED" }, OR: [{ documentId: id }, { markSchemeId: id }] },
      select: { documentId: true, regions: true, parts: { orderBy: { position: "asc" }, select: { label: true, regions: true, context: true, schemeRegions: true } } },
    });
    if (!question) return NextResponse.json({ regions: [] }, { headers: HEADERS });
    const wanted = label[0];
    const parts = label[2] ? question.parts.filter((p) => labelMatches(p.label, wanted)) : [];
    let regions: PageRegion[];
    if (question.documentId !== id) {
      // The mark scheme: its rows are kept per part; a whole question is every part's.
      regions = (parts.length ? parts : question.parts).flatMap((p) => regionsOf(p.schemeRegions));
    } else if (parts.length) {
      // A part reads after its stems: the question's opening and its part's, then the part itself.
      const own = parts.flatMap((p) => regionsOf(p.regions));
      const withStems = [...regionsOf(parts[0].context), ...own];
      // Stems that would push the picture past two pages are left out: the part itself matters most.
      regions = new Set(withStems.map((r) => r.page)).size > 2 ? own : withStems;
    } else {
      regions = regionsOf(question.regions);
    }
    return NextResponse.json({ regions }, { headers: HEADERS });
  } catch (error) {
    console.error("[resources/question] failed", error);
    return NextResponse.json({ error: "The question could not be found." }, { status: 500, headers: HEADERS });
  }
}
