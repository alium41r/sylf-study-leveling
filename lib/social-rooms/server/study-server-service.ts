import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toCompactUserMediaUrl } from "@/lib/user-media";
import { isVisible } from "@/lib/privacy";
import { Relationship } from "@/lib/privacy-types";
import {
  MAX_OWNED_SERVERS,
  MAX_SERVER_CHANNELS,
  MAX_SERVER_MEMBERS,
  SERVER_MESSAGE_PAGE_SIZE,
  type ServerBanSummary,
  type CreateServerRequest,
  type ImportServersRequest,
  type StudyServerRole,
  type StudyServerView,
  type UpdateServerRequest,
} from "../server-api-contracts";
import type {
  ServerCategory,
  ServerChannel,
  ServerChannelKind,
  ServerMemberSummary,
  ServerMessage,
  ServerRole,
} from "../types";
import {
  MAX_SERVER_CATEGORIES,
  canDeleteMessage,
  canDeleteServer,
  canEditMessage,
  canKickMember,
  canPostInChannel,
  canSeeChannel,
  canManageServer,
  countChannels,
  defaultCategories,
  defaultRoles,
  filterCategoriesForRole,
  findChannel,
  generateInviteCode,
  isServerRole,
  isValidId,
  isValidInviteCode,
  normalizeInviteCode,
  parseDbInt,
  removedStudyRoomChannelIds,
  sanitizeAccentHex,
  sanitizeDescription,
  sanitizeIcon,
  sanitizeNickname,
  sanitizeServerName,
  sanitizeTopic,
  slowmodeWaitSeconds,
  validateCategories,
  validateCategoryName,
  validateChannelKind,
  validateChannelName,
  validateMessageContent,
  validateRoles,
} from "./study-server-validation";

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const ok = <T>(value: T): ServiceResult<T> => ({ ok: true, value });
const fail = (status: number, error: string): { ok: false; status: number; error: string } => ({
  ok: false,
  status,
  error,
});

const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const MAX_MEMBERS_RETURNED = 80;
const MAX_SERVERS_LISTED = 60;
const NOT_FOUND = "Server not found.";

const USER_SELECT = {
  id: true,
  name: true,
  username: true,
  avatarUrl: true,
  hunterRank: true,
  level: true,
  lastSeenAt: true,
  characterConfig: true,
  privacy: { select: { showCurrentSession: true, showOnlineStatus: true, showRank: true } },
} as const;

const SENDER_SELECT = { id: true, name: true, username: true, avatarUrl: true } as const;

type ServerRow = {
  id: string;
  name: string;
  icon: string | null;
  accentHex: string | null;
  description: string | null;
  ownerId: number;
  inviteCode: string;
  categories: Prisma.JsonValue;
  roles: Prisma.JsonValue;
  nicknames: Prisma.JsonValue;
  createdAt: Date;
};

const asJson = (value: unknown): Prisma.InputJsonValue => value as Prisma.InputJsonValue;

function readCategories(json: Prisma.JsonValue): ServerCategory[] {
  const parsed = validateCategories(json);
  return parsed.ok ? parsed.value : [];
}

function readRoles(json: Prisma.JsonValue): ServerRole[] {
  const parsed = validateRoles(json);
  return parsed.ok ? parsed.value : defaultRoles();
}

function readNicknames(json: Prisma.JsonValue): Record<number, string> {
  const out: Record<number, string> = {};
  if (json && typeof json === "object" && !Array.isArray(json)) {
    for (const [k, v] of Object.entries(json)) {
      if (typeof v === "string" && /^\d+$/.test(k)) out[Number(k)] = v;
    }
  }
  return out;
}

// ─── Mapping ────────────────────────────────────────────────────

type MemberUser = {
  id: number;
  name: string | null;
  username: string;
  avatarUrl: string | null;
  hunterRank: string | null;
  level: number | null;
  lastSeenAt: Date | null;
  characterConfig: Prisma.JsonValue;
  privacy?: { showCurrentSession: string; showOnlineStatus: string; showRank: string } | null;
};

