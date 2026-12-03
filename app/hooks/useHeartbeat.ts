"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "../components/AuthProvider";
import { resolveApiUrl } from "../../lib/api-transport";
import {
  getRealtimeStatus,
  subscribeRealtimeStatus,
} from "../../lib/realtime-status";

/**
 * Sends a heartbeat to the server to track online presence.
 *
 * Fast path: when a Supabase Realtime presence channel is live (see
 * useRealtimePresence), online/offline state comes from the presence channel
 * and the DB heartbeat only runs every 5 minutes to keep `lastSeenAt` fresh
 * as a durable fallback. Without Realtime configured it stays on the classic
 * 60-second cadence.
 *
 * Pauses completely while the document is hidden and resumes on visibility,
 * sending an immediate anchor heartbeat only if the previous beat is stale.
 */
export function useHeartbeat() {
  const { user } = useAuth();
  const userId = user?.id;
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!userId) return;

    let lastSentAt = -Infinity;

    const isHidden = () =>
      typeof document !== "undefined" &&
      (document.hidden === true || document.visibilityState === "hidden");

    const getIntervalMs = () =>
      getRealtimeStatus().connected ? 5 * 60_000 : 60_000;

    const sendHeartbeat = () => {
      lastSentAt = Date.now();
      fetch(resolveApiUrl("/api/user/heartbeat"), {
        method: "POST",
      }).catch(() => {}); // Silently fail
    };

    const clearSchedule = () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    const startSchedule = () => {
      clearSchedule();
      if (isHidden()) return;
      intervalRef.current = setInterval(() => {
        if (isHidden()) {
          clearSchedule();
          return;
        }
        sendHeartbeat();
      }, getIntervalMs());
    };

    if (!isHidden()) {
      // Send immediately on mount — durable anchor for lastSeenAt.
      sendHeartbeat();
      startSchedule();
    }

    const handleVisibilityChange = () => {
      if (isHidden()) {
        clearSchedule();
        return;
      }
      if (Date.now() - lastSentAt >= getIntervalMs()) {
        sendHeartbeat();
      }
      startSchedule();
    };

    // Re-schedule when presence connectivity changes (joined/left the channel).
    const unsubscribe = subscribeRealtimeStatus(() => {
      if (isHidden()) {
        clearSchedule();
        return;
      }
      startSchedule();
    });

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearSchedule();
      unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [userId]);
}
