import { prisma } from "@/lib/prisma";
import { toCompactUserMediaUrl } from "@/lib/user-media";
import {
  SYLF_LEFT_MEMBERS_CONVO_NAME,
  SYLF_MEMBER_ROLE_ID,
  SYLF_OFFICIAL_ACCENT_HEX,
  SYLF_OFFICIAL_CATEGORIES,
  SYLF_OFFICIAL_INVITE_CODE,
  SYLF_OFFICIAL_OWNER_USERNAME,
  SYLF_OFFICIAL_ROLES,
  SYLF_OFFICIAL_SERVER_ID,
  SYLF_OFFICIAL_SERVER_NAME,
  SYLF_OFFICIAL_TEXT_CHANNELS,
  SYLF_OWNER_ROLE_ID,
  getOfficialSylfChannel,
  isOfficialSylfOwnerUsername,
  officialChannelConvoName,
} from "../sylf-official-server";
import type { ServerMemberSummary, ServerMessage, StudyServer } from "../types";

const REPLY_PREFIX_RE = /^\[\[reply:([a-zA-Z0-9_-]{1,64})\]\]\n/;
const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const MAX_MESSAGES_PER_CHANNEL = 60;
const MAX_MEMBERS_RETURNED = 80;

export function encodeOfficialMessageContent(content: string, replyToId?: string): string {
  const clean = content.trim();
  if (replyToId && /^[a-zA-Z0-9_-]{1,64}$/.test(replyToId)) {
    return `[[reply:${replyToId}]]\n${clean}`;
  }
  return clean;
}

export function decodeOfficialMessageContent(raw: string): {
  content: string;
  replyToId?: string;
} {
  const match = raw.match(REPLY_PREFIX_RE);
  if (!match) return { content: raw };
  return {
    replyToId: match[1],
    content: raw.slice(match[0].length),
  };
}

export async function resolveSylfOwner(): Promise<{
  id: number;
  username: string;
  name: string | null;
} | null> {
  return prisma.user.findFirst({
    where: {
      username: {
        equals: SYLF_OFFICIAL_OWNER_USERNAME,
        mode: "insensitive",
      },
    },
    select: {
      id: true,
      username: true,
      name: true,
    },
  });
}

async function ensureInternalConversation(
  name: string,
  createdBy: number | null
): Promise<{ id: number; name: string | null; createdAt: Date }> {
  const existing = await prisma.conversation.findFirst({
    where: { name, isGroup: true },
    orderBy: { id: "asc" },
    select: { id: true, name: true, createdAt: true },
  });
  if (existing) return existing;

  return prisma.conversation.create({
    data: {
      name,
      isGroup: true,
      avatarUrl: "sylf-official-channel",
      createdBy: createdBy ?? undefined,
    },
    select: { id: true, name: true, createdAt: true },
  });
}

export async function ensureLeftMembersConversation(
  ownerId: number | null
): Promise<{ id: number }> {
  return ensureInternalConversation(SYLF_LEFT_MEMBERS_CONVO_NAME, ownerId);
}

export async function hasUserLeftSylfServer(userId: number): Promise<boolean> {
  const leftConvo = await prisma.conversation.findFirst({
    where: { name: SYLF_LEFT_MEMBERS_CONVO_NAME, isGroup: true },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (!leftConvo) return false;

  const record = await prisma.conversationParticipant.findUnique({
    where: {
      userId_conversationId: {
        userId,
        conversationId: leftConvo.id,
      },
    },
    select: { id: true },
  });
  return Boolean(record);
}

export async function setSylfServerMembership(
  userId: number,
  action: "leave" | "join"
): Promise<{ joined: boolean }> {
  const owner = await resolveSylfOwner();
  const leftConvo = await ensureLeftMembersConversation(owner?.id ?? null);

  if (action === "leave") {
    await prisma.conversationParticipant.upsert({
      where: {
        userId_conversationId: {
          userId,
          conversationId: leftConvo.id,
        },
      },
      update: {},
      create: {
        userId,
        conversationId: leftConvo.id,
      },
    });
    return { joined: false };
  }

  await prisma.conversationParticipant.deleteMany({
    where: {
      userId,
      conversationId: leftConvo.id,
    },
  });
  return { joined: true };
}

export interface OfficialSylfServerPayload {
  joined: boolean;
  isOwner: boolean;
  ownerUsername: string;
  server: StudyServer | null;
}

async function resolveIsOfficialOwner(
  userId: number,
  username?: string | null
): Promise<boolean> {
  if (typeof username === "string" && username.trim()) {
    return isOfficialSylfOwnerUsername(username);
  }
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true },
  });
  return isOfficialSylfOwnerUsername(u?.username);
}

