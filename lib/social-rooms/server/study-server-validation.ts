/**
 * Pure validation/sanitising for user-created study servers. No I/O, so it is
 * unit-testable; study-server-service.ts applies it before touching the DB.
 */
import {
  MAX_SERVER_CHANNELS,
  MAX_SERVER_MESSAGE_LENGTH,
  type StudyServerRole,
} from "../server-api-contracts";
import type {
  ServerCategory,
  ServerChannel,
  ServerChannelKind,
  ServerRole,
} from "../types";

export const MAX_SERVER_NAME_LENGTH = 40;
export const MAX_CHANNEL_NAME_LENGTH = 40;
export const MAX_CATEGORY_NAME_LENGTH = 40;
export const MAX_CHANNEL_TOPIC_LENGTH = 120;
export const MAX_SERVER_DESCRIPTION_LENGTH = 240;
export const MAX_SERVER_ICON_LENGTH = 32;
export const MAX_SERVER_CATEGORIES = 20;
export const MAX_SERVER_ROLES = 20;
export const MAX_NICKNAME_LENGTH = 32;
export const MAX_ROLE_PERMISSIONS = 32;
export const MAX_PERMISSION_LENGTH = 32;
/** Largest value of a Postgres INTEGER column; bigger ids can never exist and would 500 in Prisma. */
export const MAX_DB_INT = 2147483647;
export const INVITE_CODE_LENGTH = 8;
/** No 0/O/1/I/L: invite codes get read aloud and typed by hand. */
export const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const HEX_RE = /^#?([0-9a-fA-F]{6})$/;
const CHANNEL_KINDS: readonly ServerChannelKind[] = ["text", "voice", "focus"];

export type Validated<T> = { ok: true; value: T } | { ok: false; error: string };

