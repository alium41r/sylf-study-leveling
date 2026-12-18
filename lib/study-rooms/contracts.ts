/**
 * Study rooms: the shared contract for studying together.
 *
 * A study room is a FocusParty with a scope. Private parties (invite-only,
 * the original Focus Party) keep working; scoped rooms are found-or-created
 * from the place they belong to:
 *   - a DM conversation        ("Study together" in a DM header or profile)
 *   - a group conversation     (private small groups, separate from servers)
 *   - a server study channel   (a server has many rooms; members join freely)
 *
 * A user is in at most one active room at a time: joining a room leaves the
 * previous one. Rooms have no small seat cap any more (MAX_STUDY_ROOM_MEMBERS
 * is a sanity ceiling enforced in the database).
 *
 * Client and server both import this file. Keep it free of server-only code.
 */
import type { FocusTimerState } from "@/lib/focus-party-types";

/** Database-enforced ceiling for one room (was 4). */
export const MAX_STUDY_ROOM_MEMBERS = 200;

/** Longest room chat message, in characters. */
export const MAX_ROOM_MESSAGE_LENGTH = 1000;

/** How many room messages the history endpoint returns at most. */
export const ROOM_MESSAGE_PAGE_SIZE = 100;

export type StudyRoomKind = "PRIVATE" | "DM" | "GROUP" | "SERVER";

export type StudyRoomScope =
  | { kind: "dm"; conversationId: number }
  | { kind: "group"; conversationId: number }
  | { kind: "server"; serverId: string; channelId: string };

/** Stable key for a scope, used to match occupancy results to UI rows. */
export function studyRoomScopeKey(scope: StudyRoomScope): string {
  if (scope.kind === "server") return `srv:${scope.serverId}:${scope.channelId}`;
  return `conv:${scope.conversationId}`;
}

/** Someone currently in a room, as shown in sidebars, headers and lobbies. */
export interface StudyRoomOccupant {
  userId: number;
  username: string;
  name: string | null;
  avatarUrl: string | null;
  timerState: FocusTimerState;
  /** Focus seconds in this room's current session (live at response time). */
  liveSeconds: number;
}

export interface StudyRoomOccupancy {
  scopeKey: string;
  /** The active room for this scope, or null when nobody is studying there. */
  partyId: number | null;
  name: string | null;
  occupants: StudyRoomOccupant[];
  /** Total occupants (occupants may be truncated to the first 12 for lists). */
  count: number;
}

/** POST /api/study-rooms/join  body: { scope: StudyRoomScope } */
export interface JoinStudyRoomRequest {
  scope: StudyRoomScope;
}

/** Response of POST /api/study-rooms/join. */
export interface JoinStudyRoomResponse {
  partyId: number;
  /** True when this call created the room. */
  created: boolean;
}

/**
 * GET /api/study-rooms/occupancy?conversationIds=1,2,3
 * GET /api/study-rooms/occupancy?serverId=<id>
 * Only scopes the caller may see are returned (participant / server member).
 */
export interface StudyRoomOccupancyResponse {
  rooms: StudyRoomOccupancy[];
}

export interface StudyRoomMessageSender {
  id: number;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

/** A room chat message (table FocusPartyMessage). */
export interface StudyRoomMessageView {
  id: number;
  partyId: number;
  senderId: number;
  content: string;
  createdAt: string;
  sender: StudyRoomMessageSender;
}

/** GET /api/focus-party/[id]/messages?after=<messageId>  → oldest first. */
export interface StudyRoomMessagesResponse {
  messages: StudyRoomMessageView[];
}

/** POST /api/focus-party/[id]/messages  body: { content } */
export interface PostStudyRoomMessageResponse {
  message: StudyRoomMessageView;
}

/** Where a room lives, carried on FocusPartySummaryView. */
export interface StudyRoomScopeFields {
  kind: StudyRoomKind;
  conversationId: number | null;
  serverId: string | null;
  channelId: string | null;
}

/** Route of the two-page study room screen. */
export function studyRoomHref(partyId: number): string {
  return `/focus-party/${partyId}/focus`;
}
