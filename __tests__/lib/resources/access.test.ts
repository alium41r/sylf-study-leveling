import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { requireResourcesAccess } from "@/lib/resources/server/access";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/auth-server", () => ({ getSession: vi.fn() }));
const req = () => new Request("http://localhost/api/resources/annotations");

beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("ENABLE_RESOURCES", "true"); vi.mocked(getSession).mockResolvedValue({ userId: 3 } as never); });
afterEach(() => vi.unstubAllEnvs());

describe("requireResourcesAccess", () => {
  it("answers 404 when switched off, before reading the session", async () => {
    vi.stubEnv("ENABLE_RESOURCES", "false");
    const result = await requireResourcesAccess(req());
    expect("response" in result && result.response.status).toBe(404);
    expect(getSession).not.toHaveBeenCalled();
  });

  it("refuses the signed out, and hides itself from accounts not approved", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null as never);
    expect(((await requireResourcesAccess(req())) as { response: Response }).response.status).toBe(401);
    for (const resourcesAccess of ["PENDING", "REVOKED"]) {
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ isAdmin: false, resourcesAccess } as never);
      const result = (await requireResourcesAccess(req())) as { response: Response };
      expect(result.response.status).toBe(404);
      expect(result.response.headers.get("X-Robots-Tag")).toContain("noindex");
    }
  });

  it("lets approved students and administrators in", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ isAdmin: false, resourcesAccess: "APPROVED" } as never);
    expect(await requireResourcesAccess(req())).toEqual({ userId: 3 });
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ isAdmin: true, resourcesAccess: "PENDING" } as never);
    expect(await requireResourcesAccess(req())).toEqual({ userId: 3 });
  });
});
