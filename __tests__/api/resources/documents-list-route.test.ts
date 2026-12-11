import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/resources/documents/route";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() }, resourceDocument: { findMany: vi.fn() } } }));
vi.mock("@/lib/auth-server", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) }));

const call = (query: string) => GET(new NextRequest(`http://localhost/api/resources/documents?${query}`));
const ROW = { id: "0f8c3a2e-5b1d-4c7e-9a6f-2d3b4c5e6f70", title: "Further Mathematics 9231 · Paper 1 · May/June 2021 · Variant 2 · Question paper", pageCount: 16, year: 2021, session: "s", component: "1", variant: "2", fileType: "qp" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ENABLE_RESOURCES", "true");
  vi.mocked(getSession).mockResolvedValue({ userId: 7 } as never);
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ isAdmin: false, resourcesAccess: "APPROVED" } as never);
  vi.mocked(prisma.resourceDocument.findMany).mockResolvedValue([ROW] as never);
});

describe("/api/resources/documents", () => {
  it("lists only published documents of the section's kind for the subject, by slug or code", async () => {
    const response = await call("section=past-papers&subject=further-mathematics");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(await response.json()).toEqual({ documents: [ROW] });
    const query = vi.mocked(prisma.resourceDocument.findMany).mock.calls[0][0] as { where: unknown; select: Record<string, boolean> };
    expect(query.where).toEqual({ status: "PUBLISHED", kind: "PAST_PAPER", subjectCode: "9231" });
    expect(query.select.sha256).toBeUndefined();
    await call("section=notes&subject=9702");
    expect((vi.mocked(prisma.resourceDocument.findMany).mock.calls[1][0] as { where: unknown }).where).toEqual({ status: "PUBLISHED", kind: "NOTE", subjectCode: "9702" });
  });

  it("refuses unknown sections, subjects and the generator", async () => {
    for (const query of ["section=exams&subject=9231", "section=past-papers&subject=9693", "section=worksheet-generator&subject=9231", ""]) {
      expect((await call(query)).status).toBe(400);
    }
    expect(prisma.resourceDocument.findMany).not.toHaveBeenCalled();
  });

  it("hides itself from unapproved accounts, and is rate limited", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ isAdmin: false, resourcesAccess: "PENDING" } as never);
    expect((await call("section=past-papers&subject=9231")).status).toBe(404);
    vi.mocked(rateLimit).mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 9 } as never);
    const limited = await call("section=past-papers&subject=9231");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("9");
    expect(prisma.resourceDocument.findMany).not.toHaveBeenCalled();
  });
});
