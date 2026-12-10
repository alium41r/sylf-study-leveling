import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/admin/resources/access/route";
import { requireAdmin } from "@/lib/auth-admin";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findFirst: vi.fn(), update: vi.fn(), findMany: vi.fn() } } }));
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
});
