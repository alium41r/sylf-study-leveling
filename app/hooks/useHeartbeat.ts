"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "../components/AuthProvider";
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
 */
export function useHeartbeat() {
  const { user } = useAuth();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;

    const isVisible = () =>
      typeof document === "undefined" || document.visibilityState === "visible";

    const sendHeartbeat = () => {
      if (!isVisible()) return;
      fetch("/api/user/heartbeat", {
        method: "POST",
      }).catch(() => {}); // Silently fail
    };

    const stopSchedule = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    const startSchedule = () => {
      stopSchedule();
      if (!isVisible()) return;
      const { connected } = getRealtimeStatus();
      intervalRef.current = setInterval(() => {
        if (!isVisible()) {
          stopSchedule();
          return;
        }
        sendHeartbeat();
      }, connected ? 5 * 60_000 : 60_000);
    };

    // Send immediately on mount when visible — durable anchor for lastSeenAt.
    if (isVisible()) {
      sendHeartbeat();
      startSchedule();
    }

    const handleVisibilityChange = () => {
      if (isVisible()) {
        sendHeartbeat();
        startSchedule();
      } else {
        stopSchedule();
      }
    };

    // Re-schedule when presence connectivity changes (joined/left the channel).
    const unsubscribe = subscribeRealtimeStatus(() => {
      startSchedule();
    });

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopSchedule();
      unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [userId]);
}
