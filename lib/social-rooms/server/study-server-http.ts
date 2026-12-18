import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth-server";
import { rateLimit } from "@/lib/rate-limit";
import type { ServiceResult } from "./study-server-service";

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function jsonError(error: string, status: number, extra?: HeadersInit) {
  return NextResponse.json({ error }, { status, headers: { ...NO_STORE, ...extra } });
}

export function jsonOk(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Authenticates, optionally rate-limits, runs the handler; maps throws to 500. */
export async function withServerSession(
  req: NextRequest,
  label: string,
  opts: { limit?: { key: string; limit: number; windowMs: number } } | undefined,
  handler: (userId: number) => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    const session = await getSession(req);
    if (!session) return jsonError("Unauthorized", 401);
    if (opts?.limit) {
      const rl = await rateLimit(`${opts.limit.key}:${session.userId}`, {
        limit: opts.limit.limit,
        windowMs: opts.limit.windowMs,
      });
      if (!rl.allowed) {
        return jsonError("You're doing that too quickly. Please wait a moment.", 429, {
          "Retry-After": String(rl.retryAfterSeconds),
        });
      }
    }
    return await handler(session.userId);
  } catch (error) {
    console.error(`${label} error:`, error);
    return jsonError("Something went wrong.", 500);
  }
}

/** Maps a service result to JSON: `shape` builds the body on success. */
export function respond<T>(result: ServiceResult<T>, shape: (value: T) => unknown, status = 200) {
  return result.ok ? jsonOk(shape(result.value), status) : jsonError(result.error, result.status);
}