/** Start times of running study sessions, one query for all `userIds` (same rules as the friends list). */
async function readActiveSessions(userIds: number[]): Promise<Map<number, Date>> {
  const out = new Map<number, Date>();
  if (userIds.length === 0) return out;
  const now = Date.now();
  const threeMinAgo = new Date(now - 3 * 60 * 1000);
  const twelveHoursAgo = new Date(now - 12 * 3600 * 1000);
  try {
    const rows = await prisma.$queryRaw<Array<{ userId: number; startedAt: Date }>>`
      SELECT "userId", MAX("startedAt") AS "startedAt"
      FROM "StudySession"
      WHERE "userId" = ANY(${userIds}::int[])
        AND "endedAt" IS NULL
        AND (
          "executionState" = 'RUNNING'
          OR (
            "executionState" IS NULL
            AND ("startedAt" >= ${threeMinAgo} OR ("durationSeconds" > 0 AND "startedAt" >= ${twelveHoursAgo}))
          )
        )
      GROUP BY "userId"
    `;
    for (const row of rows) out.set(Number(row.userId), new Date(row.startedAt));
  } catch (error) {
    console.error("study server active sessions error:", error);
  }
  return out;
}

/** Which of `userIds` are friends of `viewerId`: one batched query for the whole member list. */
async function readFriendIds(viewerId: number, userIds: number[]): Promise<Set<number>> {
  const others = userIds.filter((id) => id !== viewerId);
  const out = new Set<number>();
  if (others.length === 0) return out;
  const rows = await prisma.friendship.findMany({
    where: {
      OR: [
        { userId: viewerId, friendId: { in: others } },
        { friendId: viewerId, userId: { in: others } },
      ],
    },
    select: { userId: true, friendId: true },
  });
  for (const row of rows) out.add(row.userId === viewerId ? row.friendId : row.userId);
  return out;
}

/** Viewer ↔ member relationship: self, friend, otherwise fellow server member (GROUP). */
function relationshipTo(userId: number, viewerId: number, friendIds: ReadonlySet<number>): Relationship {
  if (userId === viewerId) return Relationship.SELF;
  return friendIds.has(userId) ? Relationship.FRIEND : Relationship.GROUP;
}

function toMemberSummary(
  user: MemberUser,
  role: string,
  onlineSince: Date,
  activeSessions: ReadonlyMap<number, Date>,
  relationship: Relationship
): ServerMemberSummary {
  const canSeeSession = isVisible(user.privacy?.showCurrentSession ?? "PUBLIC", relationship);
  const canSeeOnline = isVisible(user.privacy?.showOnlineStatus ?? "PUBLIC", relationship);
  const canSeeRank = isVisible(user.privacy?.showRank ?? "PUBLIC", relationship);
  const startedAt = canSeeSession ? activeSessions.get(user.id) ?? null : null;
  const cfg = user.characterConfig;
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    avatarUrl: toCompactUserMediaUrl(user.id, "avatar", user.avatarUrl),
    hunterRank: canSeeRank ? user.hunterRank : null,
    level: canSeeRank ? user.level : null,
    isOnline: canSeeOnline && user.lastSeenAt ? user.lastSeenAt >= onlineSince : false,
    isStudying: startedAt !== null,
    activeSessionStartedAt: startedAt ? startedAt.toISOString() : null,
    roleId: role,
    characterConfig:
      cfg && typeof cfg === "object" && !Array.isArray(cfg) ? (cfg as Record<string, unknown>) : null,
  };
}

const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, member: 2 };

