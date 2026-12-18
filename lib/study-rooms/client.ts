"use client";

/**
 * Browser helpers for study rooms. All requests go through apiFetch so the
 * native/mobile base URL and auth header are applied.
 */
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import { invalidateClientCache } from "@/lib/client-data-cache";
import type {
  JoinStudyRoomResponse,
  PostStudyRoomMessageResponse,
  StudyRoomMessagesResponse,
  StudyRoomOccupancyResponse,
  StudyRoomScope,
} from "@/lib/study-rooms/contracts";

export class StudyRoomRequestError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "StudyRoomRequestError";
  }
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  const body = text ? (JSON.parse(text) as unknown) : {};
  if (!response.ok) {
    const record = (body ?? {}) as { error?: unknown; message?: unknown; code?: unknown };
    const message =
      (typeof record.message === "string" && record.message) ||
      (typeof record.error === "string" && record.error) ||
      "Something went wrong";
    throw new StudyRoomRequestError(message, response.status, typeof record.code === "string" ? record.code : undefined);
  }
  return body as T;
}

function request(path: string, init?: RequestInit): Promise<Response> {
  return fetchWithTimeout(apiFetch as typeof fetch, path, init);
}

/** Find-or-create the room for a scope and join it (leaves any other room). */
export async function joinStudyRoom(scope: StudyRoomScope): Promise<JoinStudyRoomResponse> {
  const result = await readJson<JoinStudyRoomResponse>(
    await request("/api/study-rooms/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope }),
    }),
  );
  invalidateClientCache("/api/focus-party");
  return result;
}

export async function fetchStudyRoomOccupancy(
  query: { conversationIds: number[] } | { serverId: string },
  init?: { signal?: AbortSignal },
): Promise<StudyRoomOccupancyResponse> {
  const params = new URLSearchParams();
  if ("serverId" in query) params.set("serverId", query.serverId);
  else params.set("conversationIds", query.conversationIds.join(","));
  return readJson<StudyRoomOccupancyResponse>(
    await request(`/api/study-rooms/occupancy?${params.toString()}`, { signal: init?.signal }),
  );
}

export async function fetchRoomMessages(
  partyId: number,
  afterId?: number,
  init?: { signal?: AbortSignal },
): Promise<StudyRoomMessagesResponse> {
  const suffix = afterId ? `?after=${afterId}` : "";
  return readJson<StudyRoomMessagesResponse>(
    await request(`/api/focus-party/${partyId}/messages${suffix}`, { signal: init?.signal }),
  );
}

export async function sendRoomMessage(partyId: number, content: string): Promise<PostStudyRoomMessageResponse> {
  return readJson<PostStudyRoomMessageResponse>(
    await request(`/api/focus-party/${partyId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    }),
  );
}
