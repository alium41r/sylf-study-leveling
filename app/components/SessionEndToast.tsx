"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, X } from "lucide-react";
import { topToastVariants } from "@/lib/motion";
import { useSuperSimple } from "@/app/components/super-simple";
import { useOptionalUser } from "@/app/components/AuthProvider";
import { CANDLE_ADDED_EVENT } from "@/app/components/world/useWorldGoods";
import { fetchCachedJSON, readCachedJSON } from "@/lib/client-data-cache";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  sanitizeNotificationPreferences,
  type NotificationPreferences,
} from "@/lib/notification-preferences";
import styles from "./SessionEndToast.module.css";

/** Custom event + storage key shared with the Focus Room. */
export const SESSION_ENDED_EVENT = "sylf:session-ended";
export const SESSION_SUMMARY_KEY = "sylf_last_session_summary";

const AUTO_DISMISS_MS = 3500;
const STORED_SUMMARY_TTL_MS = 30_000;

export interface SessionEndSummary {
  durationSeconds: number;
  breakSeconds?: number;
  subjectName: string | null;
  questTitle: string | null;
  endedAt?: number;
  ownerId?: number | null;
}

/** "30m 00s" → "30m 00s", "1h 05m 12s" — precise session length. */
function formatDuration(seconds: number): string {
  const sec = Math.max(0, Math.floor(seconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  if (h > 0) return `${h}h ${pad(m)}m ${pad(s)}s`;
  return `${m}m ${pad(s)}s`;
}

function isFreshForUser(
  candidate: SessionEndSummary,
  currentUserId: number | null
): boolean {
  if (
    typeof candidate.endedAt === "number" &&
    Number.isFinite(candidate.endedAt) &&
    Date.now() - candidate.endedAt > STORED_SUMMARY_TTL_MS
  ) {
    return false;
  }
  if (
    typeof candidate.ownerId === "number" &&
    currentUserId !== null &&
    candidate.ownerId !== currentUserId
  ) {
    return false;
  }
  return true;
}

function readStoredSessionSummary(currentUserId: number | null): SessionEndSummary | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_SUMMARY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionEndSummary;
    if (
      parsed &&
      typeof parsed.durationSeconds === "number" &&
      isFreshForUser(parsed, currentUserId)
    ) {
      return parsed;
    }
  } catch {}
  return null;
}

/**
 * Global Aloft-styled toast shown after a focus session ends. Auto-dismisses
 * after ~3.5s (pauses on hover/focus) and supports manual dismissal.
 * Listens for SESSION_ENDED_EVENT (client-side navigation) and reads
 * SESSION_SUMMARY_KEY on mount (covers a hard reload right after ending).
 */