async function buildView(
  server: ServerRow,
  myRole: StudyServerRole,
  viewerId: number,
  owner?: { username: string } | null
): Promise<StudyServerView> {
  const onlineSince = new Date(Date.now() - ONLINE_WINDOW_MS);
  const [memberCount, onlineCount, memberRows, ownerUser] = await Promise.all([
    prisma.studyServerMember.count({ where: { serverId: server.id } }),
    prisma.studyServerMember.count({
      where: { serverId: server.id, user: { lastSeenAt: { gte: onlineSince } } },
    }),
    prisma.studyServerMember.findMany({
      where: { serverId: server.id },
      orderBy: [{ user: { lastSeenAt: { sort: "desc", nulls: "last" } } }, { id: "asc" }],
      take: MAX_MEMBERS_RETURNED,
      select: { role: true, nickname: true, user: { select: USER_SELECT } },
    }),
    owner ? Promise.resolve(owner) : prisma.user.findUnique({ where: { id: server.ownerId }, select: { username: true } }),
  ]);

  const memberIds = memberRows.map((r) => r.user.id);
  const [activeSessions, friendIds] = await Promise.all([
    readActiveSessions(memberIds),
    readFriendIds(viewerId, memberIds),
  ]);
  // Per-member nicknames are authoritative; the legacy JSON map is only a fallback.
  const nicknames = readNicknames(server.nicknames);
  for (const row of memberRows) {
    if (row.nickname) nicknames[row.user.id] = row.nickname;
    else delete nicknames[row.user.id];
  }

  const members = memberRows
    .map((row) =>
      toMemberSummary(row.user, row.role, onlineSince, activeSessions, relationshipTo(row.user.id, viewerId, friendIds))
    )
    .sort((a, b) => {
      const ro = (ROLE_ORDER[a.roleId] ?? 3) - (ROLE_ORDER[b.roleId] ?? 3);
      if (ro !== 0) return ro;
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return (a.name || a.username).localeCompare(b.name || b.username);
    });

  return {
    id: server.id,
    name: server.name,
    ...(server.icon ? { icon: server.icon } : {}),
    ...(server.accentHex ? { accentHex: server.accentHex } : {}),
    description: server.description,
    ownerId: server.ownerId,
    ...(ownerUser ? { ownerUsername: ownerUser.username } : {}),
    inviteCode: server.inviteCode,
    roles: readRoles(server.roles),
    // Private channels are hidden from plain members.
    categories: filterCategoriesForRole(readCategories(server.categories), myRole),
    nicknames,
    messages: {},
    memberCount,
    onlineCount,
    members,
    createdAt: server.createdAt.getTime(),
    myRole,
  };
}

function toServerMessage(row: {
  id: number;
  channelId: string;
  senderId: number;
  content: string;
  replyToId: number | null;
  editedAt: Date | null;
  createdAt: Date;
  sender: { id: number; name: string | null; username: string; avatarUrl: string | null };
}): ServerMessage {
  return {
    id: String(row.id),
    channelId: row.channelId,
    authorId: row.senderId,
    authorName: row.sender.name || row.sender.username,
    authorUsername: row.sender.username,
    authorAvatarUrl: toCompactUserMediaUrl(row.sender.id, "avatar", row.sender.avatarUrl),
    content: row.content,
    ...(row.replyToId ? { replyToId: String(row.replyToId) } : {}),
    createdAt: row.createdAt.getTime(),
    ...(row.editedAt ? { editedAt: row.editedAt.getTime() } : {}),
  };
}

// ─── Access ─────────────────────────────────────────────────────

async function getMemberRole(serverId: string, userId: number): Promise<StudyServerRole | null> {
  const row = await prisma.studyServerMember.findUnique({
    where: { serverId_userId: { serverId, userId } },
    select: { role: true },
  });
  return row && isServerRole(row.role) ? row.role : null;
}

/** Loads a server the caller belongs to; non-members get the same 404 as a missing server. */
async function loadForMember(
  serverId: string,
  userId: number
): Promise<ServiceResult<{ server: ServerRow; role: StudyServerRole }>> {
  if (!isValidId(serverId)) return fail(404, NOT_FOUND);
  const role = await getMemberRole(serverId, userId);
  if (!role) return fail(404, NOT_FOUND);
  const server = await prisma.studyServer.findUnique({ where: { id: serverId } });
  if (!server) return fail(404, NOT_FOUND);
  return ok({ server, role });
}

async function loadForManager(serverId: string, userId: number) {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  if (!canManageServer(loaded.value.role)) {
    return fail(403, "Only the owner or an admin can do that.");
  }
  return loaded;
}

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

// ─── Servers ────────────────────────────────────────────────────

export async function listServersForUser(userId: number): Promise<StudyServerView[]> {
  const memberships = await prisma.studyServerMember.findMany({
    where: { userId },
    orderBy: { joinedAt: "asc" },
    take: MAX_SERVERS_LISTED,
    select: { role: true, server: true },
  });
  return Promise.all(
    memberships.map((m) => buildView(m.server, isServerRole(m.role) ? m.role : "member", userId))
  );
}

