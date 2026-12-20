"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Loader2, LogOut } from "lucide-react";
import { useAuth } from "./AuthProvider";
import {
  deriveMemberTimer,
  type FocusPartyStateView,
  type FocusPartySummaryView,
  type FocusTimerState,
} from "@/lib/focus-party-types";
import styles from "./MinimizedFocusRoomCard.module.css";

const HEARTBEAT_INTERVAL_MS = 45_000;

interface ActiveRoomSnapshot {
  partyId: number;
  name: string;
  timerState: FocusTimerState;
  accumulatedSeconds: number;
  currentStartedAt: string | null;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/**
 * Floating minimized Focus Room card shown on non-room routes while the user
 * stays connected to an active room (e.g. after pressing `<` Back).
 */
export function MinimizedFocusRoomCard() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const router = useRouter();
  const [room, setRoom] = useState<ActiveRoomSnapshot | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [liveSeconds, setLiveSeconds] = useState(0);
  const mountedRef = useRef(true);

  const fetchActiveRoom = useCallback(async () => {
    if (!userId || typeof fetch !== "function") {
      setRoom(null);
      return;
    }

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
        setLiveSeconds(0);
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
          setLiveSeconds(0);
        }
        return;
      }

      const state = (await detailRes.json()) as FocusPartyStateView;
      if (!mountedRef.current) return;
      if (!state?.party || state.party.disbandedAt) {
        setRoom(null);
        setLiveSeconds(0);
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
      setLiveSeconds(
        deriveMemberTimer(
          snapshot.accumulatedSeconds,
          snapshot.currentStartedAt,
          snapshot.timerState,
          Date.now()
        ).liveSeconds
      );
    } catch {
      /* ignore transient network failures */
    }
  }, [userId]);

  useEffect(() => {
    mountedRef.current = true;
    queueMicrotask(() => {
      if (mountedRef.current) void fetchActiveRoom();
    });

    const onChange = () => {
      void fetchActiveRoom();
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        void fetchActiveRoom();
      }
    };

    window.addEventListener("focus-party-state-changed", onChange);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      mountedRef.current = false;
      window.removeEventListener("focus-party-state-changed", onChange);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [fetchActiveRoom]);

  // 1 Hz local clock only while actively focusing inside the minimized room.
  useEffect(() => {
    if (!room) return;
    const tick = () => {
      setLiveSeconds(
        deriveMemberTimer(
          room.accumulatedSeconds,
          room.currentStartedAt,
          room.timerState,
          Date.now()
        ).liveSeconds
      );
    };
    tick();
    if (room.timerState !== "FOCUSING") return;
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [room]);

  // Keep presence alive while minimized, and beacon-leave on actual tab close / unload.
  const partyId = room?.partyId ?? null;
  useEffect(() => {
    if (!partyId) return;

    const sendHeartbeat = () => {
      void fetch(`/api/focus-party/${partyId}/heartbeat`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
    };

    const id = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);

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

    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [partyId]);

  const handleReturn = useCallback(() => {
    if (!room) return;
    router.push(`/focus-party/${room.partyId}/focus`);
  }, [room, router]);

  const handleLeave = useCallback(async () => {
    if (!room || leaving) return;
    const targetId = room.partyId;
    setLeaving(true);
    setRoom(null);
    setLiveSeconds(0);
    try {
      await fetch(`/api/focus-party/${targetId}`, {
        method: "DELETE",
        credentials: "include",
      });
    } catch {
      /* still notify listeners so UI reconciles */
    } finally {
      setLeaving(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("focus-party-state-changed"));
      }
    }
  }, [room, leaving]);

  if (!room || !userId) return null;

  return (
    <aside
      className={styles.card}
      aria-label={`Active study room: ${room.name}`}
      data-testid="minimized-focus-room-card"
    >
      <button
        type="button"
        className={styles.bodyBtn}
        onClick={handleReturn}
        aria-label={`Return to ${room.name}`}
      >
        <div className={styles.meta}>
          <span className={styles.roomRow}>
            <span className={styles.liveDot} aria-hidden="true" />
            <span className={styles.roomName}>{room.name}</span>
          </span>
          <span className={styles.label}>Time studied</span>
        </div>
        <span className={styles.clock} data-testid="minimized-room-clock">
          {formatClock(liveSeconds)}
        </span>
      </button>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.returnBtn}
          onClick={handleReturn}
          aria-label="Return to room"
        >
          <span className={styles.returnLabel}>Return to room</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.leaveBtn}
          onClick={() => void handleLeave()}
          disabled={leaving}
          aria-label="Leave room"
          data-testid="minimized-room-leave-btn"
        >
          {leaving ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <LogOut size={14} aria-hidden="true" />
          )}
          <span>Leave</span>
        </button>
      </div>
    </aside>
  );
}
