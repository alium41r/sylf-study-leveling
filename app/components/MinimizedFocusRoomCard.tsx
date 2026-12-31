"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Loader2, LogOut, Square } from "lucide-react";
import { useAuth } from "./AuthProvider";
import {
  deriveMemberTimer,
  type FocusPartyStateView,
  type FocusPartySummaryView,
  type FocusTimerState,
} from "@/lib/focus-party-types";
import { deriveTimer, isBreakPhase, MAX_SESSION_FOCUS_SECONDS } from "@/lib/timer-engine";
import { readCachedJSON } from "@/lib/client-data-cache";
import {
  buildFocusHrefForSession,
  endActiveStudySessionClient,
  LOCAL_TIMER_CHANGED_EVENT,
  readActiveLocalStudySession,
  type ActiveLocalStudySession,
} from "@/lib/active-study-session";
import { getTimerSync, TIMER_SYNC_EVENT } from "@/lib/timer-sync";
import { SESSION_ENDED_EVENT } from "./SessionEndToast";
import styles from "./MinimizedFocusRoomCard.module.css";

const HEARTBEAT_INTERVAL_MS = 45_000;

interface ActiveRoomSnapshot {
  partyId: number;
  name: string;
  timerState: FocusTimerState;
  accumulatedSeconds: number;
  currentStartedAt: string | null;
}

