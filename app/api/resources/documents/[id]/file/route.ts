// Where the reader fetches a library PDF from. Every call checks that the student may use Resources and that the document is
// published, records the open against the student's daily cap, then answers with a presigned R2 URL that lives
// SIGNED_URL_SECONDS. The PDF itself is fetched by the browser straight from the private bucket, never through this server.
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { NO_INDEX, SIGNED_URL_SECONDS, requireResourcesAccess } from "@/lib/resources/server/access";
import { publishedDocument, recordFileOpen } from "@/lib/resources/server/documents";
import { presignPdfRead, r2Config } from "@/lib/resources/server/r2";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string, headers: Record<string, string> = {}) =>
  NextResponse.json({ error }, { status, headers: { ...NO_STORE_HEADERS, ...headers } });

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { userId } = access;
  const limited = await rateLimit(`resource-file:${userId}`, { limit: 30, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Opening files too often.", { "Retry-After": String(limited.retryAfterSeconds) });

  const config = r2Config();
  if (!config) {
    console.error("[resources/file] R2 is not configured");
    return fail(503, "Files are not available right now.");
  }
  try {
    const { id } = await params;
    const document = await publishedDocument(id);
    if (!document) return fail(404, "Not found");
    if ((await recordFileOpen(userId, document.id)) === "capped") {
      return fail(429, "You have opened the most files allowed for today. Files you already opened today still open.");
    }
    const now = new Date();
    return NextResponse.json(
      {
        url: presignPdfRead(config, document.sha256, SIGNED_URL_SECONDS, now),
        expiresAt: new Date(now.getTime() + SIGNED_URL_SECONDS * 1000).toISOString(),
        // The reader keys the open document and its ink by what the file is.
        key: `pdf:${document.sha256}`,
        title: document.title,
        bytes: document.bytes,
        pageCount: document.pageCount,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[resources/file] failed", error);
    return fail(500, "The file could not be opened.");
  }
}
