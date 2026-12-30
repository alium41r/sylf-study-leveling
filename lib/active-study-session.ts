"use client";

import { apiFetch } from "./api-transport";
import { invalidateClientCache, invalidateClientKeys } from "./client-data-cache";
import { deriveTimer, type TimerPhase, type TimerSnapshot } from "./timer-engine";
import { getTimerSync } from "./timer-sync";

export const LOCAL_TIMER_CHANGED_EVENT = "sylf:local-timer-changed";
export const TIMER_FORCE_ENDED_EVENT = "sylf:timer-force-ended";

const CACHE_KEY_PREFIX = "runningTimerState_";
const SECONDS_KEY_PREFIX = "runningTimerSeconds_";
const VALID_PHASES: readonly TimerPhase[] = ["focus", "short-break", "long-break", "rest", "done"];

export interface ActiveLocalStudySession {
  key: string;
  isRoom: boolean;
  roomId: number | null;
  subjectId: string | null;
  questId: string | null;
  sessionId: number | null;
  journalKey: string | null;
  phaseLabel: string | null;
  startedAt: string | null;
  snapshot: TimerSnapshot;
  timestamp: number;
}

function parseKeyMeta(key: string, userId: number): {
  isRoom: boolean;
  roomId: number | null;
  subjectId: string | null;
  questId: string | null;
} | null {
  const suffix = `_${userId}`;
  if (!key.startsWith(CACHE_KEY_PREFIX) || !key.endsWith(suffix)) return null;
  let body = key.slice(CACHE_KEY_PREFIX.length, key.length - suffix.length);
  let isRoom = false;
  let roomId: number | null = null;
  if (body.startsWith("room_")) {
    isRoom = true;
    const afterRoom = body.slice("room_".length);
    const sep = afterRoom.indexOf("_");
    if (sep <= 0) return null;
    const rawRoom = afterRoom.slice(0, sep);
    const parsedRoom = Number.parseInt(rawRoom, 10);
    roomId = Number.isFinite(parsedRoom) && parsedRoom > 0 ? parsedRoom : null;
    body = afterRoom.slice(sep + 1);
  }
  const [rawSubject, rawQuest] = body.split("_");
  return {
    isRoom,
    roomId,
    subjectId: rawSubject && rawSubject !== "general" ? rawSubject : null,
    questId: rawQuest && rawQuest !== "none" ? rawQuest : null,
  };
}

/**
 * Reads all active (non-ended) localStorage timer snapshots owned by `userId`,
 * newest first. Pure read: never mutates storage or network.
 */
export function readAllActiveLocalStudySessions(userId: number): ActiveLocalStudySession[] {
  if (typeof window === "undefined" || typeof localStorage === "undefined") return [];
  const results: ActiveLocalStudySession[] = [];
  try {
    let sync: ReturnType<typeof getTimerSync> | null = null;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      const meta = parseKeyMeta(key, userId);
      if (!meta) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== 2 || typeof parsed.focusMs !== "number") continue;
      if (parsed.ownerId && parsed.ownerId !== userId) continue;
      if (!VALID_PHASES.includes(parsed.phase) || parsed.phase === "done") continue;
      if (parsed.journalKey) {
        sync ??= getTimerSync(userId);
        if (sync.journal(parsed.journalKey)?.endedAt) continue;
      }

      const ts = typeof parsed.timestamp === "number" ? parsed.timestamp : 0;
      const restoredPhase = parsed.phase as TimerPhase;
      const persistedLive =
        parsed.cacheVersion === 3 || parsed.isPaused || !parsed.runningSinceMs
          ? 0
          : Math.max(0, (parsed.timestamp ?? parsed.runningSinceMs) - parsed.runningSinceMs);

      const snapshot: TimerSnapshot = {
        v: 2,
        focusMs: Math.max(0, parsed.focusMs - (restoredPhase === "focus" ? persistedLive : 0)),
        breakMs: Math.max(
          0,
          (parsed.breakMs ?? 0) - (restoredPhase !== "focus" && restoredPhase !== "done" ? persistedLive : 0)
        ),
        runningSinceMs:
          parsed.isPaused === true
            ? null
            : typeof parsed.runningSinceMs === "number"
              ? parsed.runningSinceMs
              : ts || Date.now(),
        isPaused: parsed.isPaused === true,
        phase: restoredPhase,
        remainingMs: typeof parsed.remainingMs === "number" ? parsed.remainingMs : null,
        timestamp: ts,
      };

      results.push({
        key,
        isRoom: meta.isRoom,
        roomId: meta.roomId,
        subjectId: meta.subjectId,
        questId: meta.questId,
        sessionId: typeof parsed.sessionId === "number" ? parsed.sessionId : null,
        journalKey: typeof parsed.journalKey === "string" ? parsed.journalKey : null,
        phaseLabel: typeof parsed.phaseLabel === "string" ? parsed.phaseLabel : null,
        startedAt: typeof parsed.startedAt === "string" ? parsed.startedAt : null,
        snapshot,
        timestamp: ts,
      });
    }
  } catch {
    /* ignore unreadable storage */
  }
  results.sort((a, b) => b.timestamp - a.timestamp);
  return results;
}

