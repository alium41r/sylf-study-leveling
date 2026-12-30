/** What the World routes share: who is asking, how much they may send, and how every answer is written. */
import "server-only";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { rateLimit, type RateLimitOptions } from "@/lib/rate-limit";
import { DOC_LIMITS } from "../doc";
import { WorldError } from "./db";

const HEADERS = { "Cache-Control": "private, no-store" } as const;
/** A whole document in UTF-8, plus the few bytes around it. */
const MAX_BODY = DOC_LIMITS.doc + 100_000;

export const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => NextResponse.json(body, { status, headers: { ...HEADERS, ...headers } });

/** Stops reading once `max` is passed, so a body with no declared length cannot be buffered whole first. */
async function readLimited(req: Request, max: number): Promise<string> {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      void reader.cancel().catch(() => undefined);
      throw new WorldError(413, "too-large", "The island is too large to save.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) throw new WorldError(413, "too-large", "The island is too large to save.");
  const text = await readLimited(req, MAX_BODY);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new WorldError(400, "invalid-request", "The request could not be read.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new WorldError(400, "invalid-request", "The request could not be read.");
  return body as Record<string, unknown>;
}

export function revisionOf(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new WorldError(400, "invalid-request", "A revision is required.");
  return value as number;
}

/** Signs the request in, applies the write limit when one is given, and turns every failure into an answer. */
export async function handle(req: Request, label: string, limit: (RateLimitOptions & { key: string }) | null, work: (userId: number) => Promise<unknown>) {
  try {
    const session = await getSession(req);
    if (!session) return reply({ error: "Unauthorized" }, 401);
    if (limit) {
      const limited = await rateLimit(`${limit.key}:${session.userId}`, limit);
      if (!limited.allowed) return reply({ error: "Too many requests. Try again shortly." }, 429, { "Retry-After": String(limited.retryAfterSeconds) });
    }
    return reply(await work(session.userId));
  } catch (error) {
    if (error instanceof WorldError) return reply({ error: error.message, code: error.code, ...error.detail }, error.status);
    console.error(`${label} error:`, error);
    return reply({ error: "Internal Server Error" }, 500);
  }
}
