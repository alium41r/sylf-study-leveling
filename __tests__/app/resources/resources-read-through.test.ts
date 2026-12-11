import { afterEach, describe, expect, it, vi } from "vitest";

// The client cache drops an answer whose request began before the account was bound to it (a cold start). Resources must not
// read that as a failure: it reads once more directly and keeps the answer.
const fetchCachedJSON = vi.fn();
const seedClientCache = vi.fn();
const apiFetch = vi.fn();
vi.mock("@/lib/client-data-cache", () => ({ fetchCachedJSON: (...a: unknown[]) => fetchCachedJSON(...a), seedClientCache: (...a: unknown[]) => seedClientCache(...a), readCachedJSON: () => null }));
vi.mock("@/lib/api-transport", () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

const { readThrough } = await import("@/app/resources/components/use-library-documents");
const opts = { ttlMs: 1000, staleMs: 2000 };

afterEach(() => vi.clearAllMocks());

describe("Resources read-through", () => {
  it("uses the cached answer when there is one", async () => {
    fetchCachedJSON.mockResolvedValue({ documents: [1] });
    expect(await readThrough("/api/x", opts)).toEqual({ documents: [1] });
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("reads directly when the cache drops the answer, and keeps it", async () => {
    fetchCachedJSON.mockResolvedValue(null);
    apiFetch.mockResolvedValue(new Response(JSON.stringify({ documents: [2] }), { status: 200 }));
    expect(await readThrough("/api/x", opts)).toEqual({ documents: [2] });
    expect(seedClientCache).toHaveBeenCalledWith("/api/x", { documents: [2] }, { url: "/api/x" });
  });

  it("reports a failure only when the direct read fails too", async () => {
    fetchCachedJSON.mockResolvedValue(null);
    apiFetch.mockResolvedValue(new Response("{}", { status: 500 }));
    expect(await readThrough("/api/x", opts)).toBeNull();
    expect(seedClientCache).not.toHaveBeenCalled();
  });
});