async function createServerRecord(
  userId: number,
  input: {
    id: string;
    name: string;
    icon: string | null;
    accentHex: string | null;
    description: string | null;
    categories: ServerCategory[];
    roles: ServerRole[];
  }
): Promise<ServerRow> {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      return await prisma.studyServer.create({
        data: {
          id: input.id,
          name: input.name,
          icon: input.icon,
          accentHex: input.accentHex,
          description: input.description,
          ownerId: userId,
          inviteCode: generateInviteCode(),
          categories: asJson(input.categories),
          roles: asJson(input.roles),
          nicknames: {},
          members: { create: { userId, role: "owner" } },
        },
      });
    } catch (error) {
      // Only an invite-code collision is retried; an id collision means the server exists.
      const target = String((error as { meta?: { target?: unknown } })?.meta?.target ?? "");
      if (!isUniqueViolation(error) || !target.includes("inviteCode")) throw error;
    }
  }
  throw new Error("Could not allocate an invite code");
}

async function ownedServerCount(userId: number): Promise<number> {
  return prisma.studyServer.count({ where: { ownerId: userId } });
}

export async function createServer(
  userId: number,
  body: Partial<CreateServerRequest>
): Promise<ServiceResult<StudyServerView>> {
  const name = sanitizeServerName(body.name);
  if (!name.ok) return fail(400, name.error);

  let categories: ServerCategory[];
  if (body.categories === undefined) {
    categories = defaultCategories(() => crypto.randomUUID().slice(0, 8));
  } else {
    const parsed = validateCategories(body.categories);
    if (!parsed.ok) return fail(400, parsed.error);
    categories = parsed.value.length ? parsed.value : defaultCategories(() => crypto.randomUUID().slice(0, 8));
  }
  const roles = validateRoles(body.roles);
  if (!roles.ok) return fail(400, roles.error);

  if ((await ownedServerCount(userId)) >= MAX_OWNED_SERVERS) {
    return fail(409, `You can own at most ${MAX_OWNED_SERVERS} servers.`);
  }

  const server = await createServerRecord(userId, {
    id: crypto.randomUUID(),
    name: name.value,
    icon: sanitizeIcon(body.icon),
    accentHex: sanitizeAccentHex(body.accentHex),
    description: sanitizeDescription(body.description),
    categories,
    roles: roles.value,
  });
  return ok(await buildView(server, "owner", userId));
}