export default function SessionEndToast() {
  const { simple } = useSuperSimple();
  const user = useOptionalUser();
  const currentUserId = user?.id ?? null;
  const currentUserIdRef = useRef<number | null>(currentUserId);
  const [paused, setPaused] = useState(false);
  const [candleXp, setCandleXp] = useState(0);
  const lastSummaryRef = useRef<SessionEndSummary | null>(null);

  const [masterEnabled, setMasterEnabled] = useState<boolean>(() => {
    const cached = readCachedJSON<{ preferences?: NotificationPreferences }>(
      "/api/notifications/preferences",
      { staleMs: 120_000 }
    );
    return cached?.preferences
      ? sanitizeNotificationPreferences(cached.preferences).masterEnabled
      : DEFAULT_NOTIFICATION_PREFERENCES.masterEnabled;
  });
  const masterEnabledRef = useRef<boolean>(masterEnabled);
  const [summary, setSummary] = useState<SessionEndSummary | null>(() => {
    const cached = readCachedJSON<{ preferences?: NotificationPreferences }>(
      "/api/notifications/preferences",
      { staleMs: 120_000 }
    );
    const enabled = cached?.preferences
      ? sanitizeNotificationPreferences(cached.preferences).masterEnabled
      : DEFAULT_NOTIFICATION_PREFERENCES.masterEnabled;
    return enabled ? readStoredSessionSummary(currentUserId) : null;
  });

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    masterEnabledRef.current = masterEnabled;
  }, [masterEnabled]);

  useEffect(() => {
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
              const enabled = sanitizeNotificationPreferences(data.preferences).masterEnabled;
              masterEnabledRef.current = enabled;
              setMasterEnabled(enabled);
              if (!enabled) setSummary(null);
            }
          },
        }
      )
        .then((data) => {
          if (!cancelled && data?.preferences) {
            const enabled = sanitizeNotificationPreferences(data.preferences).masterEnabled;
            masterEnabledRef.current = enabled;
            setMasterEnabled(enabled);
            if (!enabled) setSummary(null);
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
  }, []);

  useEffect(() => {
    const handle = (e: Event) => {
      const detail = (e as CustomEvent<SessionEndSummary>).detail;
      // Always notify the bell immediately when a study session completes
      window.dispatchEvent(new Event("notifications-updated"));
      if (
        detail &&
        typeof detail.durationSeconds === "number" &&
        isFreshForUser(detail, currentUserIdRef.current)
      ) {
        if (masterEnabledRef.current) {
          lastSummaryRef.current = detail;
          setCandleXp(0);
          setPaused(false);
          setSummary(detail);
        }
        try {
          localStorage.removeItem(SESSION_SUMMARY_KEY);
        } catch {}
      }
    };

    // Reload fallback: clear persisted summary after mount reads it.
    try {
      if (localStorage.getItem(SESSION_SUMMARY_KEY) !== null) {
        localStorage.removeItem(SESSION_SUMMARY_KEY);
      }
    } catch {}

    // The candle is paid after the study settles, which can be after the toast has gone: it then comes back to say so.
    const candle = (e: Event) => {
      const xp = (e as CustomEvent<{ xp: number }>).detail?.xp;
      if (!xp || !masterEnabledRef.current) return;
      const last = lastSummaryRef.current;
      setCandleXp(xp);
      if (last) setSummary({ ...last });
    };

    window.addEventListener(SESSION_ENDED_EVENT, handle);
    window.addEventListener(CANDLE_ADDED_EVENT, candle);
    return () => {
      window.removeEventListener(SESSION_ENDED_EVENT, handle);
      window.removeEventListener(CANDLE_ADDED_EVENT, candle);
    };
  }, []);

  useEffect(() => {
    if (!summary || paused) return;
    const timer = setTimeout(() => setSummary(null), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [summary, paused]);

  const contextLabel = summary
    ? [summary.subjectName, summary.questTitle].filter(Boolean).join(" — ")
    : "";

  return (
    <AnimatePresence>
      {summary && (
        <motion.div
          key="session-end-toast"
          variants={topToastVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 z-[80] ${styles.anchor}`}
        >
          <div
            data-level="float"
            data-aloft-lens=""
            data-paused={paused ? "true" : undefined}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            className={`aloft-surface ${styles.card} ${
              simple ? styles.cardCompact : ""
            }`}
            style={
              { "--toast-duration": `${AUTO_DISMISS_MS}ms` } as React.CSSProperties
            }
          >
            <div className={styles.badge} aria-hidden="true">
              <Check size={simple ? 16 : 18} strokeWidth={2.25} />
            </div>

            <div className={styles.content}>
              <p className={`aloft-label ${styles.eyebrow}`}>
                Focus Session Complete
              </p>
              <p className={styles.headline}>
                <span className={styles.duration}>
                  {formatDuration(summary.durationSeconds)}
                </span>
                {contextLabel && (
                  <>
                    <span className={styles.separator} aria-hidden="true">
                      ·
                    </span>
                    <span className={styles.context} title={contextLabel}>
                      {contextLabel}
                    </span>
                  </>
                )}
              </p>
              {!simple && (summary.breakSeconds ?? 0) > 0 && (
                <p className={styles.breakNote}>
                  incl. {formatDuration(summary.breakSeconds || 0)} break — study time only
                </p>
              )}
              {candleXp > 0 && <p className={styles.breakNote}>Your candle added {candleXp} XP</p>}
            </div>

            <button
              type="button"
              onClick={() => setSummary(null)}
              aria-label="Dismiss session summary"
              className={styles.dismiss}
            >
              <X size={15} aria-hidden="true" />
            </button>

            <div className={styles.progressTrack} aria-hidden="true">
              <div className={styles.progressFill} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
