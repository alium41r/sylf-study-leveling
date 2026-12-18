import { isValidHex, normalizeHex } from "@/lib/color-utils";
import { createDefaultAppearanceState, parseAppearanceState } from "./appearance";
import { createDefaultArrangeState, parseArrangeState } from "./layout-engine";
import {
  decodeServerInvite,
  encodeServerInvite,
  parseServerDsl,
} from "./server-dsl";
import type {
  ArrangeState,
  ChatFolder,
  LocalePrefs,
  PresenceStatus,
  ProfileCardPrefs,
  ServerMessage,
  ServerRole,
  SocialAppearanceState,
  StatusClearAfter,
  StoryItem,
  StudyServer,
  VoicePrefs,
} from "./types";

export const STORY_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_STORIES_PER_USER = 25;
export const MAX_STORIES_STORAGE_BYTES = 1_500_000;
export const MAX_MESSAGES_PER_CHANNEL = 200;

export type SocialStoreSlice =
  | "layout"
  | "appearance"
  | "folders"
  | "stories"
  | "servers"
  | "serverCollapsed"
  | "profileCard"
  | "voicePrefs"
  | "localePrefs";

export function socialStorageKey(
  slice: SocialStoreSlice,
  userId: number | string
): string {
  return `sylf.social.${slice}.v1:${String(userId)}`;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// ─── Layout & Appearance Stores ──────────────────────────────────

export function loadArrangeState(userId: number | string): ArrangeState {
  const raw = readRaw(socialStorageKey("layout", userId));
  return raw ? parseArrangeState(raw) : createDefaultArrangeState();
}

export function saveArrangeState(
  userId: number | string,
  state: ArrangeState
): ArrangeState {
  const validated = parseArrangeState(state);
  writeRaw(socialStorageKey("layout", userId), JSON.stringify(validated));
  return validated;
}

export function loadAppearanceState(userId: number | string): SocialAppearanceState {
  const raw = readRaw(socialStorageKey("appearance", userId));
  return raw ? parseAppearanceState(raw) : createDefaultAppearanceState();
}

export function saveAppearanceState(
  userId: number | string,
  state: SocialAppearanceState
): SocialAppearanceState {
  const validated = parseAppearanceState(state);
  writeRaw(socialStorageKey("appearance", userId), JSON.stringify(validated));
  return validated;
}

// ─── Folders Store ───────────────────────────────────────────────

function sanitizeFolders(raw: unknown): ChatFolder[] {
  if (!Array.isArray(raw)) return [];
  const folders: ChatFolder[] = [];
  raw.forEach((item, idx) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== "string" || typeof obj.name !== "string" || !obj.name.trim()) {
      return;
    }
    folders.push({
      id: obj.id,
      name: obj.name.trim().slice(0, 40),
      ...(typeof obj.icon === "string" && obj.icon ? { icon: obj.icon } : {}),
      ...(typeof obj.color === "string" && isValidHex(obj.color)
        ? { color: normalizeHex(obj.color) }
        : {}),
      conversationIds: Array.isArray(obj.conversationIds)
        ? obj.conversationIds.filter((n): n is number => Number.isSafeInteger(n) && n > 0)
        : [],
      serverIds: Array.isArray(obj.serverIds)
        ? obj.serverIds.filter((s): s is string => typeof s === "string" && s.length > 0)
        : [],
      ...(typeof obj.collapsed === "boolean" ? { collapsed: obj.collapsed } : {}),
      order:
        typeof obj.order === "number" && Number.isFinite(obj.order)
          ? Math.round(obj.order)
          : idx,
    });
  });
  return folders.sort((a, b) => a.order - b.order);
}

