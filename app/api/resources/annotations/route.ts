// A student's ink on a Resources document. GET returns each page's ink merged; POST appends updates as the student writes.
// The session decides whose ink it is; nothing in the request can name another student.
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { rateLimit } from "@/lib/rate-limit";
import { ANNOTATION_LIMITS, decodeUpdate, encodeUpdate, isAnnotationKey } from "@/lib/resources/annotation-keys";
import { appendAnnotations, checkUpdates, readAnnotations, type PageUpdate } from "@/lib/resources/server/annotations";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const fail = (status: number, error: string, headers: Record<string, string> = {}) =>
  NextResponse.json({ error }, { status, headers: { ...NO_STORE_HEADERS, ...headers } });

async function userIdOf(req: NextRequest): Promise<number | null> {
  const session = await getSession(req);
  return session?.userId ? (session.userId as number) : null;
}

export async function GET(req: NextRequest) {
  const userId = await userIdOf(req);
  if (!userId) return fail(401, "Unauthorized");
  const key = req.nextUrl.searchParams.get("key");
  if (!isAnnotationKey(key)) return fail(400, "Unknown document");
  try {
    const pages = await readAnnotations(userId, key);
    return NextResponse.json(
      { pages: [...pages].map(([page, update]) => ({ page, update: encodeUpdate(update) })) },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[resources/annotations] read failed", error);
    return fail(500, "Your ink could not be loaded.");
  }
}

export async function POST(req: NextRequest) {
  const userId = await userIdOf(req);
  if (!userId) return fail(401, "Unauthorized");
  const limited = await rateLimit(`resource-ink:${userId}`, { limit: 240, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Saving too often.", { "Retry-After": String(limited.retryAfterSeconds) });

  const length = Number(req.headers.get("content-length") ?? 0);
  // Base64 grows bytes by a third, plus a little JSON around them.
  if (length > ANNOTATION_LIMITS.requestBytes * 1.4 + 4096) return fail(413, "Too much ink at once.");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Unreadable request");
  }
  const { key, updates } = (body ?? {}) as { key?: unknown; updates?: unknown };
  if (!Array.isArray(updates)) return fail(400, "Nothing to save");
  const decoded: PageUpdate[] = [];
  for (const entry of updates) {
    const { page, update } = (entry ?? {}) as { page?: unknown; update?: unknown };
    const bytes = decodeUpdate(update);
    if (typeof page !== "number" || !bytes) return fail(400, "Unreadable ink");
    decoded.push({ page, update: bytes });
  }
  const problem = checkUpdates(key, decoded);
  if (problem === "too-large") return fail(413, "Too much ink at once.");
  if (problem) return fail(400, problem === "bad-key" ? "Unknown document" : "Unreadable ink");

  try {
    const result = await appendAnnotations(userId, key as string, decoded);
    if (result === "too-large") return fail(413, "This page has as much ink as it can hold.");
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("[resources/annotations] save failed", error);
    return fail(500, "Your ink could not be saved.");
  }
}
