// A student's ink on a Resources document. GET returns each page's ink merged; POST appends updates as the student writes.
// The session decides whose ink it is; nothing in the request can name another student. Only approved students reach it, and only
// while Resources is switched on (lib/resources/server/access.ts).
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { NO_INDEX, requireResourcesAccess } from "@/lib/resources/server/access";
import { ANNOTATION_LIMITS, decodeUpdate, encodeUpdate, isAnnotationKey } from "@/lib/resources/annotation-keys";
import { worksheetKeyAllowed } from "@/lib/resources/server/worksheets";
import { appendAnnotations, checkUpdates, readAnnotations, type PageUpdate } from "@/lib/resources/server/annotations";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store", ...NO_INDEX } as const;
const fail = (status: number, error: string, headers: Record<string, string> = {}) =>
  NextResponse.json({ error }, { status, headers: { ...NO_STORE_HEADERS, ...headers } });

// Base64 grows bytes by a third, plus a little JSON around them.
const MAX_BODY = Math.ceil(ANNOTATION_LIMITS.requestBytes * 1.4) + 4096;

/** The body as text, stopping as soon as it passes `max` bytes, so a chunked body with no length cannot be buffered whole first. */
async function readLimited(req: Request, max: number): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { void reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

export async function GET(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { userId } = access;
  // Reading merges every row of a document, so it is limited too.
  const limited = await rateLimit(`resource-ink-read:${userId}`, { limit: 120, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Loading too often.", { "Retry-After": String(limited.retryAfterSeconds) });
  const key = req.nextUrl.searchParams.get("key");
  if (!isAnnotationKey(key) || !(await worksheetKeyAllowed(userId, key))) return fail(400, "Unknown document");
  try {
    const pages = await readAnnotations(userId, key);
    return NextResponse.json(
      // `owner` lets the reader notice that the cookie now belongs to another account than the one it was opened for.
      { owner: String(userId), pages: [...pages].map(([page, update]) => ({ page, update: encodeUpdate(update) })) },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[resources/annotations] read failed", error);
    return fail(500, "Your ink could not be loaded.");
  }
}

export async function POST(req: NextRequest) {
  const access = await requireResourcesAccess(req);
  if ("response" in access) return access.response;
  const { userId } = access;
  const limited = await rateLimit(`resource-ink:${userId}`, { limit: 240, windowMs: 60_000 });
  if (!limited.allowed) return fail(429, "Saving too often.", { "Retry-After": String(limited.retryAfterSeconds) });

  // The declared length is only a hint; the body actually read is what is limited.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail(413, "Too much ink at once.");
  let body: unknown;
  try {
    const text = await readLimited(req, MAX_BODY);
    if (text === null) return fail(413, "Too much ink at once.");
    body = JSON.parse(text);
  } catch {
    return fail(400, "Unreadable request");
  }
  const { key, updates, owner } = (body ?? {}) as { key?: unknown; updates?: unknown; owner?: unknown };
  // The reader names the account it was opened for; if the cookie is another's now, nothing is saved under it.
  if (owner !== String(userId)) return fail(409, "You are signed in as a different account.");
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
  if (!(await worksheetKeyAllowed(userId, key as string))) return fail(400, "Unknown document");

  try {
    const result = await appendAnnotations(userId, key as string, decoded);
    if (result === "too-large") return fail(413, "This page has as much ink as it can hold.");
    if (result === "account-full") return fail(413, "Your Resources ink has reached its limit.");
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("[resources/annotations] save failed", error);
    return fail(500, "Your ink could not be saved.");
  }
}