export function loadFolders(userId: number | string): ChatFolder[] {
  const raw = readRaw(socialStorageKey("folders", userId));
  if (!raw) return [];
  try {
    return sanitizeFolders(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveFolders(
  userId: number | string,
  folders: ChatFolder[]
): ChatFolder[] {
  const clean = sanitizeFolders(folders);
  writeRaw(socialStorageKey("folders", userId), JSON.stringify(clean));
  return clean;
}

export function createFolder(
  userId: number | string,
  name: string,
  opts?: { icon?: string; color?: string }
): ChatFolder[] {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return loadFolders(userId);
  const existing = loadFolders(userId);
  const next: ChatFolder = {
    id: createId("fld"),
    name: trimmed,
    ...(opts?.icon ? { icon: opts.icon } : {}),
    ...(opts?.color && isValidHex(opts.color) ? { color: normalizeHex(opts.color) } : {}),
    conversationIds: [],
    serverIds: [],
    order: existing.length,
  };
  return saveFolders(userId, [...existing, next]);
}

export function deleteFolder(userId: number | string, folderId: string): ChatFolder[] {
  const filtered = loadFolders(userId)
    .filter((f) => f.id !== folderId)
    .map((f, idx) => ({ ...f, order: idx }));
  return saveFolders(userId, filtered);
}

export function toggleConversationInFolder(
  userId: number | string,
  folderId: string,
  conversationId: number
): ChatFolder[] {
  const next = loadFolders(userId).map((f) => {
    if (f.id !== folderId) return f;
    const exists = f.conversationIds.includes(conversationId);
    return {
      ...f,
      conversationIds: exists
        ? f.conversationIds.filter((id) => id !== conversationId)
        : [...f.conversationIds, conversationId],
    };
  });
  return saveFolders(userId, next);
}

export function toggleServerInFolder(
  userId: number | string,
  folderId: string,
  serverId: string
): ChatFolder[] {
  const next = loadFolders(userId).map((f) => {
    if (f.id !== folderId) return f;
    const exists = f.serverIds.includes(serverId);
    return {
      ...f,
      serverIds: exists
        ? f.serverIds.filter((id) => id !== serverId)
        : [...f.serverIds, serverId],
    };
  });
  return saveFolders(userId, next);
}

// ─── Stories Store (24h TTL + safe size cap) ─────────────────────

export function filterActiveStories(
  stories: StoryItem[],
  now = Date.now()
): StoryItem[] {
  return stories.filter((item) => {
    if (typeof item.createdAt !== "number" || typeof item.expiresAt !== "number") {
      return false;
    }
    return item.expiresAt > now && now - item.createdAt < STORY_TTL_MS;
  });
}

function sanitizeStories(raw: unknown, now = Date.now()): StoryItem[] {
  if (!Array.isArray(raw)) return [];
  const items: StoryItem[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      typeof obj.authorId !== "number" ||
      typeof obj.authorName !== "string" ||
      typeof obj.authorUsername !== "string" ||
      typeof obj.createdAt !== "number"
    ) {
      continue;
    }
    const kind =
      obj.kind === "picture" || obj.kind === "text" || obj.kind === "event"
        ? obj.kind
        : "text";
    const expiresAt =
      typeof obj.expiresAt === "number" && Number.isFinite(obj.expiresAt)
        ? Math.min(obj.expiresAt, obj.createdAt + STORY_TTL_MS)
        : obj.createdAt + STORY_TTL_MS;
    const audience =
      obj.audience === "friends" || obj.audience === "server" || obj.audience === "public"
        ? obj.audience
        : "friends";

    items.push({
      id: obj.id,
      authorId: obj.authorId,
      authorName: obj.authorName,
      authorUsername: obj.authorUsername,
      authorAvatarUrl: typeof obj.authorAvatarUrl === "string" ? obj.authorAvatarUrl : null,
      kind,
      ...(typeof obj.imageDataUrl === "string" ? { imageDataUrl: obj.imageDataUrl } : {}),
      ...(typeof obj.caption === "string" ? { caption: obj.caption.slice(0, 280) } : {}),
      ...(typeof obj.textBody === "string" ? { textBody: obj.textBody.slice(0, 600) } : {}),
      ...(typeof obj.backgroundHex === "string" && isValidHex(obj.backgroundHex)
        ? { backgroundHex: normalizeHex(obj.backgroundHex) }
        : {}),
      ...(typeof obj.eventRef === "object" && obj.eventRef !== null
        ? { eventRef: obj.eventRef as StoryItem["eventRef"] }
        : {}),
      audience,
      createdAt: obj.createdAt,
      expiresAt,
      ...(typeof obj.viewedByMe === "boolean" ? { viewedByMe: obj.viewedByMe } : {}),
    });
  }

  let active = filterActiveStories(items, now)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_STORIES_PER_USER);

  // Enforce serialized byte cap by dropping oldest stories first
  let serialized = JSON.stringify(active);
  while (serialized.length > MAX_STORIES_STORAGE_BYTES && active.length > 1) {
    active = active.slice(0, active.length - 1);
    serialized = JSON.stringify(active);
  }
  if (serialized.length > MAX_STORIES_STORAGE_BYTES && active.length === 1) {
    // Strip oversized imageDataUrl if single story exceeds cap
    active = [{ ...active[0], imageDataUrl: undefined }];
  }

  return active;
}

export function loadStories(
  userId: number | string,
  now = Date.now()
): StoryItem[] {
  const raw = readRaw(socialStorageKey("stories", userId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    const active = sanitizeStories(parsed, now);
    if (Array.isArray(parsed) && active.length !== parsed.length) {
      writeRaw(socialStorageKey("stories", userId), JSON.stringify(active));
    }
    return active;
  } catch {
    return [];
  }
}

export function saveStories(
  userId: number | string,
  stories: StoryItem[],
  now = Date.now()
): StoryItem[] {
  const active = sanitizeStories(stories, now);
  writeRaw(socialStorageKey("stories", userId), JSON.stringify(active));
  return active;
}

export function addStory(
  userId: number | string,
  input: Omit<StoryItem, "id" | "createdAt" | "expiresAt"> & {
    createdAt?: number;
    expiresAt?: number;
  },
  now = Date.now()
): StoryItem[] {
  const createdAt = input.createdAt ?? now;
  const item: StoryItem = {
    ...input,
    id: createId("sty"),
    createdAt,
    expiresAt: input.expiresAt ?? createdAt + STORY_TTL_MS,
  };
  const existing = loadStories(userId, now);
  return saveStories(userId, [item, ...existing], now);
}

export function markStoryViewed(
  userId: number | string,
  storyId: string,
  now = Date.now()
): StoryItem[] {
  const updated = loadStories(userId, now).map((s) =>
    s.id === storyId ? { ...s, viewedByMe: true } : s
  );
  return saveStories(userId, updated, now);
}

// ─── Servers Store ───────────────────────────────────────────────

export function createFreshServer(
  ownerId: number,
  name: string,
  opts?: { icon?: string; accentHex?: string }
): StudyServer {
  const trimmed = name.trim() || "Study server";
  const serverBase = {
    name: trimmed,
    ...(opts?.icon ? { icon: opts.icon } : {}),
    ...(opts?.accentHex && isValidHex(opts.accentHex)
      ? { accentHex: normalizeHex(opts.accentHex) }
      : {}),
    roles: [{ id: "role-host-1", name: "Host", colour: "#7F68EC" }],
    categories: [
      {
        id: "cat-channels-1",
        name: "Channels",
        channels: [
          { id: "ch-general-1", name: "general", kind: "text" as const },
          { id: "ch-study-lounge-2", name: "Study lounge", kind: "focus" as const },
        ],
      },
    ],
  };

  return {
    id: createId("srv"),
    ...serverBase,
    ownerId,
    inviteCode: encodeServerInvite(serverBase),
    nicknames: {},
    messages: {},
    createdAt: Date.now(),
  };
}

export function createServerFromDsl(
  ownerId: number,
  source: string
): { ok: true; server: StudyServer } | { ok: false; diagnostics: ReturnType<typeof parseServerDsl>["diagnostics"] } {
  const parsed = parseServerDsl(source);
  if (!parsed.ok) {
    return { ok: false, diagnostics: parsed.diagnostics };
  }

  const categories =
    parsed.categories.length > 0
      ? parsed.categories
      : [
          {
            id: "cat-channels-1",
            name: "Channels",
            channels: [{ id: "ch-general-1", name: "general", kind: "text" as const }],
          },
        ];

  const base = {
    name: parsed.name,
    ...(parsed.icon ? { icon: parsed.icon } : {}),
    ...(parsed.accentHex ? { accentHex: parsed.accentHex } : {}),
    roles: parsed.roles,
    categories,
  };

  return {
    ok: true,
    server: {
      id: createId("srv"),
      ...base,
      ownerId,
      inviteCode: encodeServerInvite(base),
      nicknames: {},
      messages: {},
      createdAt: Date.now(),
    },
  };
}

function sanitizeServers(raw: unknown): StudyServer[] {
  if (!Array.isArray(raw)) return [];
  const servers: StudyServer[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      typeof obj.name !== "string" ||
      typeof obj.ownerId !== "number" ||
      !Array.isArray(obj.categories)
    ) {
      continue;
    }
    const roles: ServerRole[] = Array.isArray(obj.roles)
      ? obj.roles.filter(
          (r): r is ServerRole =>
            typeof r === "object" &&
            r !== null &&
            typeof (r as ServerRole).id === "string" &&
            typeof (r as ServerRole).name === "string" &&
            typeof (r as ServerRole).colour === "string"
        )
      : [];
    const categories = obj.categories.filter(
      (c): c is StudyServer["categories"][number] =>
        typeof c === "object" &&
        c !== null &&
        typeof c.id === "string" &&
        typeof c.name === "string" &&
        Array.isArray(c.channels)
    );
    const inviteCode =
      typeof obj.inviteCode === "string" && obj.inviteCode
        ? obj.inviteCode
        : encodeServerInvite({
            name: obj.name,
            roles,
            categories,
          });

    servers.push({
      id: obj.id,
      name: obj.name,
      ...(typeof obj.icon === "string" ? { icon: obj.icon } : {}),
      ...(typeof obj.accentHex === "string" && isValidHex(obj.accentHex)
        ? { accentHex: normalizeHex(obj.accentHex) }
        : {}),
      ownerId: obj.ownerId,
      inviteCode,
      roles,
      categories,
      nicknames:
        typeof obj.nicknames === "object" && obj.nicknames !== null && !Array.isArray(obj.nicknames)
          ? (obj.nicknames as Record<number, string>)
          : {},
      messages:
        typeof obj.messages === "object" && obj.messages !== null && !Array.isArray(obj.messages)
          ? (obj.messages as Record<string, ServerMessage[]>)
          : {},
      createdAt:
        typeof obj.createdAt === "number" && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    });
  }
  return servers;
}

export function loadServers(userId: number | string): StudyServer[] {
  const raw = readRaw(socialStorageKey("servers", userId));
  if (!raw) return [];
  try {
    return sanitizeServers(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveServers(
  userId: number | string,
  servers: StudyServer[]
): StudyServer[] {
  const clean = sanitizeServers(servers);
  writeRaw(socialStorageKey("servers", userId), JSON.stringify(clean));
  return clean;
}

export function joinServerByInvite(
  userId: number,
  rawInvite: string
): { ok: true; server: StudyServer; alreadyJoined: boolean } | { ok: false; error: string } {
  const decoded = decodeServerInvite(rawInvite);
  if (!decoded.ok) return decoded;

  const existing = loadServers(userId);
  const duplicate = existing.find((s) => s.inviteCode === decoded.inviteCode);
  if (duplicate) {
    return { ok: true, server: duplicate, alreadyJoined: true };
  }

  const joined: StudyServer = {
    id: createId("srv"),
    ...decoded.server,
    ownerId: userId,
    inviteCode: decoded.inviteCode,
    nicknames: {},
    messages: {},
    createdAt: Date.now(),
  };

  saveServers(userId, [...existing, joined]);
  return { ok: true, server: joined, alreadyJoined: false };
}

export function appendChannelMessage(
  userId: number | string,
  serverId: string,
  channelId: string,
  message: Omit<ServerMessage, "id" | "channelId" | "createdAt"> & {
    id?: string;
    createdAt?: number;
  }
): StudyServer[] {
  const servers = loadServers(userId);
  const next = servers.map((srv) => {
    if (srv.id !== serverId) return srv;
    const prevMsgs = srv.messages[channelId] ?? [];
    const appended: ServerMessage = {
      ...message,
      ...(message.replyToId ? { replyToId: message.replyToId } : {}),
      id: message.id ?? createId("msg"),
      channelId,
      createdAt: message.createdAt ?? Date.now(),
    };
    return {
      ...srv,
      messages: {
        ...srv.messages,
        [channelId]: [...prevMsgs, appended].slice(-MAX_MESSAGES_PER_CHANNEL),
      },
    };
  });
  return saveServers(userId, next);
}

export function editChannelMessage(
  userId: number | string,
  serverId: string,
  channelId: string,
  messageId: string,
  nextContent: string
): StudyServer[] {
  const trimmed = nextContent.trim();
  if (!trimmed) return loadServers(userId);
  const servers = loadServers(userId);
  const next = servers.map((srv) => {
    if (srv.id !== serverId) return srv;
    const prevMsgs = srv.messages[channelId] ?? [];
    const updatedMsgs = prevMsgs.map((msg) =>
      msg.id === messageId
        ? { ...msg, content: trimmed, editedAt: Date.now() }
        : msg
    );
    return {
      ...srv,
      messages: {
        ...srv.messages,
        [channelId]: updatedMsgs,
      },
    };
  });
  return saveServers(userId, next);
}

export function setServerNickname(
  userId: number | string,
  serverId: string,
  memberId: number,
  nickname: string
): StudyServer[] {
  const trimmed = nickname.trim().slice(0, 32);
  const next = loadServers(userId).map((srv) => {
    if (srv.id !== serverId) return srv;
    const nextNicknames = { ...srv.nicknames };
    if (!trimmed) {
      delete nextNicknames[memberId];
    } else {
      nextNicknames[memberId] = trimmed;
    }
    return { ...srv, nicknames: nextNicknames };
  });
  return saveServers(userId, next);
}

// ─── Server migration & per-user UI prefs (real servers live in the API) ──

/** Non-official servers still sitting in the legacy localStorage slice. */
export function loadLegacyLocalServers(userId: number | string): StudyServer[] {
  return loadServers(userId).filter((s) => !s.isOfficial && s.id !== "srv-sylf-official");
}

/**
 * Moves the legacy servers slice to a `.migrated` backup key and stops
 * reading it. The backup is never deleted so nothing is ever lost.
 */
export function archiveLegacyServersSlice(userId: number | string): void {
  const key = socialStorageKey("servers", userId);
  const raw = readRaw(key);
  if (raw === null) return;
  if (!writeRaw(`${key}.migrated`, raw)) return;
  const storage = getStorage();
  try {
    storage?.removeItem(key);
  } catch {
    // keep the original slice if it cannot be removed; the backup exists
  }
}

/** Rewrites folder serverIds after a legacy import (old local id → new id). */
export function remapFolderServerIds(
  userId: number | string,
  idMap: Record<string, string>
): ChatFolder[] {
  const folders = loadFolders(userId);
  if (Object.keys(idMap).length === 0) return folders;
  const next = folders.map((folder) => ({
    ...folder,
    serverIds: Array.from(new Set(folder.serverIds.map((id) => idMap[id] ?? id))),
  }));
  return saveFolders(userId, next);
}

/** Collapsed category ids (per user, local UI pref, never sent to the server). */
export function loadCollapsedServerCategories(
  userId: number | string
): Record<string, boolean> {
  const raw = readRaw(socialStorageKey("serverCollapsed", userId));
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === true) out[key] = true;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCollapsedServerCategories(
  userId: number | string,
  collapsed: Record<string, boolean>
): void {
  writeRaw(socialStorageKey("serverCollapsed", userId), JSON.stringify(collapsed));
}

// ─── Profile Card, Voice & Locale Prefs Stores ───────────────────

export const DEFAULT_PROFILE_CARD_PREFS: ProfileCardPrefs = {
  topColor: null,
  bottomColor: null,
  status: "online",
  customStatusText: "",
  clearAfter: "never",
  statusExpiresAt: null,
  showSteamBadge: false,
};

const VALID_STATUSES = new Set<PresenceStatus>([
  "online",
  "studying",
  "idle",
  "dnd",
  "invisible",
]);

const VALID_CLEAR_AFTER = new Set<StatusClearAfter>([
  "never",
  "30m",
  "1h",
  "4h",
  "today",
]);

export function computeStatusExpiry(
  clearAfter: StatusClearAfter,
  now = Date.now()
): number | null {
  switch (clearAfter) {
    case "30m":
      return now + 30 * 60_000;
    case "1h":
      return now + 60 * 60_000;
    case "4h":
      return now + 4 * 60 * 60_000;
    case "today": {
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return end.getTime();
    }
    default:
      return null;
  }
}

export function loadProfileCardPrefs(
  userId: number | string,
  now = Date.now()
): ProfileCardPrefs {
  const raw = readRaw(socialStorageKey("profileCard", userId));
  if (!raw) return { ...DEFAULT_PROFILE_CARD_PREFS };
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const statusExpiresAt =
      typeof obj.statusExpiresAt === "number" && Number.isFinite(obj.statusExpiresAt)
        ? obj.statusExpiresAt
        : null;
    const statusExpired = statusExpiresAt !== null && statusExpiresAt <= now;

    return {
      topColor:
        typeof obj.topColor === "string" && isValidHex(obj.topColor)
          ? normalizeHex(obj.topColor)
          : null,
      bottomColor:
        typeof obj.bottomColor === "string" && isValidHex(obj.bottomColor)
          ? normalizeHex(obj.bottomColor)
          : null,
      status:
        typeof obj.status === "string" && VALID_STATUSES.has(obj.status as PresenceStatus)
          ? (obj.status as PresenceStatus)
          : "online",
      customStatusText: statusExpired
        ? ""
        : typeof obj.customStatusText === "string"
          ? obj.customStatusText.slice(0, 128)
          : "",
      clearAfter:
        typeof obj.clearAfter === "string" &&
        VALID_CLEAR_AFTER.has(obj.clearAfter as StatusClearAfter)
          ? (obj.clearAfter as StatusClearAfter)
          : "never",
      statusExpiresAt: statusExpired ? null : statusExpiresAt,
      ...(typeof obj.bioDraft === "string" ? { bioDraft: obj.bioDraft.slice(0, 500) } : {}),
      ...(typeof obj.showSteamBadge === "boolean"
        ? { showSteamBadge: obj.showSteamBadge }
        : {}),
    };
  } catch {
    return { ...DEFAULT_PROFILE_CARD_PREFS };
  }
}

export function saveProfileCardPrefs(
  userId: number | string,
  prefs: ProfileCardPrefs
): ProfileCardPrefs {
  const clean: ProfileCardPrefs = {
    topColor: prefs.topColor && isValidHex(prefs.topColor) ? normalizeHex(prefs.topColor) : null,
    bottomColor:
      prefs.bottomColor && isValidHex(prefs.bottomColor)
        ? normalizeHex(prefs.bottomColor)
        : null,
    status: VALID_STATUSES.has(prefs.status) ? prefs.status : "online",
    customStatusText: (prefs.customStatusText ?? "").slice(0, 128),
    clearAfter: VALID_CLEAR_AFTER.has(prefs.clearAfter) ? prefs.clearAfter : "never",
    statusExpiresAt: prefs.statusExpiresAt,
    ...(prefs.bioDraft !== undefined ? { bioDraft: prefs.bioDraft.slice(0, 500) } : {}),
    ...(prefs.showSteamBadge !== undefined ? { showSteamBadge: prefs.showSteamBadge } : {}),
  };
  writeRaw(socialStorageKey("profileCard", userId), JSON.stringify(clean));
  return clean;
}

export const DEFAULT_VOICE_PREFS: VoicePrefs = {
  muted: false,
  deafened: false,
  inputDeviceId: "default",
  outputDeviceId: "default",
  inputVolume: 100,
  outputVolume: 100,
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
  pushToTalk: false,
  pushToTalkKey: "Space",
};

const clampVol = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.max(0, Math.min(100, Math.round(v)))
    : fallback;

export function loadVoicePrefs(userId: number | string): VoicePrefs {
  const raw = readRaw(socialStorageKey("voicePrefs", userId));
  if (!raw) return { ...DEFAULT_VOICE_PREFS };
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    return {
      muted: typeof obj.muted === "boolean" ? obj.muted : DEFAULT_VOICE_PREFS.muted,
      deafened: typeof obj.deafened === "boolean" ? obj.deafened : DEFAULT_VOICE_PREFS.deafened,
      inputDeviceId:
        typeof obj.inputDeviceId === "string" ? obj.inputDeviceId : DEFAULT_VOICE_PREFS.inputDeviceId,
      outputDeviceId:
        typeof obj.outputDeviceId === "string"
          ? obj.outputDeviceId
          : DEFAULT_VOICE_PREFS.outputDeviceId,
      inputVolume: clampVol(obj.inputVolume, DEFAULT_VOICE_PREFS.inputVolume),
      outputVolume: clampVol(obj.outputVolume, DEFAULT_VOICE_PREFS.outputVolume),
      noiseSuppression:
        typeof obj.noiseSuppression === "boolean"
          ? obj.noiseSuppression
          : DEFAULT_VOICE_PREFS.noiseSuppression,
      echoCancellation:
        typeof obj.echoCancellation === "boolean"
          ? obj.echoCancellation
          : DEFAULT_VOICE_PREFS.echoCancellation,
      autoGainControl:
        typeof obj.autoGainControl === "boolean"
          ? obj.autoGainControl
          : DEFAULT_VOICE_PREFS.autoGainControl,
      pushToTalk:
        typeof obj.pushToTalk === "boolean" ? obj.pushToTalk : DEFAULT_VOICE_PREFS.pushToTalk,
      pushToTalkKey:
        typeof obj.pushToTalkKey === "string" ? obj.pushToTalkKey : DEFAULT_VOICE_PREFS.pushToTalkKey,
    };
  } catch {
    return { ...DEFAULT_VOICE_PREFS };
  }
}

export function saveVoicePrefs(
  userId: number | string,
  prefs: VoicePrefs
): VoicePrefs {
  const clean: VoicePrefs = {
    ...DEFAULT_VOICE_PREFS,
    ...prefs,
    inputVolume: clampVol(prefs.inputVolume, DEFAULT_VOICE_PREFS.inputVolume),
    outputVolume: clampVol(prefs.outputVolume, DEFAULT_VOICE_PREFS.outputVolume),
  };
  writeRaw(socialStorageKey("voicePrefs", userId), JSON.stringify(clean));
  return clean;
}

export const DEFAULT_LOCALE_PREFS: LocalePrefs = {
  language: "en-US",
  timeFormat: "12h",
  compactTimestamps: false,
};

export function loadLocalePrefs(userId: number | string): LocalePrefs {
  const raw = readRaw(socialStorageKey("localePrefs", userId));
  if (!raw) return { ...DEFAULT_LOCALE_PREFS };
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    return {
      language: typeof obj.language === "string" && obj.language ? obj.language : "en-US",
      timeFormat: obj.timeFormat === "24h" ? "24h" : "12h",
      compactTimestamps:
        typeof obj.compactTimestamps === "boolean" ? obj.compactTimestamps : false,
    };
  } catch {
    return { ...DEFAULT_LOCALE_PREFS };
  }
}

export function saveLocalePrefs(
  userId: number | string,
  prefs: LocalePrefs
): LocalePrefs {
  const clean: LocalePrefs = {
    language: prefs.language || "en-US",
    timeFormat: prefs.timeFormat === "24h" ? "24h" : "12h",
    compactTimestamps: Boolean(prefs.compactTimestamps),
  };
  writeRaw(socialStorageKey("localePrefs", userId), JSON.stringify(clean));
  return clean;
}

const ALL_SLICES: readonly SocialStoreSlice[] = [
  "layout",
  "appearance",
  "folders",
  "stories",
  "servers",
  "serverCollapsed",
  "profileCard",
  "voicePrefs",
  "localePrefs",
];

export function clearSocialRoomsStorage(userId?: number | string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (userId !== undefined) {
      for (const slice of ALL_SLICES) {
        storage.removeItem(socialStorageKey(slice, userId));
      }
      return;
    }
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith("sylf.social.")) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}
