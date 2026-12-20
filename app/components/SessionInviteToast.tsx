"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { cornerToastVariants } from "@/lib/motion";
import { useAuth } from "./AuthProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { apiFetch } from "@/lib/api-transport";
import {
  fetchCachedJSON,
  patchClientCache,
  readCachedEntry,
  readCachedJSON,
  subscribeClientCache,
} from "@/lib/client-data-cache";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  sanitizeNotificationPreferences,
  type NotificationPreferences,
} from "@/lib/notification-preferences";

interface Invite {
  id: number;
  sender: {
    name: string | null;
    username: string;
    hunterRank: string;
  };
  subject: {
    id: number;
    title: string;
  } | null;
  createdAt: string;
}

export function SessionInviteToast() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  const { user } = useAuth();
  const userId = user?.id;
  const { simple } = useSuperSimple();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [groupAlertsAllowed, setGroupAlertsAllowed] = useState<boolean>(() => {
    const cached = readCachedJSON<{ preferences?: NotificationPreferences }>("/api/notifications/preferences", { staleMs: 120_000 });
    const prefs = cached?.preferences ? sanitizeNotificationPreferences(cached.preferences) : DEFAULT_NOTIFICATION_PREFERENCES;
    return prefs.masterEnabled && prefs.groupActivity;
  });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const loadPrefs = (forceFresh = false) => {
      void fetchCachedJSON<{ preferences?: NotificationPreferences }>(
        "/api/notifications/preferences",
        { credentials: "include" },
        {
          ttlMs: 30_000,
          staleMs: 120_000,
          forceFresh,
          onUpdate: (data) => {
            if (!cancelled && data?.preferences) {
              const prefs = sanitizeNotificationPreferences(data.preferences);
              setGroupAlertsAllowed(prefs.masterEnabled && prefs.groupActivity);
            }
          },
        }
      )
        .then((data) => {
          if (!cancelled && data?.preferences) {
            const prefs = sanitizeNotificationPreferences(data.preferences);
            setGroupAlertsAllowed(prefs.masterEnabled && prefs.groupActivity);
          }
        })
        .catch(() => {});
    };

    loadPrefs(false);
    const handlePrefsUpdate = () => loadPrefs(true);
    window.addEventListener("notification-preferences-updated", handlePrefsUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener("notification-preferences-updated", handlePrefsUpdate);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;
    let lastFetchAt = -Infinity;

    const isHidden = () =>
      typeof document !== "undefined" &&
      (document.hidden === true || document.visibilityState === "hidden");

    const clearFallbackTimer = () => {
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const stopPolling = () => {
      if (pollInterval !== null) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const applyInvites = (data: Invite[] | null) => {
      if (cancelled || !Array.isArray(data)) return;
      clearFallbackTimer();
      setInvites(data);
    };

    const fetchInvites = async (forceFresh = false) => {
      lastFetchAt = Date.now();
      try {
        const data = await fetchCachedJSON<Invite[]>(
          "/api/invites",
          {},
          { ttlMs: 15_000, staleMs: 60_000, forceFresh, onUpdate: applyInvites }
        );
        applyInvites(data);
      } catch (err) {
        console.error("Failed to fetch invites", err);
      }
    };

    const startPolling = () => {
      if (pollInterval !== null || isHidden()) return;
      pollInterval = setInterval(() => {
        if (isHidden()) {
          stopPolling();
          return;
        }
        void fetchInvites(true);
      }, 30_000);
    };

    const scheduleInitialFetch = () => {
      if (isHidden()) return;
      const isDashboardRoute = pathnameRef.current === "/dashboard";

      if (isDashboardRoute) {
        const warmEntry = readCachedEntry<Invite[]>("/api/invites", {
          ttlMs: 30_000,
          staleMs: 60_000,
        });
        if (!warmEntry && fallbackTimer === null) {
          fallbackTimer = setTimeout(() => {
            fallbackTimer = null;
            if (!cancelled && !isHidden() && !readCachedEntry("/api/invites", { ttlMs: 30_000 })) {
              void fetchInvites(false);
            }
          }, 4000);
        }
      } else {
        void fetchInvites(false);
      }
    };

    const unsubscribe = subscribeClientCache<Invite[]>("/api/invites", applyInvites);
    const warm = readCachedJSON<Invite[]>("/api/invites", { staleMs: 60_000 });
    if (warm) {
      applyInvites(warm);
    }

    if (!isHidden()) {
      scheduleInitialFetch();
      startPolling();
    }

    const handleVisibilityChange = () => {
      if (isHidden()) {
        stopPolling();
        clearFallbackTimer();
        return;
      }
      if (Date.now() - lastFetchAt >= 30_000) {
        const warmEntry = readCachedEntry<Invite[]>("/api/invites", {
          ttlMs: 15_000,
          staleMs: 60_000,
        });
        if (!warmEntry) {
          scheduleInitialFetch();
        } else if (warmEntry.stale) {
          void fetchInvites(true);
        }
      }
      startPolling();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      clearFallbackTimer();
      stopPolling();
      unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [userId]);

  const handleAction = async (inviteId: number, action: "ACCEPTED" | "DECLINED", subjectId?: number) => {
    try {
      await apiFetch(`/api/invites/${inviteId}`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ action })
      });

      setInvites(prev => prev.filter(inv => inv.id !== inviteId));
      patchClientCache<Invite[]>("/api/invites", (prev) =>
        Array.isArray(prev) ? prev.filter((inv) => inv.id !== inviteId) : []
      );

      if (action === "ACCEPTED") {
        if (subjectId) {
          router.push(`/focus?subjectId=${subjectId}`);
        } else {
          router.push("/focus");
        }
      }
    } catch (err) {
      console.error("Action failed", err);
    }
  };

  const visibleInvites = userId && groupAlertsAllowed ? invites : [];

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-3 pointer-events-none">
      <AnimatePresence>
        {visibleInvites.map(invite => (
          <motion.div
            key={invite.id}
            layout
            variants={cornerToastVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="system-card p-4 shadow-2xl flex flex-col gap-3 w-80 border-l-4 pointer-events-auto"
            style={{ borderLeftColor: "var(--accent-primary-light)" }}
          >
            {simple ? (
              <p className="text-sm font-medium text-text-primary truncate">
                {invite.sender.name || invite.sender.username}
              </p>
            ) : (
            <div>
              <h3 className="font-bold text-sm font-rajdhani text-accent-light">
                SESSION INVITE
              </h3>
              <p className="text-sm mt-1">
                <span className="font-medium text-text-primary">{invite.sender.name || invite.sender.username}</span> invited you to study 
                {invite.subject ? (
                  <span className="font-medium text-accent-light"> {invite.subject.title}</span>
                ) : " together"}.
              </p>
            </div>
            )}
            <div className="flex gap-2">
              <button 
                onClick={() => handleAction(invite.id, "ACCEPTED", invite.subject?.id)}
                className="flex-1 text-xs px-3 py-2 rounded font-medium transition-colors"
                style={{ background: "rgba(34, 197, 94, 0.2)", color: "var(--accent-green)", border: "1px solid rgba(34, 197, 94, 0.4)" }}
              >
                {simple ? "Accept" : "Join Session"}
              </button>
              <button 
                onClick={() => handleAction(invite.id, "DECLINED")}
                className="text-xs px-3 py-2 rounded text-text-muted hover:bg-surface-hover transition-colors"
              >
                Decline
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
