/**
 * Typed browser client for /api/servers/** (real, shared study servers) plus
 * the pure helpers the Rooms context uses to map responses and classify invite
 * input. The official Sylf server stays on /api/social/sylf-server.
 */
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import type {
  CreateServerChannelRequest,
  CreateServerRequest,
  ImportServersRequest,
  ImportServersResponse,
  ListServersResponse,
  ServerMembersResponse,
  ServerMessageResponse,
  ServerMessagesResponse,
  ServerResponse,
  StudyServerRole,
  StudyServerView,
  UpdateServerRequest,
} from "./server-api-contracts";
import { extractInviteCode } from "./server-dsl";
import type { ParsedServerDsl, ServerMessage, StudyServer } from "./types";

// ─── Pure helpers ───────────────────────────────────────────────────────────

/** Mirrors the server's invite alphabet (no 0/1/I/L/O) and length. */
const REAL_INVITE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const LEGACY_INVITE_PREFIX = "sylf1_";

export type InviteInputKind =
  | { kind: "empty" }
  | { kind: "real"; code: string }
  | { kind: "legacy"; raw: string }
  | { kind: "invalid" };

/** Normalises a real invite code the same way the API does. */
export function normalizeRealInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Sorts pasted invite input into a real 8-char code, a legacy blueprint code, or junk. */
export function classifyInviteInput(rawInput: string): InviteInputKind {
  const extracted = extractInviteCode(rawInput);
  if (!extracted) return { kind: "empty" };
  if (extracted.startsWith(LEGACY_INVITE_PREFIX)) return { kind: "legacy", raw: rawInput };
  const normalized = normalizeRealInviteCode(extracted);
  if (REAL_INVITE_PATTERN.test(normalized)) return { kind: "real", code: normalized };
  return { kind: "invalid" };
}

