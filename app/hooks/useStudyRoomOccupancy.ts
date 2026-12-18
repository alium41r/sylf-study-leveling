"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchStudyRoomOccupancy } from "@/lib/study-rooms/client";
import type { StudyRoomOccupancy } from "@/lib/study-rooms/contracts";

export type StudyRoomOccupancyQuery = { conversationIds: number[] } | { serverId: string };

const POLL_MS = 20_000;
const EMPTY_ROOMS = new Map<string, StudyRoomOccupancy>();

function queryKey(query: StudyRoomOccupancyQuery | null): string {
  if (!query) return "";
  if ("serverId" in query) return `s:${query.serverId}`;
  return `c:${[...new Set(query.conversationIds)].sort((a, b) => a - b).join(",")}`;
}

/** Live-ish study room occupancy: polls while visible, refreshes on focus. */
export function useStudyRoomOccupancy(query: StudyRoomOccupancyQuery | null): {
  rooms: Map<string, StudyRoomOccupancy>;
  refresh: () => void;
} {
  const key = queryKey(query);
  const [rooms, setRooms] = useState<Map<string, StudyRoomOccupancy>>(() => new Map());
  const abortRef = useRef<AbortController | null>(null);
  // Rebuild the query from the stable key so identical queries share one effect.
  const stable = useMemo<StudyRoomOccupancyQuery | null>(() => {
    if (!key) return null;
    if (key.startsWith("s:")) return { serverId: key.slice(2) };
    const ids = key.slice(2).split(",").filter(Boolean).map(Number);
    return ids.length > 0 ? { conversationIds: ids } : null;
  }, [key]);

  const load = useCallback(async () => {
    if (!stable) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const data = await fetchStudyRoomOccupancy(stable, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setRooms(new Map(data.rooms.map((room) => [room.scopeKey, room])));
    } catch {
      // Keep the last known occupancy; the next tick retries.
    }
  }, [stable]);

  useEffect(() => {
    if (!stable) return;
    queueMicrotask(() => void load());
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const startPolling = () => {
      stop();
      timer = setInterval(() => void load(), POLL_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void load();
        startPolling();
      } else {
        stop();
      }
    };
    const onFocus = () => void load();
    if (document.visibilityState === "visible") startPolling();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      abortRef.current?.abort();
    };
  }, [stable, load]);

  const refresh = useCallback(() => void load(), [load]);
  // With no query there is nothing to show; stale rooms from an earlier query stay hidden.
  return { rooms: stable ? rooms : EMPTY_ROOMS, refresh };
}
