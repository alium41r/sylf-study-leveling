import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { GET as getConversations, POST as postConversation } from "@/app/api/conversations/route";
import { GET as getUnreadSummary } from "@/app/api/social/unread-summary/route";
import {
  SYLF_CHANNEL_CONVO_PREFIX,
  SYLF_OFFICIAL_SERVER_ID,
} from "@/lib/social-rooms/sylf-official-server";
import * as sylfOfficialService from "@/lib/social-rooms/server/sylf-official-service";

vi.mock("@/lib/rate-limit", () => ({
  rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })),
}));

vi.mock("@/lib/block-service", () => ({
  areUsersBlocked: vi.fn(async () => false),
  mayAddToConversation: vi.fn(async () => true),
}));

vi.mock("@/lib/auth-server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth-server")>("@/lib/auth-server");
  return {
    ...actual,
    getSession: vi.fn(),
  };
});

import { getSession } from "@/lib/auth-server";

describe("Social DM list fix & unread-summary API", () => {
  const userId = 101;
  const friendId = 202;
  const token = "test-session-token";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSession).mockResolvedValue({
      userId,
      email: "ali@example.com",
      username: "ali",
    } as Awaited<ReturnType<typeof getSession>>);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /api/conversations includes name: null 1:1 DMs and maps characterConfig", async () => {
    const findManySpy = vi
      .spyOn(prisma.conversationParticipant, "findMany")
      .mockResolvedValue([
        {
          userId,
          lastReadAt: new Date("2026-01-01T00:00:00.000Z"),
          conversation: {
            id: 77,
            name: null,
            avatarUrl: null,
            isGroup: false,
            updatedAt: new Date("2026-01-02T00:00:00.000Z"),
            participants: [
              {
                userId,
                user: {
                  id: userId,
                  name: "Ali",
                  username: "ali",
                  hunterRank: "S",
                  level: 20,
                  avatarUrl: null,
                  activeAvatar: "class_scholar",
                  activeFrame: "frame_default",
                  characterConfig: { avatarShape: "hexagon" },
                  lastSeenAt: new Date(),
                },
              },
              {
                userId: friendId,
                user: {
                  id: friendId,
                  name: "Sam",
                  username: "sam",
                  hunterRank: "A",
                  level: 12,
                  avatarUrl: null,
                  activeAvatar: "class_scholar",
                  activeFrame: "frame_default",
                  characterConfig: { avatarShape: "circle", avatarDecoration: "aura" },
                  lastSeenAt: new Date(),
                },
              },
            ],
            messages: [
              {
                content: "Hey Ali!",
                senderId: friendId,
                createdAt: new Date("2026-01-02T00:00:00.000Z"),
                sender: { id: friendId, name: "Sam", username: "sam" },
              },
            ],
          },
        },
      ] as unknown as Awaited<ReturnType<typeof prisma.conversationParticipant.findMany>>);

    const req = new NextRequest("http://localhost/api/conversations", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const res = await getConversations(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");

    // Verify Prisma filter explicitly allows name: null alongside NOT startsWith prefix
    const queryArg = findManySpy.mock.calls[0]?.[0];
    expect(queryArg?.where).toMatchObject({
      userId,
      conversation: {
        OR: [
          { name: null },
          { NOT: { name: { startsWith: SYLF_CHANNEL_CONVO_PREFIX } } },
        ],
      },
    });
    expect(queryArg?.include).toMatchObject({
      conversation: {
        include: {
          participants: {
            include: {
              user: {
                select: { characterConfig: true },
              },
            },
          },
        },
      },
    });

    const data = await res.json();
    expect(data).toHaveLength(1);
    expect(data[0].id).toBe(77);
    expect(data[0].name).toBe("Sam");
    expect(data[0].hasUnread).toBe(true);
    expect(data[0].participants[1].characterConfig).toEqual({
      avatarShape: "circle",
      avatarDecoration: "aura",
    });
  });

  it("POST /api/conversations checks both participants exist via AND when reusing an existing DM", async () => {
    vi.spyOn(prisma.userPrivacy, "findUnique").mockResolvedValue({
      allowDirectMessages: "PUBLIC",
    } as unknown as Awaited<ReturnType<typeof prisma.userPrivacy.findUnique>>);

    const findFirstSpy = vi
      .spyOn(prisma.conversation, "findFirst")
      .mockResolvedValue({
        id: 88,
        participants: [{ userId }, { userId: friendId }],
      } as unknown as Awaited<ReturnType<typeof prisma.conversation.findFirst>>);

    const req = new NextRequest("http://localhost/api/conversations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ participantIds: [friendId], isGroup: false }),
    });

    const res = await postConversation(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ id: 88, existing: true });

    expect(findFirstSpy.mock.calls[0]?.[0]?.where).toMatchObject({
      isGroup: false,
      AND: [
        { participants: { some: { userId } } },
        { participants: { some: { userId: friendId } } },
        { participants: { every: { userId: { in: [userId, friendId] } } } },
      ],
    });
  });

  it("GET /api/social/unread-summary returns 401 when unauthenticated", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);
    const req = new NextRequest("http://localhost/api/social/unread-summary");
    const res = await getUnreadSummary(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("GET /api/social/unread-summary aggregates unread DMs, group mentions, and server pings", async () => {
    const oldRead = new Date("2026-12-19T00:00:00.000Z");
    const dmLatest = new Date("2026-12-20T01:00:00.000Z");
    const grpLatest = new Date("2026-12-20T02:00:00.000Z");
    const srvPingAt = new Date("2026-12-20T03:00:00.000Z");
    const officialPingAt = new Date("2026-12-20T04:00:00.000Z");

    vi.spyOn(prisma.conversationParticipant, "findMany").mockResolvedValue([
      {
        conversationId: 1,
        lastReadAt: oldRead,
        conversation: {
          id: 1,
          isGroup: false,
          messages: [{ senderId: friendId, createdAt: dmLatest }],
        },
      },
      {
        conversationId: 2,
        lastReadAt: oldRead,
        conversation: {
          id: 2,
          isGroup: true,
          messages: [{ senderId: friendId, createdAt: grpLatest }],
        },
      },
      {
        conversationId: 3,
        lastReadAt: oldRead,
        conversation: {
          id: 3,
          isGroup: true,
          messages: [{ senderId: friendId, createdAt: grpLatest }],
        },
      },
    ] as unknown as Awaited<ReturnType<typeof prisma.conversationParticipant.findMany>>);

    const msgFindManySpy = vi.spyOn(prisma.message, "findMany");
    // Call 1: group mention scan
    msgFindManySpy.mockResolvedValueOnce([
      { conversationId: 2, content: "ping @Ali check this", createdAt: grpLatest },
      // False positive substring "@alison" should NOT count
      { conversationId: 3, content: "hey @alison look", createdAt: grpLatest },
    ] as unknown as Awaited<ReturnType<typeof prisma.message.findMany>>);
    // Call 2: official Sylf channel mention scan
    msgFindManySpy.mockResolvedValueOnce([
      {
        content: "[[reply:12]]\nWelcome @everyone!",
        createdAt: officialPingAt,
        conversation: { name: `${SYLF_CHANNEL_CONVO_PREFIX}sylf-ch-announcements` },
      },
    ] as unknown as Awaited<ReturnType<typeof prisma.message.findMany>>);

    vi.spyOn(prisma.studyServerMember, "findMany").mockResolvedValue([
      { serverId: "srv-1" },
    ] as unknown as Awaited<ReturnType<typeof prisma.studyServerMember.findMany>>);

    vi.spyOn(prisma.studyServerMessage, "findMany").mockResolvedValue([
      {
        serverId: "srv-1",
        channelId: "ch-gen",
        content: "yo @here study session",
        createdAt: srvPingAt,
      },
    ] as unknown as Awaited<ReturnType<typeof prisma.studyServerMessage.findMany>>);

    vi.spyOn(sylfOfficialService, "hasUserLeftSylfServer").mockResolvedValue(false);

    const req = new NextRequest("http://localhost/api/social/unread-summary", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const res = await getUnreadSummary(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");

    const data = await res.json();
    expect(data.unreadDmCount).toBe(1);
    expect(data.groupPingCount).toBe(1);
    expect(data.serverPings).toEqual([
      {
        serverId: "srv-1",
        channelId: "ch-gen",
        latestPingAt: srvPingAt.toISOString(),
      },
      {
        serverId: SYLF_OFFICIAL_SERVER_ID,
        channelId: "sylf-ch-announcements",
        latestPingAt: officialPingAt.toISOString(),
      },
    ]);
  });
});