export function canManageRole(role: StudyServerRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** `${origin}/social?invite=<code>` */
export function buildRealInviteLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, "")}/social?invite=${encodeURIComponent(code)}`;
}

type Blueprint = Pick<StudyServer, "name" | "icon" | "accentHex" | "roles" | "categories">;

/** Turns a parsed blueprint (DSL or legacy invite) into a POST /api/servers body. */
export function blueprintToCreateRequest(blueprint: Blueprint): CreateServerRequest {
  return {
    name: blueprint.name,
    ...(blueprint.icon ? { icon: blueprint.icon } : {}),
    ...(blueprint.accentHex ? { accentHex: blueprint.accentHex } : {}),
    categories: blueprint.categories,
    roles: blueprint.roles,
  };
}

export function parsedDslToCreateRequest(
  parsed: Pick<ParsedServerDsl, "name" | "icon" | "accentHex" | "roles" | "categories">
): CreateServerRequest {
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
  return blueprintToCreateRequest({ ...parsed, categories });
}

/** Applies a fresh server response while keeping the already-loaded messages. */
export function mergeServerView(
  prev: StudyServer | undefined,
  next: StudyServerView
): StudyServerView {
  return { ...next, messages: prev?.messages ?? {} };
}

/** Replaces the list with fresh API views, preserving loaded messages by id. */
export function mergeServerList(
  prev: ReadonlyArray<StudyServer>,
  next: ReadonlyArray<StudyServerView> | null | undefined
): StudyServerView[] {
  // A malformed or empty response must never wipe the UI with a crash.
  if (!Array.isArray(next)) return prev.filter((s): s is StudyServerView => "myRole" in s);
  const byId = new Map(prev.map((s) => [s.id, s]));
  return next.map((view) => mergeServerView(byId.get(view.id), view));
}

function messageOrder(a: ServerMessage, b: ServerMessage): number {
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  const an = Number(a.id);
  const bn = Number(b.id);
  if (Number.isFinite(an) && Number.isFinite(bn)) return an - bn;
  return a.id.localeCompare(b.id);
}

/** Dedupes by id (incoming wins), orders oldest first, keeps the newest `limit`. */
export function mergeMessages(
  existing: ReadonlyArray<ServerMessage>,
  incoming: ReadonlyArray<ServerMessage>,
  limit = 200
): ServerMessage[] {
  const byId = new Map<string, ServerMessage>();
  for (const m of existing) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return Array.from(byId.values()).sort(messageOrder).slice(-limit);
}

/**
 * Merges a full (non-`after`) channel fetch into the loaded list.
 * The response is authoritative for the id window it covers: persisted rows inside
 * [min, max] that it omits were deleted. Rows newer than the response's max id
 * (confirmed after the request started) and in-flight `tmp-` rows are kept; so are
 * rows older than the window. An empty response never wipes the list.
 */
export function mergeFullMessages(
  existing: ReadonlyArray<ServerMessage>,
  response: ReadonlyArray<ServerMessage>,
  limit = 200
): ServerMessage[] {
  if (response.length === 0) return existing.slice();
  const ids = response.filter((m) => /^\d+$/.test(m.id)).map((m) => Number(m.id));
  if (ids.length === 0) return mergeMessages(existing, response, limit);
  const min = Math.min(...ids);
  const max = Math.max(...ids);
  const inResponse = new Set(response.map((m) => m.id));
  const kept = existing.filter((m) => {
    if (inResponse.has(m.id)) return false;
    if (!/^\d+$/.test(m.id)) return true; // optimistic row
    const n = Number(m.id);
    return n < min || n > max;
  });
  return mergeMessages(kept, response, limit);
}

/** Highest persisted (numeric) message id, for the `after=` cursor; skips optimistic tmp ids. */
export function lastPersistedMessageId(messages: ReadonlyArray<ServerMessage>): string | null {
  let best: number | null = null;
  for (const m of messages) {
    if (!/^\d+$/.test(m.id)) continue;
    const n = Number(m.id);
    if (best === null || n > best) best = n;
  }
  return best === null ? null : String(best);
}

/** Channel ids present in `next` but not in `prev` (finds a just-created channel). */
export function newChannelIds(
  prev: Pick<StudyServer, "categories"> | undefined,
  next: Pick<StudyServer, "categories">
): string[] {
  const before = new Set(prev?.categories.flatMap((c) => c.channels.map((ch) => ch.id)) ?? []);
  return next.categories.flatMap((c) => c.channels.map((ch) => ch.id)).filter((id) => !before.has(id));
}

// ─── Transport ──────────────────────────────────────────────────────────────

export class ServerApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ServerApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const hasBody = init?.body !== undefined;
  let res: Response;
  try {
    res = await fetchWithTimeout(apiFetch as typeof fetch, path, {
      cache: "no-store",
      ...init,
      headers: {
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ServerApiError("Network problem. Check your connection and try again.", 0);
  }
  let json: unknown = null;
  if ((res.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      json = await res.json();
    } catch {
      json = null;
    }
  }
  if (!res.ok) {
    const apiMessage =
      typeof json === "object" && json !== null && typeof (json as { error?: unknown }).error === "string"
        ? (json as { error: string }).error
        : null;
    const message =
      apiMessage ??
      (res.status === 429
        ? "You're doing that too quickly. Please wait a moment."
        : "Something went wrong. Please try again.");
    throw new ServerApiError(message, res.status);
  }
  return json as T;
}

const base = (id: string) => `/api/servers/${encodeURIComponent(id)}`;

export const serverApi = {
  list: () => request<ListServersResponse>("/api/servers"),
  create: (body: CreateServerRequest) =>
    request<ServerResponse>("/api/servers", { method: "POST", body: JSON.stringify(body) }),
  importLegacy: (body: ImportServersRequest) =>
    request<ImportServersResponse>("/api/servers/import", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  join: (inviteCode: string) =>
    request<ServerResponse & { alreadyMember: boolean }>("/api/servers/join", {
      method: "POST",
      body: JSON.stringify({ inviteCode }),
    }),
  get: (id: string) => request<ServerResponse>(base(id)),
  update: (id: string, body: UpdateServerRequest) =>
    request<ServerResponse>(base(id), { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => request<{ deleted: true }>(base(id), { method: "DELETE" }),
  leave: (id: string) => request<{ left: true }>(`${base(id)}/leave`, { method: "POST" }),
  createChannel: (id: string, body: CreateServerChannelRequest) =>
    request<ServerResponse>(`${base(id)}/channels`, { method: "POST", body: JSON.stringify(body) }),
  renameChannel: (id: string, body: { channelId: string; name?: string; topic?: string }) =>
    request<ServerResponse>(`${base(id)}/channels`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteChannel: (id: string, channelId: string) =>
    request<ServerResponse>(`${base(id)}/channels?channelId=${encodeURIComponent(channelId)}`, {
      method: "DELETE",
    }),
  members: (id: string) => request<ServerMembersResponse>(`${base(id)}/members`),
  kick: (id: string, userId: number) =>
    request<{ removed: true }>(`${base(id)}/members?userId=${userId}`, { method: "DELETE" }),
  setMyNickname: (id: string, nickname: string | null) =>
    request<ServerResponse>(`${base(id)}/members`, {
      method: "PATCH",
      body: JSON.stringify({ nickname }),
    }),
  messages: (id: string, channelId: string, after?: string | null) => {
    const q = new URLSearchParams({ channelId });
    if (after) q.set("after", after);
    return request<ServerMessagesResponse>(`${base(id)}/messages?${q.toString()}`);
  },
  postMessage: (id: string, body: { channelId: string; content: string; replyToId?: string }) =>
    request<ServerMessageResponse>(`${base(id)}/messages`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  editMessage: (id: string, messageId: string, content: string) =>
    request<ServerMessageResponse>(`${base(id)}/messages/${encodeURIComponent(messageId)}`, {
      method: "PATCH",
      body: JSON.stringify({ content }),
    }),
  deleteMessage: (id: string, messageId: string) =>
    request<{ deleted: true }>(`${base(id)}/messages/${encodeURIComponent(messageId)}`, {
      method: "DELETE",
    }),
};
