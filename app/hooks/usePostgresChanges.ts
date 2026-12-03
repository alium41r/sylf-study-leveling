"use client";

// ============================================================================
// usePostgresChanges — push-based updates instead of REST polling.
// ============================================================================
// Subscribes to Supabase Realtime postgres_changes events for the given
// table/event filters and invokes `onEvent` for every row change. Requires:
//   • NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY env
//   • SUPABASE_JWT_SECRET server-side (minted authenticated JWT)
//   • The tables added to the `supabase_realtime` publication and RLS SELECT
//     policies for `authenticated` — see scripts/db/supabase-realtime-setup.sql
//
// Until all of that is in place the hook simply stays disconnected and the
// pages keep their (slower) REST fallback polling.
// ============================================================================
import { useEffect, useRef, useState } from "react";
import type {
  RealtimeChannel,
  RealtimePostgresChangesPayload,
} from "@supabase/supabase-js";
import { attachRealtimeAuth, getSupabaseBrowser, isRealtimeConfigured } from "@/lib/supabase-browser";

export interface PostgresChangeFilter {
  event: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  /** e.g. "conversationId=eq.42" */
  filter?: string;
}

export interface UsePostgresChangesOptions {
  /**
   * Coalesce bursty change notifications per table over this window (ms)
   * before invoking `onEvent`. Defaults to 250ms for reload triggers; pass `0`
   * when every individual row payload must be delivered immediately.
   */
  coalesceMs?: number;
}

let nextChannelInstanceId = 0;

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    (document.hidden === true || document.visibilityState === "hidden")
  );
}

export function usePostgresChanges(
  filters: PostgresChangeFilter[],
  onEvent: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void,
  options: UsePostgresChangesOptions = {}
): { enabled: boolean; connected: boolean } {
  const { coalesceMs = 250 } = options;
  const [connected, setConnected] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const filterKey = JSON.stringify(filters);

  useEffect(() => {
    if (!isRealtimeConfigured() || filters.length === 0) {
      return;
    }

    let disposed = false;
    let connectEpoch = 0;
    let channel: RealtimeChannel | null = null;
    let coalesceTimer: ReturnType<typeof setTimeout> | null = null;
    const pendingByTable = new Map<string, RealtimePostgresChangesPayload<Record<string, unknown>>>();

    const clearCoalesce = () => {
      if (coalesceTimer !== null) {
        clearTimeout(coalesceTimer);
        coalesceTimer = null;
      }
      pendingByTable.clear();
    };

    const flushPending = () => {
      coalesceTimer = null;
      if (disposed || isDocumentHidden() || pendingByTable.size === 0) {
        pendingByTable.clear();
        return;
      }
      const batch = Array.from(pendingByTable.values());
      pendingByTable.clear();
      for (const payload of batch) {
        onEventRef.current(payload);
      }
    };

    const enqueueEvent = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
      if (disposed || isDocumentHidden()) return;
      if (coalesceMs <= 0) {
        onEventRef.current(payload);
        return;
      }
      pendingByTable.set(payload.table, payload);
      if (coalesceTimer === null) {
        coalesceTimer = setTimeout(flushPending, coalesceMs);
      }
    };

    const disconnect = () => {
      connectEpoch++;
      clearCoalesce();
      const activeChannel = channel;
      channel = null;
      if (activeChannel) {
        try {
          const sb = getSupabaseBrowser();
          if (sb && typeof sb.removeChannel === "function") {
            void sb.removeChannel(activeChannel);
          } else {
            void activeChannel.unsubscribe();
          }
        } catch {
          // Already torn down.
        }
      }
      if (!disposed) {
        setConnected(false);
      }
    };

    const connect = () => {
      if (disposed || isDocumentHidden() || channel) return;
      const epoch = ++connectEpoch;
      const channelName = `db-changes-${++nextChannelInstanceId}`;

      (async () => {
        const sb = await attachRealtimeAuth();
        if (!sb || disposed || epoch !== connectEpoch || isDocumentHidden()) return;
        setEnabled(true);

        let nextChannel = sb.channel(channelName);
        for (const filter of filters) {
          nextChannel = nextChannel.on(
            "postgres_changes",
            {
              event: filter.event,
              schema: "public",
              table: filter.table,
              ...(filter.filter ? { filter: filter.filter } : {}),
            },
            (payload) => {
              if (!disposed && epoch === connectEpoch) {
                enqueueEvent(payload);
              }
            }
          );
        }
        channel = nextChannel;

        nextChannel.subscribe((status) => {
          if (disposed || epoch !== connectEpoch || channel !== nextChannel) return;
          setConnected(status === "SUBSCRIBED");
        });
      })().catch((err) => {
        console.warn("[realtime] postgres_changes join failed — staying on polling:", err);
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, coalesceMs]);

  const activeEnabled = enabled && isRealtimeConfigured() && filters.length > 0;
  const activeConnected = connected && activeEnabled;

  return { enabled: activeEnabled, connected: activeConnected };
}
