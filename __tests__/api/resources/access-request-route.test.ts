import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/resources/access/route";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn(), updateMany: vi.fn() } } }));
vi.mock("@/lib/auth-server", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })) }));

const ask = () => POST(new NextRequest("http://localhost/api/resources/access", { method: "POST" }));
const as = (resourcesAccess: string, isAdmin = false) => vi.mocked(prisma.user.findUnique).mockResolvedValue({ isAdmin, resourcesAccess } as never);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ENABLE_RESOURCES", "true");
  vi.mocked(getSession).mockResolvedValue({ userId: 7 } as never);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/resources/access", () => {
  it("turns a student's PENDING into REQUESTED, with the time, and only from PENDING", async () => {
    as("PENDING");
    const response = await ask();
    expect(await response.json()).toEqual({ status: "requested" });
    const call = vi.mocked(prisma.user.updateMany).mock.calls[0][0]!;
    expect(call.where).toEqual({ id: 7, resourcesAccess: "PENDING" });
    expect(call.data).toMatchObject({ resourcesAccess: "REQUESTED" });
    expect((call.data as { resourcesRequestedAt: Date }).resourcesRequestedAt).toBeInstanceOf(Date);
  });

  it("changes nothing for an account already asked, approved or removed", async () => {
    for (const [access, status, code] of [["REQUESTED", "requested", 200], ["APPROVED", "approved", 200], ["REVOKED", "revoked", 403]] as const) {
      as(access);
      const response = await ask();
      expect([response.status, (await response.json()).status]).toEqual([code, status]);
    }
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("answers 404 when Resources is off and 401 when signed out", async () => {
    vi.stubEnv("ENABLE_RESOURCES", "false");
    expect((await ask()).status).toBe(404);
    vi.stubEnv("ENABLE_RESOURCES", "true");
    vi.mocked(getSession).mockResolvedValueOnce(null as never);
    expect((await ask()).status).toBe(401);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});
