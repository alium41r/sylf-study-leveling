"use client";

import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import { getTimerSync } from "@/lib/timer-sync";
import { invalidateClientCache, invalidateClientKeys } from "@/lib/client-data-cache";
import { usePathname } from "next/navigation";
import { collectCandle } from "./world/useWorldGoods";
import { X } from "lucide-react";

const DISMISSED_NOTICE_PREFIX = "sylf_timer_sync_dismissed:";

function readDismissedNotice(ownerId: number): string | null {
  try {
    return typeof sessionStorage !== "undefined"
      ? sessionStorage.getItem(`${DISMISSED_NOTICE_PREFIX}${ownerId}`)
      : null;
  } catch {
    return null;
  }
}

function writeDismissedNotice(ownerId: number, message: string | null) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const key = `${DISMISSED_NOTICE_PREFIX}${ownerId}`;
    if (message) sessionStorage.setItem(key, message);
    else sessionStorage.removeItem(key);
  } catch {
    /* ignore storage failures */
  }
}

/** Mounted by the shared web/mobile shell, so navigation never owns delivery. */
export default function TimerSyncWorker() {
  const { user, refreshStats } = useAuth();
  const [notice, setNotice] = useState<{ ownerId: number; message: string; isConflict: boolean } | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const ownerId = user?.id;
  const focus = usePathname()?.startsWith("/focus");
  useEffect(() => {
    if (!ownerId) return;
    const sync = getTimerSync(ownerId);
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    let lastNotice: string | null = readDismissedNotice(ownerId);
    let lastPending = sync.status().pending;
    let authError: string | null = null;
    let retryTimer: ReturnType<typeof setInterval> | undefined;
    let started = false;
    const isVisible = () =>
      typeof document === "undefined" ||
      (document.hidden !== true && document.visibilityState === "visible");

    const stopRetry = () => {
      if (retryTimer !== undefined) {
        clearInterval(retryTimer);
        retryTimer = undefined;
      }
    };

    const syncRetrySchedule = (pending: number) => {
      if (pending > 0 && isVisible()) {
        if (retryTimer === undefined) {
          retryTimer = setInterval(() => {
            if (!isVisible() || sync.status().pending <= 0) {
              stopRetry();
              return;
            }
            void sync.drain();
          }, 2000);
        }
      } else {
        stopRetry();
      }
    };

    const unsubscribe = sync.subscribe(() => {
      const status = sync.status();
      // A brand-new unsaved operation should never stay hidden behind a prior
      // episode's dismissal.
      if (status.pending > lastPending) {
        lastNotice = null;
        writeDismissedNotice(ownerId, null);
      }
      lastPending = status.pending;

      const message = status.pending > 0 ? status.error : null;
      const isConflict = status.errorCode === "PROTECTED_EXECUTION";
      if (!message) {
        lastNotice = null;
        writeDismissedNotice(ownerId, null);
        clearTimeout(noticeTimer);
        setNotice(null);
      } else if (message !== lastNotice) {
        lastNotice = message;
        clearTimeout(noticeTimer);
        setNotice({ ownerId, message, isConflict });
        if (!isConflict) {
          noticeTimer = setTimeout(() => {
            writeDismissedNotice(ownerId, message);
            setNotice(null);
          }, 6000);
        }
      }
      if (status.error?.startsWith("Sign in") && authError !== status.error) { authError = status.error; void refreshStats(); }
      if (!status.error) authError = null;
      syncRetrySchedule(status.pending);
    });
    const accepted = sync.onAccepted((event) => {
      // Skip intermediate POST/restore refreshes while a durable END for the same
      // journal is still draining, so /api/user/stats never observes a mid-flight
      // RUNNING row and flashes the top-center Studying bar behind SessionEndToast.
      if (!event.endedAt && sync.hasPendingEnd?.(event.clientKey)) return;
      for (const key of ["/api/subjects", "/api/quests", "/api/user/stats", "/api/goals", "/api/calendar", "/api/user/detailed-stats", "/api/profile/", "profile:"]) invalidateClientCache(key);
      // The dashboard bootstrap carries today's study totals and is re-seeded into the account on every page that reads it;
      // left cached it replays the pre-session totals for up to two minutes.
      invalidateClientKeys(["/api/dashboard/bootstrap", `dashboard_bootstrap:${ownerId}`]);
      if (!refreshTimer) refreshTimer = setTimeout(() => { refreshTimer = undefined; void refreshStats(); }, 250);
      // A burning candle from the Market is paid once the study has settled. It cannot fail the sync, and does nothing without one.
      if (event?.endedAt) void collectCandle().then((xp) => { if (xp > 0) void refreshStats(); });
    });
    const wake = () => {
      if (!isVisible()) return;
      if (!started) {
        started = true;
        sync.start();
      } else {
        sync.wake();
      }
      syncRetrySchedule(sync.status().pending);
    };
    const storage = (event: StorageEvent) => { if (event.key?.startsWith("sylf_timer_journal_v1:")) wake(); };
    const visibility = () => {
      if (isVisible()) {
        wake();
      } else {
        stopRetry();
      }
    };
    if (isVisible()) {
      started = true;
      sync.start();
      syncRetrySchedule(sync.status().pending);
    }
    window.addEventListener("online", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      sync.stop(); unsubscribe(); accepted(); stopRetry(); clearTimeout(refreshTimer); clearTimeout(noticeTimer);
      window.removeEventListener("online", wake); window.removeEventListener("pageshow", wake);
      window.removeEventListener("storage", storage); document.removeEventListener("visibilitychange", visibility);
    };
  }, [ownerId, refreshStats]);
  if (!ownerId || notice?.ownerId !== ownerId) return null;
  const message = notice.message === "Your session is saved on this device. Sync will retry automatically."
    ? "Your session is saved on this device. We'll update your account automatically."
    : notice.message.startsWith("Sign in")
    ? "Sign in to the original account to finish saving your session."
    : notice.message.replace(/\bsync\b/gi, "save to your account");
  const handleDismiss = () => {
    writeDismissedNotice(ownerId, notice.message);
    setNotice(null);
  };
  const handleEndBlockingSessionAndSave = async () => {
    if (resolvingConflict) return;
    setResolvingConflict(true);
    try {
      const res = await apiFetch("/api/sessions/end", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedOwnerId: ownerId }),
      });
      if (res.ok) {
        writeDismissedNotice(ownerId, null);
        getTimerSync(ownerId).wake();
      }
    } catch {
      /* User can retry; pending session remains safely stored on this device. */
    } finally {
      setResolvingConflict(false);
    }
  };
  return (
    <div
      role="status"
      data-level="float"
      className={`aloft-surface liquid-glass-floating fixed ${
        focus
          ? "top-28 sm:top-4 sm:right-4 sm:left-auto sm:translate-x-0"
          : "bottom-[calc(var(--mobile-bottom-nav-height,56px)+env(safe-area-inset-bottom,0px)+0.75rem)] md:bottom-4"
      } left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-2rem)] max-w-sm rounded-[var(--aloft-radius-lg,12px)] border border-[var(--aloft-border-color,var(--border-subtle))] bg-[var(--aloft-float,var(--bg-panel))] p-3.5 text-sm text-[var(--aloft-ink,var(--text-primary))] shadow-[var(--aloft-shadow-float,0_12px_32px_rgba(0,0,0,0.28))] pointer-events-none`}
    >
      <div className="flex items-start gap-3">
        <p className="flex-1 leading-snug">{message}</p>
        <button
          type="button"
          aria-label="Dismiss session notification"
          className="shrink-0 rounded-[var(--aloft-radius-sm,6px)] p-1 text-[var(--aloft-ink-faint,var(--text-muted))] hover:bg-[var(--aloft-hover,var(--surface-hover))] hover:text-[var(--aloft-ink,var(--text-primary))] transition-colors pointer-events-auto"
          onClick={handleDismiss}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2 flex items-center gap-3">
        {notice.isConflict && (
          <button
            type="button"
            disabled={resolvingConflict}
            className="text-xs font-semibold text-[var(--aloft-accent-ink,var(--accent-text))] hover:underline disabled:opacity-60 pointer-events-auto"
            onClick={() => void handleEndBlockingSessionAndSave()}
          >
            {resolvingConflict ? "Ending previous timer..." : "End previous timer & save"}
          </button>
        )}
        <button
          type="button"
          className="text-xs font-semibold text-[var(--aloft-accent-ink,var(--accent-text))] hover:underline pointer-events-auto"
          onClick={() => {
            writeDismissedNotice(ownerId, null);
            getTimerSync(ownerId).wake();
          }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}
