import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth-server";
import {
  SYLF_CHANNEL_CONVO_PREFIX,
  SYLF_LEFT_MEMBERS_CONVO_NAME,
  SYLF_OFFICIAL_SERVER_ID,
} from "@/lib/social-rooms/sylf-official-server";
import {
  decodeOfficialMessageContent,
  hasUserLeftSylfServer,
} from "@/lib/social-rooms/server/sylf-official-service";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_MESSAGES_SCAN = 200;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildMentionRegex(username: string): RegExp {
  const tokens = ["@everyone", "@here"];
  const trimmed = username.trim();
  if (trimmed.length > 0) {
    tokens.push(`@${escapeRegExp(trimmed)}`);
  }
  // Match mention at start or preceded by a non-word char, and not followed by a word char.
  return new RegExp(`(?:^|[^\\w])(?:${tokens.join("|")})(?![\\w])`, "i");
}

/**
 * GET /api/social/unread-summary
 * Returns lightweight unread indicators for the authenticated user:
 * - unreadDmCount: 1:1 DMs with latest message newer than lastReadAt from someone else
 * - groupPingCount: group chats with unread messages mentioning @username, @everyone, or @here
 * - serverPings: latest mention timestamp per server/channel in the last 7 days
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const userId = session.userId;
    const username = session.username ?? "";
    const mentionRegex = buildMentionRegex(username);
    const sevenDaysAgo = new Date(Date.now() - SEVEN_DAYS_MS);

    const mentionContainsFilters = [
      { content: { contains: "@everyone", mode: "insensitive" as const } },
      { content: { contains: "@here", mode: "insensitive" as const } },
      ...(username.trim().length > 0
        ? [{ content: { contains: `@${username.trim()}`, mode: "insensitive" as const } }]
        : []),
    ];

    // 1. User's DM and Group participations (excluding internal official-server channel rows)
    const participations = await prisma.conversationParticipant.findMany({
      where: {
        userId,
        conversation: {
          OR: [
            { name: null },
            { NOT: { name: { startsWith: SYLF_CHANNEL_CONVO_PREFIX } } },
          ],
        },
      },
      select: {
        conversationId: true,
        lastReadAt: true,
        conversation: {
          select: {
            id: true,
            isGroup: true,
            messages: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                senderId: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });

    let unreadDmCount = 0;
    const groupLastReadById = new Map<number, Date>();

    for (const pr of participations) {
      const conv = pr.conversation;
      const latest = conv.messages[0];
      if (!conv.isGroup) {
        if (latest && latest.senderId !== userId && latest.createdAt > pr.lastReadAt) {
          unreadDmCount += 1;
        }
      } else if (latest && latest.createdAt > pr.lastReadAt) {
        groupLastReadById.set(conv.id, pr.lastReadAt);
      }
    }

    // 2. Group chat mentions among unread messages
    let groupPingCount = 0;
    if (groupLastReadById.size > 0) {
      let minLastReadAt: Date | null = null;
      for (const dt of groupLastReadById.values()) {
        if (!minLastReadAt || dt < minLastReadAt) minLastReadAt = dt;
      }

      const groupMentionMessages = await prisma.message.findMany({
        where: {
          conversationId: { in: Array.from(groupLastReadById.keys()) },
          senderId: { not: userId },
          createdAt: { gt: minLastReadAt ?? sevenDaysAgo },
          OR: mentionContainsFilters,
        },
        orderBy: { createdAt: "desc" },
        take: MAX_MESSAGES_SCAN,
        select: {
          conversationId: true,
          content: true,
          createdAt: true,
        },
      });

      const pingedGroupIds = new Set<number>();
      for (const msg of groupMentionMessages) {
        if (pingedGroupIds.has(msg.conversationId)) continue;
        const lastReadAt = groupLastReadById.get(msg.conversationId);
        if (!lastReadAt || msg.createdAt <= lastReadAt) continue;
        if (mentionRegex.test(msg.content)) {
          pingedGroupIds.add(msg.conversationId);
        }
      }
      groupPingCount = pingedGroupIds.size;
    }

    // 3. Recent server mentions across user's joined study servers
    const latestPingByChannel = new Map<string, { serverId: string; channelId: string; latestPingAt: Date }>();

    const recordPing = (serverId: string, channelId: string, createdAt: Date) => {
      const key = `${serverId}:${channelId}`;
      const existing = latestPingByChannel.get(key);
      if (!existing || createdAt > existing.latestPingAt) {
        latestPingByChannel.set(key, { serverId, channelId, latestPingAt: createdAt });
      }
    };

    const memberships = await prisma.studyServerMember.findMany({
      where: { userId },
      select: { serverId: true },
    });

    if (memberships.length > 0) {
      const serverIds = memberships.map((m) => m.serverId);
      const serverMessages = await prisma.studyServerMessage.findMany({
        where: {
          serverId: { in: serverIds },
          deletedAt: null,
          senderId: { not: userId },
          createdAt: { gte: sevenDaysAgo },
          OR: mentionContainsFilters,
        },
        orderBy: { createdAt: "desc" },
        take: MAX_MESSAGES_SCAN,
        select: {
          serverId: true,
          channelId: true,
          content: true,
          createdAt: true,
        },
      });

      for (const msg of serverMessages) {
        if (mentionRegex.test(msg.content)) {
          recordPing(msg.serverId, msg.channelId, msg.createdAt);
        }
      }
    }

    // 4. Recent mentions in Official Sylf server channels (if user hasn't left)
    const leftOfficial = await hasUserLeftSylfServer(userId);
    if (!leftOfficial) {
      const officialMessages = await prisma.message.findMany({
        where: {
          senderId: { not: userId },
          createdAt: { gte: sevenDaysAgo },
          conversation: {
            name: {
              startsWith: SYLF_CHANNEL_CONVO_PREFIX,
              not: SYLF_LEFT_MEMBERS_CONVO_NAME,
            },
          },
          OR: mentionContainsFilters,
        },
        orderBy: { createdAt: "desc" },
        take: MAX_MESSAGES_SCAN,
        select: {
          content: true,
          createdAt: true,
          conversation: {
            select: { name: true },
          },
        },
      });

      for (const msg of officialMessages) {
        const convoName = msg.conversation.name;
        if (!convoName || !convoName.startsWith(SYLF_CHANNEL_CONVO_PREFIX)) continue;
        const channelId = convoName.slice(SYLF_CHANNEL_CONVO_PREFIX.length);
        if (!channelId) continue;
        const { content } = decodeOfficialMessageContent(msg.content);
        if (mentionRegex.test(content)) {
          recordPing(SYLF_OFFICIAL_SERVER_ID, channelId, msg.createdAt);
        }
      }
    }

    const serverPings = Array.from(latestPingByChannel.values()).map((entry) => ({
      serverId: entry.serverId,
      channelId: entry.channelId,
      latestPingAt: entry.latestPingAt.toISOString(),
    }));

    return NextResponse.json(
      {
        unreadDmCount,
        groupPingCount,
        serverPings,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("GET /api/social/unread-summary error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