/** Imports legacy localStorage servers once. Idempotent: the new id is derived from the legacy id. */
export async function importServers(
  userId: number,
  body: Partial<ImportServersRequest>
): Promise<ServiceResult<{ servers: StudyServerView[]; idMap: Record<string, string> }>> {
  if (!Array.isArray(body.servers)) return fail(400, "servers must be a list.");
  const owned = await ownedServerCount(userId);
  let created = 0;
  const idMap: Record<string, string> = {};
  const views: StudyServerView[] = [];

  for (const legacy of body.servers.slice(0, MAX_OWNED_SERVERS)) {
    if (!legacy || typeof legacy !== "object" || typeof legacy.id !== "string") continue;
    const newId = `imp-${userId}-${legacy.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)}`;
    const existing = await prisma.studyServer.findUnique({ where: { id: newId } });
    if (existing) {
      if (existing.ownerId === userId) {
        idMap[legacy.id] = existing.id;
        views.push(await buildView(existing, "owner", userId));
      }
      continue;
    }
    if (owned + created >= MAX_OWNED_SERVERS) continue;
    const name = sanitizeServerName(legacy.name);
    if (!name.ok) continue;
    const cats = validateCategories(legacy.categories);
    const roles = validateRoles(legacy.roles);
    let server: ServerRow;
    try {
      server = await createServerRecord(userId, {
        id: newId,
        name: name.value,
        icon: sanitizeIcon(legacy.icon),
        accentHex: sanitizeAccentHex(legacy.accentHex),
        description: null,
        categories: cats.ok && cats.value.length ? cats.value : defaultCategories(() => crypto.randomUUID().slice(0, 8)),
        roles: roles.ok ? roles.value : defaultRoles(),
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // A concurrent import created it first: treat as already imported.
      const raced = await prisma.studyServer.findUnique({ where: { id: newId } });
      if (raced && raced.ownerId === userId) {
        idMap[legacy.id] = raced.id;
        views.push(await buildView(raced, "owner", userId));
      }
      continue;
    }
    created += 1;
    idMap[legacy.id] = server.id;
    views.push(await buildView(server, "owner", userId));
  }
  return ok({ servers: views, idMap });
}

export async function getServer(userId: number, serverId: string): Promise<ServiceResult<StudyServerView>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  return ok(await buildView(loaded.value.server, loaded.value.role, userId));
}

export async function joinServerByInvite(
  userId: number,
  rawCode: unknown
): Promise<ServiceResult<{ server: StudyServerView; alreadyMember: boolean }>> {
  const code = normalizeInviteCode(rawCode);
  if (!isValidInviteCode(code)) return fail(400, "That invite code isn't valid.");
  const server = await prisma.studyServer.findUnique({ where: { inviteCode: code } });
  if (!server) return fail(404, "No server matches that invite code.");

  const existing = await getMemberRole(server.id, userId);
  if (existing) return ok({ server: await buildView(server, existing, userId), alreadyMember: true });

  const banned = await prisma.studyServerBan.findUnique({
    where: { serverId_userId: { serverId: server.id, userId } },
    select: { id: true },
  });
  if (banned) return fail(403, "You were removed from this server.");

  // Count-then-insert can overshoot MAX_SERVER_MEMBERS by a few under concurrent joins; acceptable for a soft ceiling.
  if ((await prisma.studyServerMember.count({ where: { serverId: server.id } })) >= MAX_SERVER_MEMBERS) {
    return fail(409, "This server is full.");
  }
  try {
    await prisma.studyServerMember.create({ data: { serverId: server.id, userId, role: "member" } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error; // joined concurrently: treat as success
  }
  return ok({ server: await buildView(server, "member", userId), alreadyMember: false });
}

export async function updateServer(
  userId: number,
  serverId: string,
  body: Partial<UpdateServerRequest>
): Promise<ServiceResult<StudyServerView>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  const data: Prisma.StudyServerUpdateInput = {};

  if (body.name !== undefined) {
    const name = sanitizeServerName(body.name);
    if (!name.ok) return fail(400, name.error);
    data.name = name.value;
  }
  if (body.icon !== undefined) data.icon = sanitizeIcon(body.icon);
  if (body.accentHex !== undefined) data.accentHex = sanitizeAccentHex(body.accentHex);
  if (body.description !== undefined) data.description = sanitizeDescription(body.description);
  if (body.categories !== undefined) {
    const cats = validateCategories(body.categories);
    if (!cats.ok) return fail(400, cats.error);
    data.categories = asJson(cats.value);
  }
  if (body.roles !== undefined) {
    const roles = validateRoles(body.roles);
    if (!roles.ok) return fail(400, roles.error);
    data.roles = asJson(roles.value);
  }

  const updated = await prisma.studyServer.update({ where: { id: serverId }, data });
  if (data.categories !== undefined) {
    await disbandStudyRooms(
      serverId,
      removedStudyRoomChannelIds(readCategories(loaded.value.server.categories), readCategories(updated.categories))
    );
  }
  return ok(await buildView(updated, loaded.value.role, userId));
}

export async function deleteServer(userId: number, serverId: string): Promise<ServiceResult<true>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  if (!canDeleteServer(loaded.value.role)) return fail(403, "Only the owner can delete a server.");
  await prisma.studyServer.delete({ where: { id: serverId } });
  return ok(true);
}

export async function leaveServer(userId: number, serverId: string): Promise<ServiceResult<true>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  if (loaded.value.role === "owner") {
    return fail(409, "Owners can't leave their own server. Delete it instead.");
  }
  await prisma.studyServerMember.deleteMany({ where: { serverId, userId } });
  return ok(true);
}

// ─── Channels ───────────────────────────────────────────────────

/**
 * Closes the active study rooms of removed channels (members are moved out via
 * leave_focus_party inside public.disband_study_rooms). Best effort: a failure is
 * logged and the channel is already gone, so its room can no longer be joined.
 */
async function disbandStudyRooms(serverId: string, channelIds: string[]): Promise<void> {
  if (channelIds.length === 0) return;
  try {
    await prisma.$queryRaw`SELECT public.disband_study_rooms(${serverId}::text, ${channelIds}::text[])`;
  } catch (error) {
    console.error("study server disband rooms error:", error);
  }
}

