/**
 * Study rooms (server): scoped join, occupancy and room chat.
 *
 * A room is a FocusParty with a scope (see lib/study-rooms/contracts.ts).
 * Membership changes go through public.join_or_create_study_room, which
 * authorises the scope, leaves the previous room and finds-or-creates the
 * room atomically. Everything else here is read/append through Prisma.
 */
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { MESSAGES_PER_MINUTE } from "@/lib/message-limits";
import { toCompactUserMediaUrl } from "@/lib/user-media";
import { mapFocusPartyError, pruneStaleFocusRooms } from "@/lib/focus-party-service";
import { deriveMemberTimer } from "@/lib/focus-party-types";
import type { FocusPartyError, FocusPartyResult, FocusTimerState } from "@/lib/focus-party-types";
import { hasUserLeftSylfServer } from "@/lib/social-rooms/server/sylf-official-service";
import { SYLF_OFFICIAL_CATEGORIES, SYLF_OFFICIAL_SERVER_ID } from "@/lib/social-rooms/sylf-official-server";
import {
  isServerRole,
  isStudyRoomChannel,
  studyRoomChannelIds,
  validateCategories,
} from "@/lib/social-rooms/server/study-server-validation";
import type { ServerCategory } from "@/lib/social-rooms/types";
import {
  ROOM_MESSAGE_PAGE_SIZE,
  type JoinStudyRoomResponse,
  type StudyRoomMessageView,
  type StudyRoomOccupancy,
  type StudyRoomOccupant,
  type StudyRoomScope,
} from "../contracts";
import {
  pickListedOccupants,
  roomRowScopeKey,
  scopeToRpcArgs,
  validateRoomMessageContent,
  type OccupancyQuery,
} from "../room-validation";

function fail<T>(code: FocusPartyError["code"], message: string, statusCode: number): FocusPartyResult<T> {
  return { success: false, error: { code, message, statusCode } };
}

/**
 * App-side check that a server scope names a real study-room channel the caller may use.
 * The RPC re-checks membership and channel existence; this adds the official catalogue
 * (not in the database) and private channels (owner/admin only).
 */
async function authorizeServerChannel(
  userId: number,
  serverId: string,
  channelId: string
): Promise<FocusPartyError | null> {
  const notFound: FocusPartyError = { code: "SCOPE_NOT_FOUND", message: "That study room doesn't exist.", statusCode: 404 };
  if (serverId === SYLF_OFFICIAL_SERVER_ID) {
    const known = SYLF_OFFICIAL_CATEGORIES.some((c) => c.channels.some((ch) => ch.id === channelId && isStudyRoomChannel(ch)));
    return known ? null : notFound;
  }
  const row = await prisma.studyServerMember.findUnique({
    where: { serverId_userId: { serverId, userId } },
    select: { role: true, server: { select: { categories: true } } },
  });
  if (!row || !isServerRole(row.role)) return null; // the RPC reports not-a-member / not-found
  const parsed = validateCategories(row.server.categories);
  const visible = studyRoomChannelIds(parsed.ok ? parsed.value : [], row.role);
  return visible.has(channelId) ? null : notFound;
}

/** Finds or creates the room for a scope and puts the caller in it (leaving any previous room). */
export async function joinScopedStudyRoom(
  userId: number,
  scope: StudyRoomScope
): Promise<FocusPartyResult<JoinStudyRoomResponse>> {
  await pruneStaleFocusRooms();
  const args = scopeToRpcArgs(scope);
  try {
    if (scope.kind === "server") {
      const denied = await authorizeServerChannel(userId, scope.serverId, scope.channelId);
      if (denied) return { success: false, error: denied };
    }
    const rows = await prisma.$queryRaw<Array<{ result: { partyId: number; created: boolean } }>>`
      SELECT public.join_or_create_study_room(
        ${userId}::int,
        ${args.kind}::text,
        ${args.conversationId}::int,
        ${args.serverId}::text,
        ${args.channelId}::text,
        NULL::text
      ) AS result
    `;
    const result = rows[0]?.result;
    if (!result || typeof result.partyId !== "number") {
      return fail("INTERNAL_ERROR", "An unexpected error occurred. Please try again.", 500);
    }
    return { success: true, data: { partyId: result.partyId, created: Boolean(result.created) } };
  } catch (err) {
    return { success: false, error: mapFocusPartyError(err) };
  }
}

