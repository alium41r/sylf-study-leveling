"use client";

// ============================================================================
// useRealtimePresence — Supabase Realtime presence for online/offline status.
// ============================================================================
// Joins the shared `presence:global` channel and tracks { id: <userId> }.
// Every connected client appears in onlineUserIds within ~1s of opening the
// app and disappears on close/refresh — no DB writes, no 60s heartbeat lag.
//
// Graceful degradation: when Supabase env keys are missing or the minted-JWT
// route reports disabled, this hook is a no-op and callers keep using the
// API's lastSeenAt-based isOnline flag.
// ============================================================================
import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useAuth } from "@/app/components/AuthProvider";
import {
  attachRealtimeAuth,
  getSupabaseBrowser,
  isRealtimeConfigured,
} from "@/lib/supabase-browser";
import { setRealtimeStatus } from "@/lib/realtime-status";

const PRESENCE_CHANNEL = "presence:global";

export interface RealtimePresence {
  /** Supabase env configured and JWT minted — channel was attempted. */
  enabled: boolean;
  /** Channel currently SUBSCRIBED (live presence sync). */
  connected: boolean;
  /** User ids currently connected to the presence channel. */
  onlineUserIds: Set<number>;
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    (document.hidden === true || document.visibilityState === "hidden")
  );
}

const EMPTY_USER_IDS = new Set<number>();

export function useRealtimePresence(): RealtimePresence {
  const { user } = useAuth();
  const userId = user?.id;

  const [enabled, setEnabled] = useState(false);
  const [connected, setConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<number>>(new Set());

  const enabledRef = useRef(false);

  useEffect(() => {
    if (!userId || !isRealtimeConfigured()) {
      enabledRef.current = false;
      setRealtimeStatus({ enabled: false, connected: false });
      return;
    }

    let disposed = false;
    let connectEpoch = 0;
    let channel: RealtimeChannel | null = null;

    const disconnect = () => {
      connectEpoch++;
      const activeChannel = channel;
      channel = null;
      if (activeChannel) {
        try {
          activeChannel.untrack().catch(() => {});
          const sb = getSupabaseBrowser();
          if (sb && typeof sb.removeChannel === "function") {
            void sb.removeChannel(activeChannel);
          } else {
            void activeChannel.unsubscribe();
          }
        } catch {
          // Channel already torn down.
        }
      }
      if (!disposed) {
        setConnected(false);
      }
      setRealtimeStatus({ enabled: enabledRef.current, connected: false });
    };

    const connect = () => {
      if (disposed || isDocumentHidden() || channel) return;
      const epoch = ++connectEpoch;

      (async () => {
        const sb = await attachRealtimeAuth();
        if (!sb || disposed || epoch !== connectEpoch || isDocumentHidden()) return;
        if (!enabledRef.current) {
          enabledRef.current = true;
          setEnabled(true);
        }

        const nextChannel = sb.channel(PRESENCE_CHANNEL, {
          config: { presence: { key: String(userId) } },
        });
        channel = nextChannel;

        const collectPresence = () => {
          if (disposed || epoch !== connectEpoch || channel !== nextChannel) return;
          const ids = new Set<number>();
          for (const [, states] of Object.entries(
            nextChannel.presenceState<{ id?: number; ts?: number }>()
          )) {
            for (const state of states) {
              if (typeof state?.id === "number") ids.add(state.id);
            }
          }
          setOnlineUserIds(ids);
        };

        nextChannel.on("presence", { event: "sync" }, collectPresence);
        nextChannel.on("presence", { event: "join" }, collectPresence);
        nextChannel.on("presence", { event: "leave" }, collectPresence);

        nextChannel.subscribe(async (status) => {
          if (disposed || epoch !== connectEpoch || channel !== nextChannel) return;
          if (status === "SUBSCRIBED") {
            setConnected(true);
            setRealtimeStatus({ enabled: true, connected: true });
            await nextChannel.track({ id: userId, ts: Date.now() });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setConnected(false);
            setRealtimeStatus({ enabled: true, connected: false });
          }
        });
      })().catch((err) => {
        console.warn("[realtime] presence join failed — falling back to heartbeat:", err);
      });
    };

    const handleVisibilityChange = () => {
      if (isDocumentHidden()) {
        disconnect();
      } else {
        connect();
      }
    };

    if (!isDocumentHidden()) {
      connect();
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      disconnect();
      enabledRef.current = false;
      setRealtimeStatus({ enabled: false, connected: false });
    };
  }, [userId]);

  const activeEnabled = enabled && Boolean(userId) && isRealtimeConfigured();
  const activeConnected = connected && activeEnabled;
  const activeOnlineUserIds = activeEnabled ? onlineUserIds : EMPTY_USER_IDS;

  return { enabled: activeEnabled, connected: activeConnected, onlineUserIds: activeOnlineUserIds };
}
