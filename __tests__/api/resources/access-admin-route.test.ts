import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/admin/resources/access/route";
import { requireAdmin } from "@/lib/auth-admin";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findFirst: vi.fn(), update: vi.fn(), findMany: vi.fn(), groupBy: vi.fn(async () => []) } } }));
vi.mock("@/lib/auth-admin", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) }));

const post = (body: string) => new NextRequest("http://localhost/api/admin/resources/access", { method: "POST", body, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue({ authorized: true, status: 200, user: { id: 1, email: "a@b.c", username: "a", isAdmin: true } } as never);
});

describe("POST /api/admin/resources/access", () => {
  it("answers a JSON null, array or scalar body with 400, never a server error", async () => {
    for (const body of ["null", "[]", "5", '"x"', "{"]) expect((await POST(post(body))).status).toBe(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("changes one account's access", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: 4 } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({ id: 4, username: "x", resourcesAccess: "APPROVED" } as never);
    expect((await POST(post(JSON.stringify({ userId: 4, access: "APPROVED" })))).status).toBe(200);
    expect(vi.mocked(prisma.user.update).mock.calls[0][0]).toMatchObject({ where: { id: 4 }, data: { resourcesAccess: "APPROVED" } });
  });

  it("never sets REQUESTED itself, and declining clears the request so the student can ask again", async () => {
    expect((await POST(post(JSON.stringify({ userId: 4, access: "REQUESTED" })))).status).toBe(400);
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ id: 4 } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({ id: 4, username: "x", resourcesAccess: "PENDING" } as never);
    await POST(post(JSON.stringify({ userId: 4, access: "PENDING" })));
    expect(vi.mocked(prisma.user.update).mock.calls[0][0]).toMatchObject({ data: { resourcesAccess: "PENDING", resourcesRequestedAt: null } });
  });
});

describe("GET /api/admin/resources/access", () => {
  const get = (query: string) => GET(new NextRequest(`http://localhost/api/admin/resources/access?${query}`));

  it("lists requests oldest first, with counts for every access", async () => {
    vi.mocked(prisma.user.groupBy).mockResolvedValue([{ resourcesAccess: "REQUESTED", _count: { _all: 2 } }] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    const body = await (await get("")).json();
    expect(body.counts).toEqual({ PENDING: 0, REQUESTED: 2, APPROVED: 0, REVOKED: 0 });
    expect(vi.mocked(prisma.user.findMany).mock.calls[0][0]).toMatchObject({ where: { resourcesAccess: "REQUESTED" }, orderBy: [{ resourcesRequestedAt: "asc" }, { id: "asc" }] });
  });

  it("searches every account by name or email", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    await get("q=ali");
    const where = vi.mocked(prisma.user.findMany).mock.calls[0][0]!.where as { OR: unknown[] };
    expect(where.OR).toHaveLength(2);
    expect(where).not.toHaveProperty("resourcesAccess");
  });

  it("refuses anyone who is not an administrator", async () => {
    vi.mocked(requireAdmin).mockResolvedValueOnce({ authorized: false, status: 403, error: "Forbidden" } as never);
    expect((await get("")).status).toBe(403);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});
