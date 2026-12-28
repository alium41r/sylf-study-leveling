"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCachedJSON, invalidateClientCache } from "@/lib/client-data-cache";
import {
  buildConnectionsMap,
  stripPrivacyMeta,
  type ConnectedAccountInfo,
  type SessionItem,
} from "./account-model";

const DEFAULT_PRIVACY: Record<string, string> = {
  profileVisibility: "PUBLIC",
  showOnlineStatus: "PUBLIC",
  showCurrentSession: "PUBLIC",
  showStudyHours: "PUBLIC",
  showRank: "PUBLIC",
  showAchievements: "PUBLIC",
  allowFriendRequests: "PUBLIC",
  allowDirectMessages: "FRIENDS",
};

/**
 * One owner for the three lists the Account page shows (linked providers, sessions, privacy):
 * the tiles and the security ring read them without opening a sheet, and the sheets edit them.
 * Same endpoints and cache windows as the sections used before.
 */
export function useAccountData(userId: number | undefined) {
  const [connections, setConnections] = useState<Record<string, ConnectedAccountInfo> | null>(null);
  const [connectionsError, setConnectionsError] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[] | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<Record<string, string>>(DEFAULT_PRIVACY);
  const [privacySaved, setPrivacySaved] = useState<Record<string, string> | null>(null);

  const mountedRef = useRef(true);
  const sessionsGen = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadConnections = useCallback(async () => {
    const apply = (payload: { connections?: ConnectedAccountInfo[] } | null) => {
      if (mountedRef.current && payload?.connections) {
        setConnections(buildConnectionsMap(payload.connections));
        setConnectionsError(false);
      }
    };
    try {
      const data = await fetchCachedJSON<{ connections?: ConnectedAccountInfo[] }>(
        "/api/user/connections",
        { credentials: "include" },
        { ttlMs: 30_000, staleMs: 120_000, onUpdate: apply }
      );
      if (!data?.connections && mountedRef.current) setConnectionsError(true);
      apply(data);
    } catch (err) {
      console.error("Failed to load connections:", err);
      if (mountedRef.current) setConnectionsError(true);
    }
  }, []);

  const loadSessions = useCallback(async () => {
    const gen = ++sessionsGen.current;
    const current = () => mountedRef.current && sessionsGen.current === gen;
    setSessionsLoading(true);
    setSessionsError(null);
    const apply = (payload: { sessions?: SessionItem[]; error?: string } | null) => {
      if (current() && payload && !payload.error) {
        setSessions(payload.sessions || []);
        setSessionsError(null);
      }
    };
    try {
      const data = await fetchCachedJSON<{ sessions?: SessionItem[]; error?: string }>(
        "/api/user/sessions",
        { credentials: "include" },
        { ttlMs: 20_000, staleMs: 120_000, onUpdate: apply }
      );
      if (!current()) return;
      if (data && !data.error) setSessions(data.sessions || []);
      else setSessionsError(data?.error || "Couldn't load devices");
    } catch (err) {
      if (current()) {
        console.error("Error fetching sessions:", err);
        setSessionsError("Couldn't reach the server");
      }
    } finally {
      if (current()) setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void loadConnections();
      void loadSessions();
    });
    return () => {
      active = false;
    };
  }, [userId, loadConnections, loadSessions]);

  const [privacyLoaded, setPrivacyLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(async () => {
      if (cancelled) return;
      if (!userId) {
        setPrivacyLoaded(true);
        return;
      }
      const apply = (data: Record<string, unknown> | null) => {
        if (cancelled || !data) return;
        const settings = stripPrivacyMeta(data);
        setPrivacy(settings);
        setPrivacySaved(settings);
      };
      try {
        const data = await fetchCachedJSON<Record<string, unknown>>(
          "/api/user/privacy",
          {},
          { ttlMs: 30_000, staleMs: 120_000, onUpdate: apply }
        );
        apply(data);
      } catch (err) {
        console.error("Failed to load privacy settings", err);
      } finally {
        if (!cancelled) setPrivacyLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const privacyDirty = privacySaved !== null && JSON.stringify(privacy) !== JSON.stringify(privacySaved);
  useEffect(() => {
    if (!privacyDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [privacyDirty]);

  const removeSession = useCallback((id: string) => {
    invalidateClientCache("/api/user/sessions");
    setSessions((prev) => (prev ? prev.filter((session) => session.id !== id) : prev));
  }, []);

  const setPrivacyValue = useCallback((key: string, value: string) => {
    setPrivacy((prev) => ({ ...prev, [key]: value }));
  }, []);

  const markPrivacySaved = useCallback(() => {
    setPrivacySaved(privacy);
  }, [privacy]);

  return {
    connections,
    connectionsError,
    reloadConnections: loadConnections,
    sessions,
    sessionsLoading,
    sessionsError,
    reloadSessions: loadSessions,
    removeSession,
    privacy,
    privacyLoaded,
    privacyDirty,
    setPrivacyValue,
    markPrivacySaved,
  };
}

export type AccountData = ReturnType<typeof useAccountData>;
