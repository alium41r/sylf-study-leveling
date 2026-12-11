import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/resources/documents/[id]/file/route";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { FILE_OPEN_LIMITS, withinDailyCap } from "@/lib/resources/server/documents";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    resourceDocument: { findFirst: vi.fn() },
    resourceFileOpen: { findMany: vi.fn(), create: vi.fn() },
  },
}));
vi.mock("@/lib/auth-server", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) }));

const ID = "0f8c3a2e-5b1d-4c7e-9a6f-2d3b4c5e6f70";
const SHA = "cd".repeat(32);
const SECRET = "3".repeat(64);
const call = (id = ID) => GET(new NextRequest(`http://localhost/api/resources/documents/${id}/file`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ENABLE_RESOURCES", "true");
  vi.stubEnv("R2_ACCOUNT_ID", "1".repeat(32));
  vi.stubEnv("R2_ACCESS_KEY_ID", "2".repeat(32));
  vi.stubEnv("R2_SECRET_ACCESS_KEY", SECRET);
  vi.stubEnv("R2_BUCKET", "sylf-library");
  vi.mocked(getSession).mockResolvedValue({ userId: 7 } as never);
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ isAdmin: false, resourcesAccess: "APPROVED" } as never);
  vi.mocked(prisma.resourceDocument.findFirst).mockResolvedValue({ id: ID, sha256: SHA, bytes: 1234, pageCount: 12 } as never);
  vi.mocked(prisma.resourceFileOpen.findMany).mockResolvedValue([]);
});

describe("/api/resources/documents/[id]/file", () => {
  it("refuses anyone not signed in, and hides itself from unapproved accounts and when switched off", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ isAdmin: false, resourcesAccess: "PENDING" } as never);
    expect((await call()).status).toBe(404);
    vi.stubEnv("ENABLE_RESOURCES", "false");
    expect((await call()).status).toBe(404);
    expect(prisma.resourceDocument.findFirst).not.toHaveBeenCalled();
  });

  it("answers 404 for drafts, missing documents and malformed ids alike", async () => {
    vi.mocked(prisma.resourceDocument.findFirst).mockResolvedValueOnce(null);
    expect((await call()).status).toBe(404);
    expect(vi.mocked(prisma.resourceDocument.findFirst).mock.calls[0][0]).toMatchObject({ where: { id: ID, status: "PUBLISHED" } });
    expect((await call("../../etc")).status).toBe(404);
    expect(prisma.resourceFileOpen.create).not.toHaveBeenCalled();
  });

  it("returns a short-lived presigned URL, records the open and is never cached or indexed", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    const body = await res.json();
    expect(body).toMatchObject({ key: `pdf:${SHA}`, bytes: 1234, pageCount: 12 });
    const url = new URL(body.url);
    expect(url.pathname).toBe(`/sylf-library/pdf/cd/${SHA}.pdf`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(Date.parse(body.expiresAt) - Date.now()).toBeLessThanOrEqual(120_000);
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(prisma.resourceFileOpen.create).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: 7, documentId: ID }) });
  });

  it("stops a student at the daily cap of different files, but lets them reopen today's", async () => {
    const opened = Array.from({ length: FILE_OPEN_LIMITS.distinctPerDay }, (_, i) => ({ documentId: `doc-${i}` }));
    vi.mocked(prisma.resourceFileOpen.findMany).mockResolvedValueOnce(opened as never);
    expect((await call()).status).toBe(429);
    expect(prisma.resourceFileOpen.create).not.toHaveBeenCalled();
    vi.mocked(prisma.resourceFileOpen.findMany).mockResolvedValueOnce([...opened, { documentId: ID }] as never);
    expect((await call()).status).toBe(200);
  });

  it("is rate limited", async () => {
    vi.mocked(rateLimit).mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 9 });
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("9");
  });

  it("answers 503 without signing anything when R2 is not configured", async () => {
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "");
    const res = await call();
    expect(res.status).toBe(503);
    expect(prisma.resourceDocument.findFirst).not.toHaveBeenCalled();
  });
});

describe("withinDailyCap", () => {
  it("counts different documents, not opens", () => {
    expect(withinDailyCap(["a", "a", "a"], "b", 2)).toBe(true);
    expect(withinDailyCap(["a", "b"], "c", 2)).toBe(false);
    expect(withinDailyCap(["a", "b"], "a", 2)).toBe(true);
  });
});
