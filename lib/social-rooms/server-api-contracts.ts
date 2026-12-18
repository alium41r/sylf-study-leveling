/**
 * Real, multi-user study servers: the API contract.
 *
 * User-created servers used to live only in localStorage (a joiner got a
 * private copy). They now live in Postgres (StudyServer, StudyServerMember,
 * StudyServerMessage) and are shared by every member. Responses reuse the
 * client shapes from lib/social-rooms/types.ts so the Rooms UI keeps working.
 *
 * The official "Sylf" server (srv-sylf-official) stays on
 * /api/social/sylf-server and is not stored in these tables.
 *
 * Channels live in the server's `categories` JSON (ServerCategory[]). A channel
 * of kind "focus" or "voice" is a study room: members join it through
 * POST /api/study-rooms/join with { kind: "server", serverId, channelId }.
 */
import type {
  ServerCategory,
  ServerChannelKind,
  ServerMemberSummary,
  ServerMessage,
  ServerRole,
  StudyServer,
} from "@/lib/social-rooms/types";

/** Members per server (sanity ceiling). */
export const MAX_SERVER_MEMBERS = 1000;
/** Servers one user may own. */
export const MAX_OWNED_SERVERS = 25;
/** Channels per server across all categories. */
export const MAX_SERVER_CHANNELS = 80;
export const MAX_SERVER_MESSAGE_LENGTH = 2000;
export const SERVER_MESSAGE_PAGE_SIZE = 100;

export type StudyServerRole = "owner" | "admin" | "member";

/**
 * A server as the API returns it: StudyServer with `messages` always `{}`
 * (messages are fetched per channel) and the caller's own role.
 */
export interface StudyServerView extends StudyServer {
  myRole: StudyServerRole;
  description?: string | null;
}

/** GET /api/servers → servers the caller is a member of. */
export interface ListServersResponse {
  servers: StudyServerView[];
}

/** POST /api/servers */
export interface CreateServerRequest {
  name: string;
  icon?: string;
  accentHex?: string;
  description?: string;
  categories?: ServerCategory[];
  roles?: ServerRole[];
}

/** POST /api/servers/import — one-time upload of legacy localStorage servers. */
export interface ImportServersRequest {
  servers: Array<Pick<StudyServer, "id" | "name" | "icon" | "accentHex" | "categories" | "roles">>;
}

export interface ServerResponse {
  server: StudyServerView;
}

export interface ImportServersResponse {
  servers: StudyServerView[];
  /** legacy local id → new server id */
  idMap: Record<string, string>;
}

/** PATCH /api/servers/[id] (owner/admin) */
export interface UpdateServerRequest {
  name?: string;
  icon?: string | null;
  accentHex?: string | null;
  description?: string | null;
  categories?: ServerCategory[];
  roles?: ServerRole[];
}

/** POST /api/servers/join */
export interface JoinServerRequest {
  inviteCode: string;
}

/** POST /api/servers/[id]/channels (owner/admin) → ServerResponse */
export interface CreateServerChannelRequest {
  name: string;
  kind: ServerChannelKind;
  /** Existing category id; when absent, categoryName creates/uses a category. */
  categoryId?: string;
  categoryName?: string;
  topic?: string;
}

/** GET /api/servers/[id]/members */
export interface ServerMembersResponse {
  members: ServerMemberSummary[];
  /** People removed from the server (owner/admin only; absent for members). Unban: DELETE /api/servers/[id]/bans?userId= */
  bans?: ServerBanSummary[];
}

export interface ServerBanSummary {
  userId: number;
  username: string;
  name: string | null;
  avatarUrl: string | null;
}

/** GET /api/servers/[id]/messages?channelId=<id>&after=<messageId> → oldest first */
export interface ServerMessagesResponse {
  messages: ServerMessage[];
}

/** POST /api/servers/[id]/messages */
export interface PostServerMessageRequest {
  channelId: string;
  content: string;
  replyToId?: string;
}

export interface ServerMessageResponse {
  message: ServerMessage;
}
