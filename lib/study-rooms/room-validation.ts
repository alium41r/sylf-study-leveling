/**
 * Pure request parsing for study rooms. No database or server-only imports, so
 * routes, the service and unit tests share one set of rules.
 */
import type { FocusTimerState } from "@/lib/focus-party-types";
import {
  MAX_ROOM_MESSAGE_LENGTH,
  studyRoomScopeKey,
  type StudyRoomKind,
  type StudyRoomOccupant,
  type StudyRoomScope,
} from "./contracts";

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Most conversation ids one occupancy request may carry. */
export const MAX_OCCUPANCY_CONVERSATIONS = 100;
/** Occupants returned per room in lists; `count` always carries the full total. */
export const MAX_LISTED_OCCUPANTS = 12;

/** Largest value of a Postgres INTEGER column; larger ids would 500 in Prisma. */
export const MAX_DB_INT = 2147483647;

/** Strict positive integer that fits a Postgres INTEGER, or null. */
export function positiveInt(value: unknown): number | null {
  if (typeof value === "string") {
    if (!/^\d{1,10}$/.test(value)) return null;
    value = Number(value);
  }
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MAX_DB_INT ? value : null;
}

/** Validates an untrusted scope (request body) into a StudyRoomScope, or null. */
export function parseStudyRoomScope(input: unknown): StudyRoomScope | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (raw.kind === "dm" || raw.kind === "group") {
    const conversationId = positiveInt(raw.conversationId);
    return conversationId === null ? null : { kind: raw.kind, conversationId };
  }
  if (raw.kind === "server") {
    const { serverId, channelId } = raw;
    if (typeof serverId !== "string" || typeof channelId !== "string") return null;
    if (!ID_RE.test(serverId) || !ID_RE.test(channelId)) return null;
    return { kind: "server", serverId, channelId };
  }
  return null;
}

export interface StudyRoomRpcArgs {
  kind: Exclude<StudyRoomKind, "PRIVATE">;
  conversationId: number | null;
  serverId: string | null;
  channelId: string | null;
}

/** Maps a scope to the arguments of public.join_or_create_study_room. */
export function scopeToRpcArgs(scope: StudyRoomScope): StudyRoomRpcArgs {
  if (scope.kind === "server") {
    return { kind: "SERVER", conversationId: null, serverId: scope.serverId, channelId: scope.channelId };
  }
  return {
    kind: scope.kind === "dm" ? "DM" : "GROUP",
    conversationId: scope.conversationId,
    serverId: null,
    channelId: null,
  };
}

export type OccupancyQuery =
  | { conversationIds: number[]; serverId?: undefined }
  | { serverId: string; conversationIds?: undefined };

/** Parses ?conversationIds=1,2,3 or ?serverId=<id>; null when neither is valid. */
export function parseOccupancyQuery(params: URLSearchParams): OccupancyQuery | null {
  const serverId = params.get("serverId");
  if (serverId !== null) return ID_RE.test(serverId) ? { serverId } : null;

  const raw = params.get("conversationIds");
  if (raw === null) return null;
  const ids = new Set<number>();
  for (const part of raw.split(",")) {
    if (!part) continue;
    const id = positiveInt(part.trim());
    if (id === null) return null;
    ids.add(id);
    if (ids.size > MAX_OCCUPANCY_CONVERSATIONS) return null;
  }
  return ids.size > 0 ? { conversationIds: [...ids] } : null;
}

/** Parses the ?after= cursor; undefined when absent, null when malformed. */
export function parseAfterId(raw: string | null): number | undefined | null {
  if (raw === null || raw === "") return undefined;
  return positiveInt(raw) ?? (raw === "0" ? undefined : null);
}

/** Trims and validates room chat content. */
export function validateRoomMessageContent(
  raw: unknown
): { ok: true; content: string } | { ok: false; reason: string } {
  if (typeof raw !== "string") return { ok: false, reason: "Message content is required" };
  const content = raw.trim();
  if (!content) return { ok: false, reason: "Message content is required" };
  if (content.length > MAX_ROOM_MESSAGE_LENGTH) {
    return { ok: false, reason: `Messages can be up to ${MAX_ROOM_MESSAGE_LENGTH} characters.` };
  }
  return { ok: true, content };
}

const STATE_RANK: Record<FocusTimerState, number> = { FOCUSING: 0, PAUSED: 1, NOT_STARTED: 2, LEFT: 3 };

/** Studiers first (focusing, then paused), longest session first; truncated for lists. */
export function pickListedOccupants(occupants: StudyRoomOccupant[]): StudyRoomOccupant[] {
  return [...occupants]
    .sort((a, b) => STATE_RANK[a.timerState] - STATE_RANK[b.timerState] || b.liveSeconds - a.liveSeconds)
    .slice(0, MAX_LISTED_OCCUPANTS);
}

/** Scope key for a stored room row, matching studyRoomScopeKey(scope). */
export function roomRowScopeKey(row: {
  conversationId: number | null;
  serverId: string | null;
  channelId: string | null;
}): string | null {
  if (row.serverId && row.channelId) {
    return studyRoomScopeKey({ kind: "server", serverId: row.serverId, channelId: row.channelId });
  }
  if (row.conversationId !== null) return studyRoomScopeKey({ kind: "dm", conversationId: row.conversationId });
  return null;
}
