/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  prisma: { userPrivacy: { findUnique: vi.fn() }, user: { findMany: vi.fn() } },
  getSession: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: mocks.prisma }));
vi.mock("@/lib/auth-server", () => ({ getSession: mocks.getSession }));

import { GET } from "@/app/api/world/company/route";

const get = () => GET(new NextRequest("http://localhost/api/world/company"));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSession.mockResolvedValue({ userId: 7 });
  mocks.prisma.userPrivacy.findUnique.mockResolvedValue(null);
  mocks.prisma.user.findMany.mockResolvedValue([]);
});

describe("GET /api/world/company", () => {
  it("needs a session", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect((await get()).status).toBe(401);
    expect(mocks.prisma.user.findMany).not.toHaveBeenCalled();
  });

  it("lists friends by name, and is never cached", async () => {
    mocks.prisma.user.findMany.mockResolvedValue([{ id: 2, name: "Bea", username: "bea1" }, { id: 3, name: null, username: "cal" }]);
    const response = await get();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ me: { id: 7, share: { online: true, session: true } }, friends: [{ id: 2, name: "Bea" }, { id: 3, name: "cal" }] });
  });

  it("asks only for unblocked friends of the signed in person, at most 60, latest seen first", async () => {
    await get();
    const [query] = mocks.prisma.user.findMany.mock.calls[0];
    expect(query.where.OR).toEqual([{ friendshipsAsUser: { some: { friendId: 7 } } }, { friendshipsAsFriend: { some: { userId: 7 } } }]);
    expect(query.where.blockedUsers).toEqual({ none: { blockedId: 7 } });
    expect(query.where.blockedByUsers).toEqual({ none: { userId: 7 } });
    expect(query.take).toBe(60);
    expect(query.orderBy).toEqual({ lastSeenAt: { sort: "desc", nulls: "last" } });
  });

  it("shares nothing that is private", async () => {
    mocks.prisma.userPrivacy.findUnique.mockResolvedValue({ showOnlineStatus: "PRIVATE", showCurrentSession: "FRIENDS" });
    expect((await (await get()).json()).me.share).toEqual({ online: false, session: true });
    mocks.prisma.userPrivacy.findUnique.mockResolvedValue({ showOnlineStatus: "FRIENDS", showCurrentSession: "PRIVATE" });
    expect((await (await get()).json()).me.share).toEqual({ online: true, session: false });
  });
});