interface VisibleScopes {
  conversationIds: number[];
  serverId: string | null;
  /** For server scopes: the study-room channels that exist and the caller may see. */
  channelIds: ReadonlySet<string> | null;
}

/** Scope ids the caller may see rooms for, as filters on FocusParty. */
async function resolveVisibleScopes(userId: number, query: OccupancyQuery): Promise<VisibleScopes> {
  if (query.serverId !== undefined) {
    if (query.serverId === SYLF_OFFICIAL_SERVER_ID) {
      const left = await hasUserLeftSylfServer(userId);
      const ids = new Set<string>();
      for (const cat of SYLF_OFFICIAL_CATEGORIES) for (const ch of cat.channels) if (isStudyRoomChannel(ch)) ids.add(ch.id);
      return { conversationIds: [], serverId: left ? null : query.serverId, channelIds: ids };
    }
    const member = await prisma.studyServerMember.findUnique({
      where: { serverId_userId: { serverId: query.serverId, userId } },
      select: { role: true, server: { select: { categories: true } } },
    });
    if (!member || !isServerRole(member.role)) return { conversationIds: [], serverId: null, channelIds: null };
    const parsed = validateCategories(member.server.categories);
    const categories: ServerCategory[] = parsed.ok ? parsed.value : [];
    return { conversationIds: [], serverId: query.serverId, channelIds: studyRoomChannelIds(categories, member.role) };
  }
  const rows = await prisma.conversationParticipant.findMany({
    where: { userId, conversationId: { in: query.conversationIds } },
    select: { conversationId: true },
  });
  return { conversationIds: rows.map((row) => row.conversationId), serverId: null, channelIds: null };
}

/** Active rooms (with who is studying) for the scopes the caller may see. Scopes with no room are omitted. */
export async function getStudyRoomOccupancy(
  userId: number,
  query: OccupancyQuery
): Promise<StudyRoomOccupancy[]> {
  await pruneStaleFocusRooms();
  const visible = await resolveVisibleScopes(userId, query);
  if (visible.conversationIds.length === 0 && !visible.serverId) return [];

  const rooms = await prisma.focusParty.findMany({
    where: {
      disbandedAt: null,
      ...(visible.serverId
        ? { serverId: visible.serverId }
        : { conversationId: { in: visible.conversationIds } }),
    },
    select: {
      id: true,
      name: true,
      conversationId: true,
      serverId: true,
      channelId: true,
      _count: { select: { members: true } },
      members: {
        orderBy: { joinedAt: "asc" },
        take: 40,
        select: { user: { select: { id: true, username: true, name: true, avatarUrl: true } } },
      },
      sessions: {
        where: { endedAt: null },
        take: 1,
        select: {
          members: {
            where: { timerState: { not: "LEFT" } },
            select: { userId: true, timerState: true, accumulatedSeconds: true, currentStartedAt: true },
          },
        },
      },
    },
  });

  const nowMs = Date.now();
  const result: StudyRoomOccupancy[] = [];
  for (const room of rooms) {
    // Rooms of deleted, retyped or private (to this viewer) channels are not listed.
    if (visible.channelIds && (!room.channelId || !visible.channelIds.has(room.channelId))) continue;
    const scopeKey = roomRowScopeKey(room);
    if (!scopeKey) continue;
    const timers = new Map(room.sessions[0]?.members.map((m) => [m.userId, m]) ?? []);
    const occupants: StudyRoomOccupant[] = room.members.map(({ user }) => {
      const timer = timers.get(user.id);
      const timerState: FocusTimerState = timer?.timerState ?? "NOT_STARTED";
      const { liveSeconds } = timer
        ? deriveMemberTimer(timer.accumulatedSeconds, timer.currentStartedAt, timer.timerState, nowMs)
        : { liveSeconds: 0 };
      return {
        userId: user.id,
        username: user.username,
        name: user.name,
        avatarUrl: toCompactUserMediaUrl(user.id, "avatar", user.avatarUrl),
        timerState,
        liveSeconds,
      };
    });
    result.push({
      scopeKey,
      partyId: room.id,
      name: room.name,
      occupants: pickListedOccupants(occupants),
      count: room._count.members,
    });
  }
  return result;
}