function cleanLine(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function sanitizeServerName(raw: unknown): Validated<string> {
  const name = cleanLine(raw, MAX_SERVER_NAME_LENGTH);
  return name ? { ok: true, value: name } : { ok: false, error: "Server name is required." };
}

export function sanitizeIcon(raw: unknown): string | null {
  const icon = cleanLine(raw, MAX_SERVER_ICON_LENGTH);
  return icon || null;
}

/** Returns "#RRGGBB" (uppercase) or null when the input is not a 6-digit hex colour. */
export function sanitizeAccentHex(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(HEX_RE);
  return match ? `#${match[1].toUpperCase()}` : null;
}

export function sanitizeDescription(raw: unknown): string | null {
  const text = cleanLine(raw, MAX_SERVER_DESCRIPTION_LENGTH);
  return text || null;
}

export function sanitizeNickname(raw: unknown): string | null {
  const text = cleanLine(raw, MAX_NICKNAME_LENGTH);
  return text || null;
}

export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidInviteCode(code: string): boolean {
  if (code.length !== INVITE_CODE_LENGTH) return false;
  for (const ch of code) if (!INVITE_ALPHABET.includes(ch)) return false;
  return true;
}

/** `randomByte` is injectable for tests; the default uses Web Crypto. */
export function generateInviteCode(
  randomByte: () => number = () => crypto.getRandomValues(new Uint8Array(1))[0]
): string {
  let out = "";
  while (out.length < INVITE_CODE_LENGTH) {
    const b = randomByte();
    // Reject the biased tail so every letter is equally likely.
    const limit = 256 - (256 % INVITE_ALPHABET.length);
    if (b >= limit) continue;
    out += INVITE_ALPHABET[b % INVITE_ALPHABET.length];
  }
  return out;
}

export function isValidId(raw: unknown): raw is string {
  return typeof raw === "string" && ID_RE.test(raw);
}

export const BUILTIN_ROLE_IDS: readonly StudyServerRole[] = ["owner", "admin", "member"];

export function defaultRoles(): ServerRole[] {
  return [
    { id: "owner", name: "Owner", colour: "#7F68EC" },
    { id: "admin", name: "Admin", colour: "#4C9AFF" },
    { id: "member", name: "Member", colour: "#8A8F98" },
  ];
}

/** Sanitises custom roles and guarantees the three built-in ones exist (members point at them). */
export function validateRoles(raw: unknown): Validated<ServerRole[]> {
  if (raw === undefined || raw === null) return { ok: true, value: defaultRoles() };
  if (!Array.isArray(raw)) return { ok: false, error: "Roles must be a list." };
  if (raw.length > MAX_SERVER_ROLES) {
    return { ok: false, error: `A server can have at most ${MAX_SERVER_ROLES} roles.` };
  }
  const seen = new Set<string>();
  const roles: ServerRole[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") return { ok: false, error: "Invalid role." };
    const r = entry as Record<string, unknown>;
    if (!isValidId(r.id)) return { ok: false, error: "Each role needs a valid id." };
    if (seen.has(r.id)) return { ok: false, error: "Duplicate role id." };
    const name = cleanLine(r.name, 32);
    if (!name) return { ok: false, error: "Each role needs a name." };
    seen.add(r.id);
    roles.push({
      id: r.id,
      name,
      colour: sanitizeAccentHex(r.colour) ?? "#8A8F98",
      ...(Array.isArray(r.permissions)
        ? {
            permissions: r.permissions
              .filter((p): p is string => typeof p === "string")
              .slice(0, MAX_ROLE_PERMISSIONS)
              .map((p) => p.slice(0, MAX_PERMISSION_LENGTH)),
          }
        : {}),
    });
  }
  const missing = defaultRoles().filter((d) => !seen.has(d.id));
  return { ok: true, value: [...missing, ...roles] };
}

export function defaultCategories(newId: () => string): ServerCategory[] {
  return [
    {
      id: `cat-${newId()}`,
      name: "Text",
      channels: [{ id: `ch-${newId()}`, name: "general", kind: "text" }],
    },
    {
      id: `cat-${newId()}`,
      name: "Study rooms",
      channels: [
        { id: `ch-${newId()}`, name: "Silent study", kind: "focus" },
        { id: `ch-${newId()}`, name: "Co-working", kind: "focus" },
      ],
    },
  ];
}

export function countChannels(categories: readonly ServerCategory[]): number {
  return categories.reduce((n, c) => n + c.channels.length, 0);
}

export function findChannel(
  categories: readonly ServerCategory[],
  channelId: string
): { category: ServerCategory; channel: ServerChannel } | null {
  for (const category of categories) {
    const channel = category.channels.find((c) => c.id === channelId);
    if (channel) return { category, channel };
  }
  return null;
}

/**
 * Thorough check of a categories tree from the client. Ids must be unique and
 * well-formed; channel ids are kept exactly as sent (they key messages and rooms).
 * An empty tree is allowed (a server may have no channels yet).
 */
export function validateCategories(raw: unknown): Validated<ServerCategory[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "Categories must be a list." };
  if (raw.length > MAX_SERVER_CATEGORIES) {
    return { ok: false, error: `A server can have at most ${MAX_SERVER_CATEGORIES} categories.` };
  }
  const ids = new Set<string>();
  const categories: ServerCategory[] = [];
  let channelTotal = 0;
  for (const catRaw of raw) {
    if (!catRaw || typeof catRaw !== "object") return { ok: false, error: "Invalid category." };
    const cat = catRaw as Record<string, unknown>;
    if (!isValidId(cat.id)) return { ok: false, error: "Each category needs a valid id." };
    if (ids.has(cat.id)) return { ok: false, error: "Duplicate category id." };
    ids.add(cat.id);
    const name = cleanLine(cat.name, MAX_CATEGORY_NAME_LENGTH);
    if (!name) return { ok: false, error: "Each category needs a name." };
    if (!Array.isArray(cat.channels)) return { ok: false, error: "Category channels must be a list." };

    const channels: ServerChannel[] = [];
    for (const chRaw of cat.channels) {
      if (!chRaw || typeof chRaw !== "object") return { ok: false, error: "Invalid channel." };
      const ch = chRaw as Record<string, unknown>;
      if (!isValidId(ch.id)) return { ok: false, error: "Each channel needs a valid id." };
      if (ids.has(ch.id)) return { ok: false, error: "Duplicate channel id." };
      ids.add(ch.id);
      const chName = cleanLine(ch.name, MAX_CHANNEL_NAME_LENGTH);
      if (!chName) return { ok: false, error: "Each channel needs a name." };
      if (typeof ch.kind !== "string" || !CHANNEL_KINDS.includes(ch.kind as ServerChannelKind)) {
        return { ok: false, error: "Channel kind must be text, voice or focus." };
      }
      channelTotal += 1;
      if (channelTotal > MAX_SERVER_CHANNELS) {
        return { ok: false, error: `A server can have at most ${MAX_SERVER_CHANNELS} channels.` };
      }
      const topic = cleanLine(ch.topic, MAX_CHANNEL_TOPIC_LENGTH);
      const icon = sanitizeIcon(ch.icon);
      channels.push({
        id: ch.id,
        name: chName,
        kind: ch.kind as ServerChannelKind,
        ...(icon ? { icon } : {}),
        ...(topic ? { topic } : {}),
        ...(ch.private === true ? { private: true } : {}),
        ...(ch.ownerOnly === true ? { ownerOnly: true } : {}),
        ...(typeof ch.slowmodeSeconds === "number" &&
        Number.isFinite(ch.slowmodeSeconds) &&
        ch.slowmodeSeconds > 0
          ? { slowmodeSeconds: Math.min(21600, Math.floor(ch.slowmodeSeconds)) }
          : {}),
      });
    }
    categories.push({
      id: cat.id,
      name,
      ...(cat.collapsed === true ? { collapsed: true } : {}),
      channels,
    });
  }
  return { ok: true, value: categories };
}

export function validateChannelName(raw: unknown): Validated<string> {
  const name = cleanLine(raw, MAX_CHANNEL_NAME_LENGTH);
  return name ? { ok: true, value: name } : { ok: false, error: "Channel name is required." };
}

