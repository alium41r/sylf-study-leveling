"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const POLL_INTERVAL_MS = 30_000;
const STORAGE_KEY_PREFIX = "sylf:social-channel-read:";
export const SOCIAL_UNREAD_UPDATED_EVENT = "social-unread-updated";

export interface ServerPingEntry {
  serverId: string;
  channelId: string;
  latestPingAt: string;
}

interface UnreadSummaryResponse {
  unreadDmCount?: number;
  groupPingCount?: number;
  serverPings?: ServerPingEntry[];
}

function getStorageKey(userId: number): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

function readChannelReadMap(userId: number): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function notifySocialUnreadUpdated(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SOCIAL_UNREAD_UPDATED_EVENT));
}

export function markServerChannelRead(
  userId: number,
  serverId: string,
  channelId: string
): void {
  if (typeof window === "undefined") return;
  try {
    const map = readChannelReadMap(userId);
    map[`${serverId}:${channelId}`] = new Date().toISOString();
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota/availability errors
  }
  notifySocialUnreadUpdated();
}

function countUnreadServerPings(
  userId: number,
  serverPings: ServerPingEntry[]
): number {
  if (serverPings.length === 0) return 0;
  const readMap = readChannelReadMap(userId);
  let unread = 0;
  for (const ping of serverPings) {
    const pingMs = Date.parse(ping.latestPingAt);
    if (!Number.isFinite(pingMs)) continue;
    const readRaw = readMap[`${ping.serverId}:${ping.channelId}`];
    const readMs = readRaw ? Date.parse(readRaw) : 0;
    if (!Number.isFinite(readMs) || pingMs > readMs) {
      unread += 1;
    }
  }
  return unread;
}

export function useSocialUnreadIndicator(
  userId: number | undefined
): { hasUnread: boolean; count: number } {
  const [state, setState] = useState<{
    userId: number | undefined;
    unreadDmCount: number;
    groupPingCount: number;
    serverPings: ServerPingEntry[];
    readRevision: number;
  }>({
    userId,
    unreadDmCount: 0,
    groupPingCount: 0,
    serverPings: [],
    readRevision: 0,
  });

  const inFlightRef = useRef<AbortController | null>(null);

  const fetchSummary = useCallback(async () => {
    if (!userId) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }

    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;

    try {
      const res = await fetch("/api/social/unread-summary", {
        credentials: "include",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as UnreadSummaryResponse;
      if (controller.signal.aborted) return;

      const unreadDmCount =
        typeof data.unreadDmCount === "number" && Number.isFinite(data.unreadDmCount)
          ? Math.max(0, Math.floor(data.unreadDmCount))
          : 0;
      const groupPingCount =
        typeof data.groupPingCount === "number" && Number.isFinite(data.groupPingCount)
          ? Math.max(0, Math.floor(data.groupPingCount))
          : 0;
      const serverPings = Array.isArray(data.serverPings)
        ? data.serverPings.filter(
            (p): p is ServerPingEntry =>
              Boolean(p) &&
              typeof p.serverId === "string" &&
              typeof p.channelId === "string" &&
              typeof p.latestPingAt === "string"
          )
        : [];

      setState((prev) => ({
        userId,
        unreadDmCount,
        groupPingCount,
        serverPings,
        readRevision: prev.readRevision + 1,
      }));
    } catch {
      // Ignore aborts and transient network failures
    } finally {
      if (inFlightRef.current === controller) {
        inFlightRef.current = null;
      }
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      inFlightRef.current?.abort();
      inFlightRef.current = null;
      return;
    }

    const kickoff = setTimeout(() => {
      void fetchSummary();
    }, 0);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchSummary();
      }
    }, POLL_INTERVAL_MS);

    const handleFocus = () => {
      void fetchSummary();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchSummary();
      }
    };

    const handleUpdated = () => {
      setState((prev) => ({ ...prev, readRevision: prev.readRevision + 1 }));
      void fetchSummary();
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener(SOCIAL_UNREAD_UPDATED_EVENT, handleUpdated);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearTimeout(kickoff);
      clearInterval(interval);
      inFlightRef.current?.abort();
      inFlightRef.current = null;
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener(SOCIAL_UNREAD_UPDATED_EVENT, handleUpdated);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [userId, fetchSummary]);

  if (!userId || state.userId !== userId) {
    return { hasUnread: false, count: 0 };
  }

  // readRevision ensures recomputation after local markServerChannelRead calls
  void state.readRevision;
  const serverPingCount = countUnreadServerPings(userId, state.serverPings);
  const count = state.unreadDmCount + state.groupPingCount + serverPingCount;
  return { hasUnread: count > 0, count };
}