/**
 * Returns the newest active local study session for `userId`.
 * By default returns any active session (solo or room); pass `{ includeRoom: false }`
 * to read solo sessions only, or `{ onlyRoomId }` for a specific focus room.
 */
export function readActiveLocalStudySession(
  userId: number,
  options?: { includeRoom?: boolean; onlyRoomId?: number | null }
): ActiveLocalStudySession | null {
  const all = readAllActiveLocalStudySessions(userId);
  for (const item of all) {
    if (options?.onlyRoomId != null) {
      if (item.isRoom && item.roomId === options.onlyRoomId) return item;
      continue;
    }
    if (options?.includeRoom === false && item.isRoom) continue;
    return item;
  }
  return null;
}

export function buildFocusHrefForSession(session: {
  subjectId?: string | number | null;
  subjectName?: string | null;
  questId?: string | number | null;
}): string {
  const params = new URLSearchParams();
  if (session.subjectId != null && String(session.subjectId) !== "") {
    params.set("subjectId", String(session.subjectId));
  }
  if (session.subjectName) {
    params.set("subjectName", session.subjectName);
  }
  if (session.questId != null && String(session.questId) !== "") {
    params.set("questId", String(session.questId));
  }
  const qs = params.toString();
  return qs ? `/focus?${qs}` : "/focus";
}

function broadcastTimerDone(cacheKey: string, sessionId: number | null, journalKey: string | null) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const bc = new BroadcastChannel("sylf-timer-sync");
    bc.postMessage({
      key: cacheKey,
      ts: Date.now(),
      snap: {
        v: 2,
        focusMs: 0,
        breakMs: 0,
        runningSinceMs: null,
        isPaused: true,
        phase: "done",
        remainingMs: null,
        timestamp: Date.now(),
      },
      sessionId,
      journalKey,
    });
    bc.close();
  } catch {
    /* BroadcastChannel optional */
  }
}

export interface EndActiveStudySessionOptions {
  /** Scope cleanup to a specific focus room's local snapshot(s) when set. */
  roomId?: number | null;
  /** Optional server StudySession id (e.g. from AuthProvider) when ending a server-only/glitched session. */
  serverSessionId?: number | null;
  /** If true, also calls POST /api/sessions/end whenever no journal settled a session on the server. */
  ensureServerEnded?: boolean;
}

/**
 * Unified, race-free terminator for active study timer sessions.
 *
 * 1. Signals any mounted FocusScreen in this tab to freeze immediately so it
 *    cannot re-persist localStorage on unmount or tick.
 * 2. Reads matching localStorage timer snapshots, derives exact focus/break
 *    seconds, clears the cache keys, and broadcasts `phase: "done"` to other tabs.
 * 3. Finishes & drains matching TimerSync journals so credited study time settles.
 * 4. Calls `POST /api/sessions/end` (with `keepalive: true`) as an authoritative
 *    fallback whenever an open server session was not already closed by a journal
 *    (covering <15s sessions, cross-device sessions, and 38h zombie rows).
 */