async function saveCategories(serverId: string, categories: ServerCategory[]): Promise<ServerRow> {
  return prisma.studyServer.update({ where: { id: serverId }, data: { categories: asJson(categories) } });
}

export async function createChannel(
  userId: number,
  serverId: string,
  body: { name?: unknown; kind?: unknown; categoryId?: unknown; categoryName?: unknown; topic?: unknown }
): Promise<ServiceResult<StudyServerView>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  const name = validateChannelName(body.name);
  if (!name.ok) return fail(400, name.error);
  const kind = validateChannelKind(body.kind);
  if (!kind.ok) return fail(400, kind.error);

  const categories = readCategories(loaded.value.server.categories);
  if (countChannels(categories) >= MAX_SERVER_CHANNELS) {
    return fail(409, `A server can have at most ${MAX_SERVER_CHANNELS} channels.`);
  }

  let category: ServerCategory | undefined;
  if (typeof body.categoryId === "string") {
    category = categories.find((c) => c.id === body.categoryId);
    if (!category) return fail(404, "Category not found.");
  } else if (body.categoryName !== undefined) {
    const catName = validateCategoryName(body.categoryName);
    if (!catName.ok) return fail(400, catName.error);
    category = categories.find((c) => c.name.toLowerCase() === catName.value.toLowerCase());
    if (!category) {
      if (categories.length >= MAX_SERVER_CATEGORIES) return fail(409, "Too many categories.");
      category = { id: `cat-${crypto.randomUUID().slice(0, 8)}`, name: catName.value, channels: [] };
      categories.push(category);
    }
  } else {
    category = categories[0];
    if (!category) {
      category = { id: `cat-${crypto.randomUUID().slice(0, 8)}`, name: "Channels", channels: [] };
      categories.push(category);
    }
  }

  const topic = sanitizeTopic(body.topic);
  category.channels.push({
    id: `ch-${crypto.randomUUID().slice(0, 8)}`,
    name: name.value,
    kind: kind.value as ServerChannelKind,
    ...(topic ? { topic } : {}),
  });
  const saved = await saveCategories(serverId, categories);
  return ok(await buildView(saved, loaded.value.role, userId));
}

export async function renameChannel(
  userId: number,
  serverId: string,
  body: { channelId?: unknown; name?: unknown; topic?: unknown }
): Promise<ServiceResult<StudyServerView>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  if (typeof body.channelId !== "string") return fail(400, "channelId is required.");
  const categories = readCategories(loaded.value.server.categories);
  const found = findChannel(categories, body.channelId);
  if (!found) return fail(404, "Channel not found.");

  if (body.name !== undefined) {
    const name = validateChannelName(body.name);
    if (!name.ok) return fail(400, name.error);
    found.channel.name = name.value;
  }
  if (body.topic !== undefined) {
    const topic = sanitizeTopic(body.topic);
    if (topic) found.channel.topic = topic;
    else delete found.channel.topic;
  }
  const saved = await saveCategories(serverId, categories);
  return ok(await buildView(saved, loaded.value.role, userId));
}

/** Messages of a deleted text channel stay in the table (unreachable through the API). */
export async function deleteChannel(
  userId: number,
  serverId: string,
  channelId: string
): Promise<ServiceResult<StudyServerView>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  const categories = readCategories(loaded.value.server.categories);
  const found = findChannel(categories, channelId);
  if (!found) return fail(404, "Channel not found.");
  found.category.channels = found.category.channels.filter((c) => c.id !== channelId);
  const saved = await saveCategories(serverId, categories);
  if (found.channel.kind !== "text") await disbandStudyRooms(serverId, [channelId]);
  return ok(await buildView(saved, loaded.value.role, userId));
}

// ─── Members ────────────────────────────────────────────────────

