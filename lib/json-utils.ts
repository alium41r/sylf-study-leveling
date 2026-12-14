export interface SafeJsonResult<T> {
  data: T | null;
  error: string | null;
}

/** Parse a JSON Response safely, returning a structured fallback error on non-JSON or malformed bodies. */
export async function parseSafeJson<T = { error?: string; [key: string]: unknown }>(
  res: Response,
  fallbackError: string
): Promise<SafeJsonResult<T>> {
  const contentType = res.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    try {
      const data = (await res.json()) as T;
      return { data, error: null };
    } catch {
      return { data: null, error: fallbackError };
    }
  }
  return { data: null, error: `${fallbackError} (${res.status})` };
}