export async function endActiveStudySessionClient(
  userId: number,
  options: EndActiveStudySessionOptions = {}
): Promise<{ endedLocal: number; endedServer: boolean }> {
  const nowMs = Date.now();
  const endedAtIso = new Date(nowMs).toISOString();

  // 1. Freeze any mounted FocusScreen in this tab before clearing storage.
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(TIMER_FORCE_ENDED_EVENT, {
        detail: { ownerId: userId, roomId: options.roomId ?? null },
      })
    );
  }

  const allLocal = readAllActiveLocalStudySessions(userId);
  const matching =
    options.roomId != null
      ? allLocal.filter((s) => s.isRoom && (s.roomId === options.roomId || s.roomId === null))
      : allLocal;

  const sync = typeof localStorage !== "undefined" ? getTimerSync(userId) : null;
  let journalSettledSessionId: number | null = null;
  let primaryDerived: { sessionId: number | null; focusSec: number; breakSec: number } | null = null;

  for (const item of matching) {
    const derived = deriveTimer(item.snapshot, nowMs);
    if (!primaryDerived) {
      primaryDerived = {
        sessionId: item.sessionId,
        focusSec: derived.focusSec,
        breakSec: derived.breakSec,
      };
    }

    // Remove localStorage & sessionStorage timer keys.
    try {
      localStorage.removeItem(item.key);
      const secondsKey = `${SECONDS_KEY_PREFIX}${item.key.slice(CACHE_KEY_PREFIX.length)}`;
      sessionStorage.removeItem(secondsKey);
      sessionStorage.removeItem("runningTimerSeconds");
    } catch {
      /* ignore storage errors */
    }

    broadcastTimerDone(item.key, item.sessionId, item.journalKey);

    if (sync && item.journalKey) {
      try {
        const journal = sync.journal(item.journalKey);
        if (journal && !journal.endedAt) {
          sync.finish(item.journalKey, derived.focusSec, derived.breakSec, false, endedAtIso);
          sync.wake();
          if (journal.sessionId) {
            journalSettledSessionId = journal.sessionId;
          }
        }
      } catch {
        /* fallback to POST /api/sessions/end below */
      }
    }
  }

  // Wait for a journal drain if it owned the server session; skip the extra
  // POST /api/sessions/end round-trip when the journal already settled the exact target.
  let journalDrainedCleanly = false;
  if (sync && journalSettledSessionId != null) {
    try {
      await sync.drain(true);
      journalDrainedCleanly = sync.status().pending === 0;
    } catch {
      /* fall through to server sweep */
    }
  }

  const targetSessionId = primaryDerived?.sessionId ?? options.serverSessionId ?? null;
  const journalCoveredTarget =
    journalDrainedCleanly &&
    journalSettledSessionId != null &&
    (targetSessionId === null || targetSessionId === journalSettledSessionId);

  const shouldCallServerEnd =
    !journalCoveredTarget &&
    (options.ensureServerEnded === true ||
      options.serverSessionId != null ||
      matching.length > 0 ||
      (sync ? sync.status().pending > 0 : false));

  let endedServer = journalCoveredTarget;
  if (shouldCallServerEnd && typeof fetch === "function") {
    try {
      const payload: Record<string, unknown> = {
        expectedOwnerId: userId,
        endedAt: endedAtIso,
      };
      if (primaryDerived) {
        if (primaryDerived.sessionId != null) payload.sessionId = primaryDerived.sessionId;
        // Only send claimed focus/break seconds when backed by an actual local snapshot.
        // Closing a server-only/zombie session omits focusSeconds so no ghost XP is credited.
        payload.focusSeconds = primaryDerived.focusSec;
        payload.breakSeconds = primaryDerived.breakSec;
      } else if (options.serverSessionId != null) {
        payload.sessionId = options.serverSessionId;
      }

      const res = await apiFetch("/api/sessions/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        keepalive: true,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        endedServer = true;
      }
    } catch {
      /* best-effort network cleanup; journal retains durability when offline */
    }
  }

  // Invalidate client caches & notify listeners.
  for (const key of [
    "/api/user/stats",
    "/api/friends",
    "/api/subjects",
    "/api/quests",
    "/api/profile/",
    "profile:",
  ]) {
    invalidateClientCache(key);
  }
  invalidateClientKeys(["/api/dashboard/bootstrap", `dashboard_bootstrap:${userId}`]);

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LOCAL_TIMER_CHANGED_EVENT, { detail: { ownerId: userId } }));
  }

  return { endedLocal: matching.length, endedServer };
}