export async function listMembers(
  userId: number,
  serverId: string
): Promise<ServiceResult<ServerMemberSummary[]>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  const onlineSince = new Date(Date.now() - ONLINE_WINDOW_MS);
  const rows = await prisma.studyServerMember.findMany({
    where: { serverId },
    orderBy: [{ user: { lastSeenAt: { sort: "desc", nulls: "last" } } }, { id: "asc" }],
    take: 500,
    select: { role: true, user: { select: USER_SELECT } },
  });
  const memberIds = rows.map((r) => r.user.id);
  const [activeSessions, friendIds] = await Promise.all([
    readActiveSessions(memberIds),
    readFriendIds(userId, memberIds),
  ]);
  const members = rows
    .map((r) =>
      toMemberSummary(r.user, r.role, onlineSince, activeSessions, relationshipTo(r.user.id, userId, friendIds))
    )
    .sort((a, b) => (ROLE_ORDER[a.roleId] ?? 3) - (ROLE_ORDER[b.roleId] ?? 3));
  return ok(members);
}

/** Sets or clears the caller's own nickname (≤32 chars; null/empty clears). */
export async function setMyNickname(
  userId: number,
  serverId: string,
  rawNickname: unknown
): Promise<ServiceResult<StudyServerView>> {
  if (rawNickname !== null && rawNickname !== undefined && typeof rawNickname !== "string") {
    return fail(400, "Nickname must be text or null.");
  }
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  const nickname = sanitizeNickname(rawNickname ?? null);
  await prisma.studyServerMember.update({
    where: { serverId_userId: { serverId, userId } },
    data: { nickname },
  });
  return ok(await buildView(loaded.value.server, loaded.value.role, userId));
}

export async function kickMember(
  userId: number,
  serverId: string,
  targetUserId: number
): Promise<ServiceResult<true>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  if (targetUserId === userId) return fail(400, "Use leave to remove yourself.");
  const targetRole = await getMemberRole(serverId, targetUserId);
  if (!targetRole) return fail(404, "That person isn't in this server.");
  if (!canKickMember(loaded.value.role, targetRole)) {
    return fail(403, "You can't remove that member.");
  }
  // Removing a member also bans them, otherwise the (member-visible) invite code lets them straight back in.
  await prisma.$transaction([
    prisma.studyServerBan.upsert({
      where: { serverId_userId: { serverId, userId: targetUserId } },
      create: { serverId, userId: targetUserId, bannedById: userId },
      update: { bannedById: userId },
    }),
    prisma.studyServerMember.deleteMany({ where: { serverId, userId: targetUserId } }),
  ]);
  return ok(true);
}

/** Owner/admin only: people removed from the server and not yet unbanned. */
export async function listBans(userId: number, serverId: string): Promise<ServiceResult<ServerBanSummary[]>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  const rows = await prisma.studyServerBan.findMany({
    where: { serverId },
    orderBy: { id: "desc" },
    take: 200,
    select: { user: { select: SENDER_SELECT } },
  });
  return ok(
    rows.map(({ user }) => ({
      userId: user.id,
      username: user.username,
      name: user.name,
      avatarUrl: toCompactUserMediaUrl(user.id, "avatar", user.avatarUrl),
    }))
  );
}

/** Lets a removed person rejoin with the invite code. */
export async function unbanMember(
  userId: number,
  serverId: string,
  targetUserId: number
): Promise<ServiceResult<true>> {
  const loaded = await loadForManager(serverId, userId);
  if (!loaded.ok) return loaded;
  const result = await prisma.studyServerBan.deleteMany({ where: { serverId, userId: targetUserId } });
  if (result.count === 0) return fail(404, "That person isn't removed from this server.");
  return ok(true);
}

// ─── Messages ───────────────────────────────────────────────────

/** Resolves a text channel the role may see; private channels look missing to plain members. */
async function requireTextChannel(
  server: ServerRow,
  channelId: unknown,
  role: StudyServerRole
): Promise<ServiceResult<ServerChannel>> {
  if (typeof channelId !== "string" || !channelId) return fail(400, "channelId is required.");
  const found = findChannel(readCategories(server.categories), channelId);
  if (!found || !canSeeChannel(role, found.channel)) return fail(404, "Channel not found.");
  if (found.channel.kind !== "text") return fail(400, "That channel has no chat.");
  return ok(found.channel);
}

/**
 * Oldest first. Soft-deleted messages are excluded (not returned as
 * placeholders), so edits/deletes are only seen on a full (no `after`) fetch.
 */
