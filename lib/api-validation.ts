import { NextResponse } from "next/server";

/**
 * Shared input-validation helpers for API route handlers.
 */

/**
 * Parses a strictly positive safe integer (> 0).
 * Rejects non-digit strings (including whitespace, signs, floats, or trailing
 * characters like "12abc"), zero, negatives, NaN, Infinity, and unsafe integers.
 */
export function parseStrictPositiveInt(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export type ReadJsonBodyResult<T = Record<string, unknown>> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse };

/**
 * Safely parses a JSON request body. Returns a 400 NextResponse when the body
 * is malformed JSON (or not a JSON object unless `allowNonObject` is set).
 */
export async function readJsonBody<T = Record<string, unknown>>(
  req: Request,
  options?: { headers?: HeadersInit; allowNonObject?: boolean }
): Promise<ReadJsonBodyResult<T>> {
  try {
    const data = await req.json();
    if (
      !options?.allowNonObject &&
      (data === null || typeof data !== "object" || Array.isArray(data))
    ) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Invalid JSON body" },
          { status: 400, headers: options?.headers }
        ),
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON body" },
        { status: 400, headers: options?.headers }
      ),
    };
  }
}