export async function getOfficialSylfServerPayload(
  viewerUserId: number,
  viewerUsername?: string | null
): Promise<OfficialSylfServerPayload> {
  const isOwner = await resolveIsOfficialOwner(viewerUserId, viewerUsername);
  const left = await hasUserLeftSylfServer(viewerUserId);
  if (left) {
    return {
      joined: false,
      isOwner,
      ownerUsername: SYLF_OFFICIAL_OWNER_USERNAME,
      server: null,
    };
  }

  const owner = await resolveSylfOwner();
  const ownerId = owner?.id ?? -1;

  // Ensure all official text channel conversations exist
  const channelConvos = await Promise.all(
    SYLF_OFFICIAL_TEXT_CHANNELS.map(async (ch) => {
      const convo = await ensureInternalConversation(
        officialChannelConvoName(ch.id),
        owner?.id ?? null
      );
      return { channelId: ch.id, convoId: convo.id, createdAt: convo.createdAt };
    })
  );

  const channelConversationIds: Record<string, number> = {};
  for (const entry of channelConvos) {
    channelConversationIds[entry.channelId] = entry.convoId;
  }

  // Fetch who has left so we exclude them from member counts & roster
  const leftConvo = await prisma.conversation.findFirst({
    where: { name: SYLF_LEFT_MEMBERS_CONVO_NAME, isGroup: true },
    orderBy: { id: "asc" },
    select: { id: true },
  });

  const leftParticipantRows = leftConvo
    ? await prisma.conversationParticipant.findMany({
        where: { conversationId: leftConvo.id },
        select: { userId: true },
      })
    : [];
  const leftUserIds = leftParticipantRows.map((r) => r.userId);
  const memberWhere = leftUserIds.length > 0 ? { id: { notIn: leftUserIds } } : {};
  const twoMinAgo = new Date(Date.now() - ONLINE_WINDOW_MS);

  const [memberCount, onlineCount, memberUsers, messagesPerChannel] = await Promise.all([
    prisma.user.count({ where: memberWhere }),
    prisma.user.count({
      where: {
        ...memberWhere,
        lastSeenAt: { gte: twoMinAgo },
      },
    }),
    prisma.user.findMany({
      where: memberWhere,
      orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
      take: MAX_MEMBERS_RETURNED,
      select: {
        id: true,
        name: true,
        username: true,
        avatarUrl: true,
        hunterRank: true,
        level: true,
        lastSeenAt: true,
        characterConfig: true,
      },
    }),
    Promise.all(
      channelConvos.map(async ({ channelId, convoId }) => {
        const rows = await prisma.message.findMany({
          where: { conversationId: convoId },
          orderBy: { id: "desc" },
          take: MAX_MESSAGES_PER_CHANNEL,
          include: {
            sender: {
              select: {
                id: true,
                name: true,
                username: true,
                avatarUrl: true,
              },
            },
          },
        });
        const formatted: ServerMessage[] = rows.reverse().map((row) => {
          const decoded = decodeOfficialMessageContent(row.content);
          return {
            id: String(row.id),
            channelId,
            authorId: row.senderId,
            authorName: row.sender.name || row.sender.username,
            authorUsername: row.sender.username,
            authorAvatarUrl: toCompactUserMediaUrl(
              row.sender.id,
              "avatar",
              row.sender.avatarUrl
            ),
            content: decoded.content,
            ...(decoded.replyToId ? { replyToId: decoded.replyToId } : {}),
            createdAt: row.createdAt.getTime(),
          };
        });
        return { channelId, messages: formatted };
      })
    ),
  ]);

  // Ensure owner (d4rk) is always present at the top of the returned members list if they haven't left
  let membersList = memberUsers;
  if (owner && !leftUserIds.includes(owner.id) && !memberUsers.some((u) => u.id === owner.id)) {
    const ownerFull = await prisma.user.findUnique({
      where: { id: owner.id },
      select: {
        id: true,
        name: true,
        username: true,
        avatarUrl: true,
        hunterRank: true,
        level: true,
        lastSeenAt: true,
        characterConfig: true,
      },
    });
    if (ownerFull) {
      membersList = [ownerFull, ...memberUsers.slice(0, MAX_MEMBERS_RETURNED - 1)];
    }
  }

  const members: ServerMemberSummary[] = membersList
    .map((u) => {
      const userIsOwner = isOfficialSylfOwnerUsername(u.username) || u.id === ownerId;
      return {
        id: u.id,
        name: u.name,
        username: u.username,
        avatarUrl: toCompactUserMediaUrl(u.id, "avatar", u.avatarUrl),
        hunterRank: u.hunterRank,
        level: u.level,
        isOnline: u.lastSeenAt ? u.lastSeenAt >= twoMinAgo : false,
        roleId: userIsOwner ? SYLF_OWNER_ROLE_ID : SYLF_MEMBER_ROLE_ID,
        characterConfig:
          typeof u.characterConfig === "object" && u.characterConfig !== null && !Array.isArray(u.characterConfig)
            ? (u.characterConfig as Record<string, unknown>)
            : null,
      };
    })
    .sort((a, b) => {
      if (a.roleId === SYLF_OWNER_ROLE_ID && b.roleId !== SYLF_OWNER_ROLE_ID) return -1;
      if (b.roleId === SYLF_OWNER_ROLE_ID && a.roleId !== SYLF_OWNER_ROLE_ID) return 1;
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return (a.name || a.username).localeCompare(b.name || b.username);
    });

  const messagesMap: Record<string, ServerMessage[]> = {};
  for (const entry of messagesPerChannel) {
    messagesMap[entry.channelId] = entry.messages;
  }

  const server: StudyServer = {
    id: SYLF_OFFICIAL_SERVER_ID,
    name: SYLF_OFFICIAL_SERVER_NAME,
    icon: "sylf",
    accentHex: SYLF_OFFICIAL_ACCENT_HEX,
    ownerId,
    ownerUsername: owner?.username ?? SYLF_OFFICIAL_OWNER_USERNAME,
    isOfficial: true,
    inviteCode: SYLF_OFFICIAL_INVITE_CODE,
    roles: SYLF_OFFICIAL_ROLES,
    categories: SYLF_OFFICIAL_CATEGORIES,
    nicknames: {},
    messages: messagesMap,
    memberCount: Math.max(memberCount, members.length),
    onlineCount: Math.max(onlineCount, members.filter((m) => m.isOnline).length),
    members,
    channelConversationIds,
    createdAt: channelConvos[0]?.createdAt.getTime() ?? Date.now(),
  };

  return {
    joined: true,
    isOwner,
    ownerUsername: server.ownerUsername ?? SYLF_OFFICIAL_OWNER_USERNAME,
    server,
  };
}