export async function listMessages(
  userId: number,
  serverId: string,
  channelId: unknown,
  afterId: number | null
): Promise<ServiceResult<ServerMessage[]>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  const channel = await requireTextChannel(loaded.value.server, channelId, loaded.value.role);
  if (!channel.ok) return channel;

  const rows = await prisma.studyServerMessage.findMany({
    where: {
      serverId,
      channelId: channel.value.id,
      deletedAt: null,
      ...(afterId !== null ? { id: { gt: afterId } } : {}),
    },
    orderBy: { id: afterId !== null ? "asc" : "desc" },
    take: SERVER_MESSAGE_PAGE_SIZE,
    include: { sender: { select: SENDER_SELECT } },
  });
  const ordered = afterId !== null ? rows : rows.reverse();
  return ok(ordered.map(toServerMessage));
}

export async function postMessage(
  userId: number,
  serverId: string,
  body: { channelId?: unknown; content?: unknown; replyToId?: unknown }
): Promise<ServiceResult<ServerMessage>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  const channel = await requireTextChannel(loaded.value.server, body.channelId, loaded.value.role);
  if (!channel.ok) return channel;
  if (!canPostInChannel(loaded.value.role, channel.value)) {
    return fail(403, "Only the owner or an admin can post in this channel.");
  }
  const content = validateMessageContent(body.content);
  if (!content.ok) return fail(400, content.error);

  if (channel.value.slowmodeSeconds && !canManageServer(loaded.value.role)) {
    // Soft-deleted rows count, so deleting a message doesn't skip the wait.
    const last = await prisma.studyServerMessage.findFirst({
      where: { serverId, channelId: channel.value.id, senderId: userId },
      orderBy: { id: "desc" },
      select: { createdAt: true },
    });
    const wait = slowmodeWaitSeconds(
      loaded.value.role,
      channel.value,
      last ? last.createdAt.getTime() : null,
      Date.now()
    );
    if (wait > 0) return fail(429, `Slow mode is on. You can send another message in ${wait}s.`);
  }

  let replyToId: number | null = null;
  if (body.replyToId !== undefined && body.replyToId !== null && body.replyToId !== "") {
    const parsed = parseDbInt(body.replyToId);
    if (parsed === null) return fail(400, "Invalid replyToId.");
    const target = await prisma.studyServerMessage.findFirst({
      where: { id: parsed, serverId, channelId: channel.value.id, deletedAt: null },
      select: { id: true },
    });
    if (!target) return fail(404, "The message you're replying to is gone.");
    replyToId = target.id;
  }

  const row = await prisma.studyServerMessage.create({
    data: { serverId, channelId: channel.value.id, senderId: userId, content: content.value, replyToId },
    include: { sender: { select: SENDER_SELECT } },
  });
  return ok(toServerMessage(row));
}

async function loadMessage(serverId: string, messageId: number) {
  return prisma.studyServerMessage.findFirst({
    where: { id: messageId, serverId, deletedAt: null },
    include: { sender: { select: SENDER_SELECT } },
  });
}

export async function editMessage(
  userId: number,
  serverId: string,
  messageId: number,
  rawContent: unknown
): Promise<ServiceResult<ServerMessage>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  const content = validateMessageContent(rawContent);
  if (!content.ok) return fail(400, content.error);
  const existing = await loadMessage(serverId, messageId);
  if (!existing) return fail(404, "Message not found.");
  if (!canEditMessage(userId, existing.senderId)) return fail(403, "You can only edit your own messages.");
  const updated = await prisma.studyServerMessage.update({
    where: { id: existing.id },
    data: { content: content.value, editedAt: new Date() },
    include: { sender: { select: SENDER_SELECT } },
  });
  return ok(toServerMessage(updated));
}

/** Soft delete: the row stays (for reply integrity) but its content is blanked. */
export async function deleteMessage(
  userId: number,
  serverId: string,
  messageId: number
): Promise<ServiceResult<true>> {
  const loaded = await loadForMember(serverId, userId);
  if (!loaded.ok) return loaded;
  const existing = await loadMessage(serverId, messageId);
  if (!existing) return fail(404, "Message not found.");
  if (!canDeleteMessage(userId, loaded.value.role, existing.senderId)) {
    return fail(403, "You can't delete this message.");
  }
  await prisma.studyServerMessage.update({
    where: { id: existing.id },
    data: { deletedAt: new Date(), content: "[deleted]" },
  });
  return ok(true);
}