export function validateChannelKind(raw: unknown): Validated<ServerChannelKind> {
  return typeof raw === "string" && CHANNEL_KINDS.includes(raw as ServerChannelKind)
    ? { ok: true, value: raw as ServerChannelKind }
    : { ok: false, error: "Channel kind must be text, voice or focus." };
}

export function sanitizeTopic(raw: unknown): string | null {
  return cleanLine(raw, MAX_CHANNEL_TOPIC_LENGTH) || null;
}

export function validateCategoryName(raw: unknown): Validated<string> {
  const name = cleanLine(raw, MAX_CATEGORY_NAME_LENGTH);
  return name ? { ok: true, value: name } : { ok: false, error: "Category name is required." };
}

export function validateMessageContent(raw: unknown): Validated<string> {
  if (typeof raw !== "string") return { ok: false, error: "Message content is required." };
  const content = raw.trim();
  if (!content) return { ok: false, error: "Message can't be empty." };
  if (content.length > MAX_SERVER_MESSAGE_LENGTH) {
    return { ok: false, error: `Message must be at most ${MAX_SERVER_MESSAGE_LENGTH} characters.` };
  }
  return { ok: true, value: content };
}

// ─── Permissions ────────────────────────────────────────────────

export function isServerRole(raw: unknown): raw is StudyServerRole {
  return raw === "owner" || raw === "admin" || raw === "member";
}

export function canManageServer(role: StudyServerRole): boolean {
  return role === "owner" || role === "admin";
}

export function canDeleteServer(role: StudyServerRole): boolean {
  return role === "owner";
}

/** Owners can kick anyone but themselves; admins only plain members. */
export function canKickMember(actor: StudyServerRole, target: StudyServerRole): boolean {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && target === "member";
}

export function canEditMessage(actorId: number, senderId: number): boolean {
  return actorId === senderId;
}

export function canDeleteMessage(
  actorId: number,
  actorRole: StudyServerRole,
  senderId: number
): boolean {
  return actorId === senderId || canManageServer(actorRole);
}

/** Strict positive integer that fits a Postgres INTEGER; null otherwise (callers answer 400). */
export function parseDbInt(value: unknown): number | null {
  if (typeof value === "string") {
    if (!/^\d{1,10}$/.test(value)) return null;
    value = Number(value);
  }
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MAX_DB_INT
    ? value
    : null;
}

// ─── Channel flags ──────────────────────────────────────────────

/** Private channels are visible only to owners and admins. */
export function canSeeChannel(role: StudyServerRole, channel: Pick<ServerChannel, "private">): boolean {
  return !channel.private || canManageServer(role);
}

/** Read-only (owner-only) channels accept posts only from owners and admins; private ones also need visibility. */
export function canPostInChannel(
  role: StudyServerRole,
  channel: Pick<ServerChannel, "private" | "ownerOnly">
): boolean {
  if (!canSeeChannel(role, channel)) return false;
  return !channel.ownerOnly || canManageServer(role);
}

/** Study rooms live on focus and voice channels. */
export function isStudyRoomChannel(channel: Pick<ServerChannel, "kind">): boolean {
  return channel.kind === "focus" || channel.kind === "voice";
}

/** Drops channels the role may not see (empty categories are kept). */
export function filterCategoriesForRole(
  categories: readonly ServerCategory[],
  role: StudyServerRole
): ServerCategory[] {
  return categories.map((cat) => ({ ...cat, channels: cat.channels.filter((ch) => canSeeChannel(role, ch)) }));
}

/** Ids of the study-room channels in a tree that `role` may use. */
export function studyRoomChannelIds(categories: readonly ServerCategory[], role: StudyServerRole): Set<string> {
  const ids = new Set<string>();
  for (const cat of categories) {
    for (const ch of cat.channels) if (isStudyRoomChannel(ch) && canSeeChannel(role, ch)) ids.add(ch.id);
  }
  return ids;
}

/** Ids of study-room channels present in `before` but gone (or no longer study rooms) in `after`. */
export function removedStudyRoomChannelIds(
  before: readonly ServerCategory[],
  after: readonly ServerCategory[]
): string[] {
  const kept = new Set<string>();
  for (const cat of after) for (const ch of cat.channels) if (isStudyRoomChannel(ch)) kept.add(ch.id);
  const removed: string[] = [];
  for (const cat of before) {
    for (const ch of cat.channels) if (isStudyRoomChannel(ch) && !kept.has(ch.id)) removed.push(ch.id);
  }
  return removed;
}

/** Whole seconds a member must still wait before posting again (0 = may post). Owners/admins are exempt. */
export function slowmodeWaitSeconds(
  role: StudyServerRole,
  channel: Pick<ServerChannel, "slowmodeSeconds">,
  lastPostAtMs: number | null,
  nowMs: number
): number {
  const gap = channel.slowmodeSeconds ?? 0;
  if (gap <= 0 || lastPostAtMs === null || canManageServer(role)) return 0;
  return Math.max(0, Math.ceil((lastPostAtMs + gap * 1000 - nowMs) / 1000));
}