function isDocumentVisible(): boolean {
  return (
    typeof document === "undefined" ||
    (document.hidden !== true && document.visibilityState === "visible")
  );
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function lookupCachedSubjectName(subjectId: string | number | null | undefined): string | null {
  if (subjectId == null || subjectId === "") return null;
  const list = readCachedJSON<Array<{ id: number; name: string }>>("/api/subjects", {
    staleMs: 86_400_000,
  });
  return list?.find((subject) => String(subject.id) === String(subjectId))?.name ?? null;
}

/**
 * Compact top-center floating Studying bar shown on non-focus routes whenever:
 *  1. The user stays connected to a Focus Room (e.g. after pressing `<` Back to
 *     browse the app while studying), OR
 *  2. The user exited the solo `/focus` page with an active timer still running
 *     or paused locally, OR
 *  3. The server still reports an open StudySession (including cross-device or
 *     stale/glitched sessions) so it never hides silently on the user's account.
 */
/** `roomsOnly` is for Sylf World, which shows a person's own timer over their desk. */
export function MinimizedFocusRoomCard({ roomsOnly = false }: { roomsOnly?: boolean } = {}) {
  const auth = useAuth();
  const user = auth?.user ?? null;
  const refreshStats = auth?.refreshStats;
  const userId = user?.id ?? null;
  const router = useRouter();

  const [room, setRoom] = useState<ActiveRoomSnapshot | null>(null);
  const [localSession, setLocalSession] = useState<ActiveLocalStudySession | null>(() =>
    userId != null && typeof window !== "undefined"
      ? readActiveLocalStudySession(userId, { includeRoom: false })
      : null
  );
  const [dismissedServerKey, setDismissedServerKey] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const mountedRef = useRef(true);
  const fetchingRoomRef = useRef(false);

  const serverSessionKey = useMemo(() => {
    if (!user?.id) return null;
    if (user.activeSessionId != null) return `id:${user.activeSessionId}`;
    if (user.activeSessionStartedAt) return `at:${user.activeSessionStartedAt}`;
    return null;
  }, [user?.id, user?.activeSessionId, user?.activeSessionStartedAt]);

  const rereadLocal = useCallback(() => {
    if (userId == null || typeof window === "undefined") {
      setLocalSession(null);
      return;
    }
    setLocalSession(readActiveLocalStudySession(userId, { includeRoom: false }));
  }, [userId]);

  const fetchActiveRoom = useCallback(async () => {
    if (!userId || typeof fetch !== "function") {
      setRoom(null);
      return;
    }
    if (fetchingRoomRef.current) return;
    fetchingRoomRef.current = true;

    try {
      const overviewRes = await fetch("/api/focus-party", {
        credentials: "include",
        cache: "no-store",
      });
      if (!overviewRes.ok) return;
      const overview = (await overviewRes.json()) as {
        activeParty?: FocusPartySummaryView | null;
      };
      const active = overview.activeParty;
      if (!mountedRef.current) return;
      if (!active || active.disbandedAt) {
        setRoom(null);
        return;
      }

      const detailRes = await fetch(`/api/focus-party/${active.id}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!mountedRef.current) return;

      if (!detailRes.ok) {
        if (detailRes.status === 403 || detailRes.status === 404) {
          setRoom(null);
        }
        return;
      }

      const state = (await detailRes.json()) as FocusPartyStateView;
      if (!mountedRef.current) return;
      if (!state?.party || state.party.disbandedAt) {
        setRoom(null);
        return;
      }

      const me = state.activeSession?.members?.find((m) => m.userId === userId);
      const snapshot: ActiveRoomSnapshot = {
        partyId: state.party.id,
        name: state.party.name || active.name || "Focus Room",
        timerState: me?.timerState ?? "NOT_STARTED",
        accumulatedSeconds: me?.accumulatedSeconds ?? 0,
        currentStartedAt: me?.currentStartedAt ?? null,
      };
      setRoom(snapshot);
      setNowMs(Date.now());
    } catch {
      /* ignore transient network failures */
    } finally {
      fetchingRoomRef.current = false;
    }
  }, [userId]);

  // Initial load + event-driven refreshes (respects document visibility).
  useEffect(() => {
    mountedRef.current = true;
    queueMicrotask(() => {
      if (!mountedRef.current) return;
      rereadLocal();
      if (isDocumentVisible()) {
        void fetchActiveRoom();
      }
    });

    const onPartyChange = () => {
      if (isDocumentVisible()) void fetchActiveRoom();
      rereadLocal();
    };
    const onLocalChange = () => {
      rereadLocal();
      setNowMs(Date.now());
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith("runningTimerState_") || event.key.startsWith("sylf_timer_journal_v1:")) {
        rereadLocal();
        setNowMs(Date.now());
      }
    };
    const onVisible = () => {
      if (isDocumentVisible()) {
        setNowMs(Date.now());
        rereadLocal();
        void fetchActiveRoom();
      }
    };

    window.addEventListener("focus-party-state-changed", onPartyChange);
    window.addEventListener(LOCAL_TIMER_CHANGED_EVENT, onLocalChange);
    window.addEventListener(TIMER_SYNC_EVENT, onLocalChange);
    window.addEventListener(SESSION_ENDED_EVENT, onLocalChange);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    const channel =
      typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("sylf-timer-sync") : null;
    if (channel) {
      channel.onmessage = onLocalChange;
    }

    return () => {
      mountedRef.current = false;
      window.removeEventListener("focus-party-state-changed", onPartyChange);
      window.removeEventListener(LOCAL_TIMER_CHANGED_EVENT, onLocalChange);
      window.removeEventListener(TIMER_SYNC_EVENT, onLocalChange);
      window.removeEventListener(SESSION_ENDED_EVENT, onLocalChange);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      channel?.close();
    };
  }, [fetchActiveRoom, rereadLocal]);

  // Determine the active presentation mode in priority order:
  // 1. Focus Room  2. Local Solo Timer  3. Server-only open / glitched StudySession
  const serverOpen = useMemo(() => {
    if (!user?.id || !serverSessionKey || serverSessionKey === dismissedServerKey) return null;
    // Never flash a server-only bar for a session whose END is already recorded
    // locally (e.g. during the brief window between POST /api/sessions and PATCH END).
    if (
      typeof window !== "undefined" &&
      getTimerSync(user.id).isSessionEndedLocally(user.activeSessionId)
    ) {
      return null;
    }
    const state =
      user.activeSessionState ??
      (user.activeSessionStartedAt ? "RUNNING" : "PAUSED");
    const startedAt = user.activeSessionRunningSince ?? user.activeSessionStartedAt ?? null;
    return {
      sessionId: user.activeSessionId ?? null,
      state,
      startedAt,
      studySeconds: Math.max(0, user.activeSessionStudySeconds ?? 0),
      subjectId: user.activeSessionSubjectId ?? null,
      subjectName:
        user.activeSessionSubjectName ??
        lookupCachedSubjectName(user.activeSessionSubjectId) ??
        null,
      questId: user.activeSessionQuestId ?? null,
    };
  }, [user, serverSessionKey, dismissedServerKey]);

  const activeMode = room
    ? ("room" as const)
    : localSession
      ? ("local" as const)
      : serverOpen
        ? ("server" as const)
        : null;

  const isTicking =
    activeMode === "room"
      ? room?.timerState === "FOCUSING"
      : activeMode === "local"
        ? Boolean(localSession && !localSession.snapshot.isPaused)
        : activeMode === "server"
          ? serverOpen?.state === "RUNNING"
          : false;

  // 1 Hz local clock strictly while visible and actively ticking.
  useEffect(() => {
    if (!activeMode || !isTicking) return;
    let id: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (id || !isDocumentVisible()) return;
      setNowMs(Date.now());
      id = setInterval(() => {
        if (isDocumentVisible()) {
          setNowMs(Date.now());
        }
      }, 1000);
    };

    const stop = () => {
      if (id) {
        clearInterval(id);
        id = null;
      }
    };

    const onVisibility = () => {
      if (isDocumentVisible()) start();
      else stop();
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeMode, isTicking]);

  // Keep Focus Room presence alive while minimized (paused when document.hidden),
  // and beacon-leave on actual tab close / unload.
  const partyId = room?.partyId ?? null;
  useEffect(() => {
    if (!partyId) return;

    let id: ReturnType<typeof setInterval> | null = null;
    const sendHeartbeat = () => {
      if (!isDocumentVisible()) return;
      void fetch(`/api/focus-party/${partyId}/heartbeat`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
    };

    const start = () => {
      if (id || !isDocumentVisible()) return;
      id = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
    };

    const stop = () => {
      if (id) {
        clearInterval(id);
        id = null;
      }
    };

    const onVisibility = () => {
      if (isDocumentVisible()) {
        sendHeartbeat();
        start();
      } else {
        stop();
      }
    };

    const onPageHide = (event: PageTransitionEvent) => {
      if (event.persisted) return;
      const url = `/api/focus-party/${partyId}/leave`;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          navigator.sendBeacon(url);
          return;
        }
      } catch {
        /* fallback */
      }
      try {
        void fetch(url, { method: "POST", keepalive: true, credentials: "include" });
      } catch {
        /* ignore */
      }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [partyId]);

  const display = useMemo(() => {
    if (activeMode === "room" && room) {
      const derived = deriveMemberTimer(
        room.accumulatedSeconds,
        room.currentStartedAt,
        room.timerState,
        nowMs
      );
      return {
        title: room.name,
        subtitle: "Time studied",
        clockSeconds: derived.liveSeconds,
        tone: derived.isFocusing ? ("live" as const) : ("paused" as const),
        ariaLabel: `Active study room: ${room.name}`,
        returnAria: "Return to room",
        returnLabel: "Return",
        endAria: "Leave room",
        endLabel: "End",
      };
    }

    if (activeMode === "local" && localSession) {
      const derived = deriveTimer(localSession.snapshot, nowMs);
      const onBreak = isBreakPhase(localSession.snapshot.phase);
      const subjectName =
        lookupCachedSubjectName(localSession.subjectId) ??
        (localSession.subjectId && String(user?.activeSessionSubjectId ?? "") === localSession.subjectId
          ? user?.activeSessionSubjectName ?? null
          : null);
      const title = subjectName || "Focus session";
      const subtitle = localSession.snapshot.isPaused
        ? "Paused"
        : onBreak
          ? "On break"
          : "Studying";
      return {
        title,
        subtitle,
        clockSeconds: derived.focusSec,
        tone: localSession.snapshot.isPaused ? ("paused" as const) : ("live" as const),
        ariaLabel: `Active study session: ${title}`,
        returnAria: "Return to timer",
        returnLabel: "Return",
        endAria: "End study session",
        endLabel: "End",
      };
    }

    if (activeMode === "server" && serverOpen) {
      let elapsed = serverOpen.studySeconds;
      let isStale = false;
      if (serverOpen.state === "RUNNING" && serverOpen.startedAt) {
        const startedMs = new Date(serverOpen.startedAt).getTime();
        if (Number.isFinite(startedMs)) {
          const wallDelta = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
          if (wallDelta > MAX_SESSION_FOCUS_SECONDS) {
            isStale = true;
            elapsed = Math.max(elapsed, wallDelta);
          } else {
            elapsed = Math.max(elapsed, serverOpen.studySeconds + wallDelta);
          }
        }
      }
      const title = serverOpen.subjectName || "Focus session";
      const subtitle = isStale
        ? "Still running"
        : serverOpen.state === "PAUSED"
          ? "Paused"
          : "Studying";
      return {
        title,
        subtitle,
        clockSeconds: elapsed,
        tone: isStale || serverOpen.state === "PAUSED" ? ("paused" as const) : ("live" as const),
        ariaLabel: `Active study session: ${title}`,
        returnAria: "Return to timer",
        returnLabel: "Return",
        endAria: "End study session",
        endLabel: "End",
      };
    }

    return null;
  }, [activeMode, room, localSession, serverOpen, nowMs, user?.activeSessionSubjectId, user?.activeSessionSubjectName]);

  const handleReturn = useCallback(() => {
    if (activeMode === "room" && room) {
      router.push(`/focus-party/${room.partyId}/focus`);
      return;
    }
    if (activeMode === "local" && localSession) {
      const subjectName = lookupCachedSubjectName(localSession.subjectId);
      router.push(
        buildFocusHrefForSession({
          subjectId: localSession.subjectId,
          subjectName,
          questId: localSession.questId,
        })
      );
      return;
    }
    if (activeMode === "server" && serverOpen) {
      router.push(
        buildFocusHrefForSession({
          subjectId: serverOpen.subjectId,
          subjectName: serverOpen.subjectName,
          questId: serverOpen.questId,
        })
      );
    }
  }, [activeMode, room, localSession, serverOpen, router]);

  const handleEnd = useCallback(async () => {
    if (!userId || leaving || !activeMode) return;
    setLeaving(true);

    const targetRoomId = activeMode === "room" ? room?.partyId ?? null : null;
    const targetServerSessionId =
      activeMode === "local"
        ? localSession?.sessionId ?? user?.activeSessionId ?? null
        : activeMode === "server"
          ? serverOpen?.sessionId ?? null
          : user?.activeSessionId ?? null;

    // Optimistically clear the bar immediately so feedback feels instant.
    if (targetRoomId != null) {
      setRoom(null);
    } else if (activeMode === "local") {
      setLocalSession(null);
    }
    if (serverSessionKey != null) {
      setDismissedServerKey(serverSessionKey);
    }

    try {
      await endActiveStudySessionClient(userId, {
        roomId: targetRoomId,
        serverSessionId: targetServerSessionId,
        ensureServerEnded: true,
      });

      if (targetRoomId != null) {
        await fetch(`/api/focus-party/${targetRoomId}`, {
          method: "DELETE",
          credentials: "include",
        });
      }
    } catch {
      /* still notify listeners so UI reconciles cleanly */
    } finally {
      setLeaving(false);
      if (typeof window !== "undefined" && targetRoomId != null) {
        window.dispatchEvent(new CustomEvent("focus-party-state-changed"));
      }
      void refreshStats?.();
    }
  }, [
    userId,
    leaving,
    activeMode,
    room?.partyId,
    localSession?.sessionId,
    serverOpen?.sessionId,
    serverSessionKey,
    user?.activeSessionId,
    refreshStats,
  ]);

  if (!activeMode || !display || !userId || (roomsOnly && activeMode !== "room")) return null;

  const isRoom = activeMode === "room";

  return (
    <aside
      className={`aloft-surface liquid-glass-floating ${styles.card}`}
      data-level="float"
      data-study-source={activeMode}
      aria-label={display.ariaLabel}
      data-testid="minimized-focus-room-card"
    >
      <button
        type="button"
        className={styles.bodyBtn}
        onClick={handleReturn}
        aria-label={`Return to ${display.title}`}
      >
        <span
          className={styles.liveDot}
          data-tone={display.tone}
          aria-hidden="true"
        />
        <span className={styles.meta}>
          <span className={styles.roomName}>{display.title}</span>
          <span className={styles.sep} aria-hidden="true">·</span>
          <span className={styles.label}>{display.subtitle}</span>
        </span>
        <span className={styles.clock} data-testid="minimized-room-clock">
          {formatClock(display.clockSeconds)}
        </span>
      </button>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.returnBtn}
          onClick={handleReturn}
          aria-label={display.returnAria}
          title={display.returnAria}
        >
          <span className={styles.returnLabel}>{display.returnLabel}</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.leaveBtn}
          onClick={() => void handleEnd()}
          disabled={leaving}
          aria-label={display.endAria}
          title={display.endAria}
          data-testid="minimized-room-leave-btn"
        >
          {leaving ? (
            <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          ) : isRoom ? (
            <LogOut size={13} aria-hidden="true" />
          ) : (
            <Square size={12} aria-hidden="true" />
          )}
          <span>{display.endLabel}</span>
        </button>
      </div>
    </aside>
  );
}