export async function postOfficialSylfMessage(input: {
  userId: number;
  username?: string | null;
  channelId: string;
  content: string;
  replyToId?: string;
}): Promise<
  | { ok: true; message: ServerMessage }
  | { ok: false; status: number; error: string }
> {
  const channel = getOfficialSylfChannel(input.channelId);
  if (!channel || channel.kind !== "text") {
    return { ok: false, status: 400, error: "Invalid Sylf server channel." };
  }

  const left = await hasUserLeftSylfServer(input.userId);
  if (left) {
    return { ok: false, status: 403, error: "Rejoin the Sylf server to send messages." };
  }

  if (channel.ownerOnly && !(await resolveIsOfficialOwner(input.userId, input.username))) {
    return {
      ok: false,
      status: 403,
      error: `Only the Sylf Owner (@${SYLF_OFFICIAL_OWNER_USERNAME}) can post in #${channel.name}.`,
    };
  }

  const trimmed = input.content.trim();
  if (!trimmed || trimmed.length > 2000) {
    return { ok: false, status: 400, error: "Message must be between 1 and 2000 characters." };
  }

  const owner = await resolveSylfOwner();
  const convo = await ensureInternalConversation(
    officialChannelConvoName(channel.id),
    owner?.id ?? null
  );

  const created = await prisma.message.create({
    data: {
      conversationId: convo.id,
      senderId: input.userId,
      content: encodeOfficialMessageContent(trimmed, input.replyToId),
    },
    include: {
      sender: {
        select: {
          id: true,
          name: true,
          username: true,
          avatarUrl: true,
        },
      },
    },
  });

  const decoded = decodeOfficialMessageContent(created.content);
  return {
    ok: true,
    message: {
      id: String(created.id),
      channelId: channel.id,
      authorId: created.senderId,
      authorName: created.sender.name || created.sender.username,
      authorUsername: created.sender.username,
      authorAvatarUrl: toCompactUserMediaUrl(
        created.sender.id,
        "avatar",
        created.sender.avatarUrl
      ),
      content: decoded.content,
      ...(decoded.replyToId ? { replyToId: decoded.replyToId } : {}),
      createdAt: created.createdAt.getTime(),
    },
  };
}