const SENDER_SELECT = { id: true, username: true, name: true, avatarUrl: true } as const;

type MessageRow = {
  id: number;
  partyId: number;
  senderId: number;
  content: string;
  createdAt: Date;
  sender: { id: number; username: string; name: string | null; avatarUrl: string | null };
};

function toMessageView(row: MessageRow): StudyRoomMessageView {
  return {
    id: row.id,
    partyId: row.partyId,
    senderId: row.senderId,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    sender: {
      id: row.sender.id,
      username: row.sender.username,
      name: row.sender.name,
      avatarUrl: toCompactUserMediaUrl(row.sender.id, "avatar", row.sender.avatarUrl),
    },
  };
}

async function isPartyMember(userId: number, partyId: number): Promise<boolean> {
  const member = await prisma.focusPartyMember.findUnique({
    where: { partyId_userId: { partyId, userId } },
    select: { id: true },
  });
  return member !== null;
}

const NOT_MEMBER = "You must be a member of this room to use its chat.";

/** Latest page (oldest first), or messages after `afterId`. Members only. */
export async function listStudyRoomMessages(
  userId: number,
  partyId: number,
  afterId?: number
): Promise<FocusPartyResult<StudyRoomMessageView[]>> {
  if (!(await isPartyMember(userId, partyId))) return fail("NOT_PARTY_MEMBER", NOT_MEMBER, 403);

  if (afterId !== undefined) {
    const rows = await prisma.focusPartyMessage.findMany({
      where: { partyId, id: { gt: afterId } },
      orderBy: { id: "asc" },
      take: ROOM_MESSAGE_PAGE_SIZE,
      include: { sender: { select: SENDER_SELECT } },
    });
    return { success: true, data: rows.map(toMessageView) };
  }

  const rows = await prisma.focusPartyMessage.findMany({
    where: { partyId },
    orderBy: { id: "desc" },
    take: ROOM_MESSAGE_PAGE_SIZE,
    include: { sender: { select: SENDER_SELECT } },
  });
  return { success: true, data: rows.reverse().map(toMessageView) };
}

/** Appends a chat message. Members of an active room only; rate limited per sender. */
export async function postStudyRoomMessage(
  userId: number,
  partyId: number,
  content: unknown
): Promise<FocusPartyResult<StudyRoomMessageView>> {
  const checked = validateRoomMessageContent(content);
  if (!checked.ok) return fail("INVALID_REQUEST", checked.reason, 400);

  const membership = await prisma.focusPartyMember.findUnique({
    where: { partyId_userId: { partyId, userId } },
    select: { party: { select: { disbandedAt: true } } },
  });
  if (!membership) return fail("NOT_PARTY_MEMBER", NOT_MEMBER, 403);
  if (membership.party.disbandedAt) return fail("PARTY_DISBANDED", "This room has closed.", 409);

  const limit = await rateLimit(`room-messages:${userId}`, { limit: MESSAGES_PER_MINUTE, windowMs: 60_000 });
  if (!limit.allowed) {
    return fail("RATE_LIMITED", "You're sending messages quickly. Wait a moment.", 429);
  }

  try {
    const row = await prisma.focusPartyMessage.create({
      data: { partyId, senderId: userId, content: checked.content },
      include: { sender: { select: SENDER_SELECT } },
    });
    return { success: true, data: toMessageView(row) };
  } catch (err) {
    return { success: false, error: mapFocusPartyError(err) };
  }
}