export async function editOfficialSylfMessage(input: {
  userId: number;
  channelId: string;
  messageId: number;
  content: string;
}): Promise<
  | { ok: true; message: ServerMessage }
  | { ok: false; status: number; error: string }
> {
  const channel = getOfficialSylfChannel(input.channelId);
  if (!channel || channel.kind !== "text") {
    return { ok: false, status: 400, error: "Invalid Sylf server channel." };
  }

  const trimmed = input.content.trim();
  if (!trimmed || trimmed.length > 2000) {
    return { ok: false, status: 400, error: "Message must be between 1 and 2000 characters." };
  }

  const convo = await prisma.conversation.findFirst({
    where: { name: officialChannelConvoName(channel.id), isGroup: true },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (!convo) {
    return { ok: false, status: 404, error: "Channel not found." };
  }

  const existing = await prisma.message.findFirst({
    where: { id: input.messageId, conversationId: convo.id },
    select: { id: true, senderId: true, content: true },
  });
  if (!existing) {
    return { ok: false, status: 404, error: "Message not found." };
  }
  if (existing.senderId !== input.userId) {
    return { ok: false, status: 403, error: "You can only edit your own messages." };
  }

  const prevDecoded = decodeOfficialMessageContent(existing.content);
  const updated = await prisma.message.update({
    where: { id: existing.id },
    data: {
      content: encodeOfficialMessageContent(trimmed, prevDecoded.replyToId),
    },
    include: {
      sender: {
        select: {
          id: true,
          name: true,
          username: true,
          avatarUrl: true,
        },
      },
    },
  });

  const decoded = decodeOfficialMessageContent(updated.content);
  return {
    ok: true,
    message: {
      id: String(updated.id),
      channelId: channel.id,
      authorId: updated.senderId,
      authorName: updated.sender.name || updated.sender.username,
      authorUsername: updated.sender.username,
      authorAvatarUrl: toCompactUserMediaUrl(
        updated.sender.id,
        "avatar",
        updated.sender.avatarUrl
      ),
      content: decoded.content,
      ...(decoded.replyToId ? { replyToId: decoded.replyToId } : {}),
      createdAt: updated.createdAt.getTime(),
      editedAt: Date.now(),
    },
  };
}

export async function deleteOfficialSylfMessage(input: {
  userId: number;
  username?: string | null;
  channelId: string;
  messageId: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const channel = getOfficialSylfChannel(input.channelId);
  if (!channel || channel.kind !== "text") {
    return { ok: false, status: 400, error: "Invalid Sylf server channel." };
  }

  const convo = await prisma.conversation.findFirst({
    where: { name: officialChannelConvoName(channel.id), isGroup: true },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (!convo) {
    return { ok: false, status: 404, error: "Channel not found." };
  }

  const existing = await prisma.message.findFirst({
    where: { id: input.messageId, conversationId: convo.id },
    select: { id: true, senderId: true },
  });
  if (!existing) {
    return { ok: false, status: 404, error: "Message not found." };
  }

  const canDelete =
    existing.senderId === input.userId ||
    (await resolveIsOfficialOwner(input.userId, input.username));
  if (!canDelete) {
    return { ok: false, status: 403, error: "You cannot delete this message." };
  }

  await prisma.message.delete({ where: { id: existing.id } });
  return { ok: true };
}
