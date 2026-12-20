"use client";

import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Crown,
  Flame,
  SlidersHorizontal,
  Target,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import { Segmented } from "@/app/components/aloft/ui";
import { useSuperSimple } from "@/app/components/super-simple/SuperSimple";
import {
  NotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
  sanitizeNotificationPreferences,
} from "@/lib/notification-preferences";
import { fetchCachedJSON, invalidateClientCache, readCachedJSON } from "@/lib/client-data-cache";
import { HubPage, HubSkeleton, HubState } from "../../components/hub";
import { AlertDial } from "./AlertDial";
import { AlertTile } from "./AlertTile";
import { alertShare, detectLevel, levelToPatch, PROGRESSION_KEYS, type AlertKey, type AlertLevelState } from "./alert-levels";
import styles from "./alerts.module.css";

const ENDPOINT = "/api/notifications/preferences";
const LEVEL_OPTIONS: { value: AlertLevelState; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "calm", label: "Calm" },
  { value: "balanced", label: "Balanced" },
  { value: "all", label: "All" },
];

interface TileDef {
  key: AlertKey;
  name: string;
  meaning: string;
  icon: ReactNode;
}
interface GroupDef {
  id: string;
  label: string;
  short: string;
  icon: ReactNode;
  tiles: TileDef[];
}

const ICON = 22;
const GROUPS: GroupDef[] = [
  {
    id: "progression",
    label: "Progression",
    short: "Progress",
    icon: <Trophy size={16} aria-hidden="true" />,
    tiles: [
      { key: "levelRankPromotions", name: "Rank", meaning: "Level and rank promotions", icon: <Crown size={ICON} /> },
      { key: "streakMilestones", name: "Streaks", meaning: "Daily goals, streaks, and shields", icon: <Flame size={ICON} /> },
      { key: "unlockedAchievements", name: "Trophies", meaning: "Achievements, mastery, and apex nodes", icon: <Trophy size={ICON} /> },
    ],
  },
  {
    id: "study",
    label: "Study",
    short: "Study",
    icon: <BookOpen size={16} aria-hidden="true" />,
    tiles: [
      { key: "questAssignments", name: "Quests", meaning: "Quest results, goals, and timelines", icon: <Target size={ICON} /> },
      { key: "scheduledFocusReminders", name: "Reminders", meaning: "Calendar and focus reminders", icon: <CalendarClock size={ICON} /> },
    ],
  },
  {
    id: "social",
    label: "Social",
    short: "Social",
    icon: <Users size={16} aria-hidden="true" />,
    tiles: [
      { key: "incomingFriendRequests", name: "Friends", meaning: "Incoming friend requests", icon: <UserPlus size={ICON} /> },
      { key: "groupActivity", name: "Groups", meaning: "Group invites and additions", icon: <Users size={ICON} /> },
    ],
  },
];

function flip(key: AlertKey, prefs: NotificationPreferences): Partial<NotificationPreferences> {
  return { [key]: !prefs[key] };
}

function invalidateAlertCaches() {
  invalidateClientCache(ENDPOINT);
  invalidateClientCache("/api/notifications");
  invalidateClientCache("/api/dashboard/bootstrap");
  const stats = readCachedJSON<{ id?: number }>("/api/user/stats", { staleMs: 86_400_000 });
  if (stats?.id) {
    invalidateClientCache(`dashboard_bootstrap:${stats.id}`);
  } else {
    invalidateClientCache("dashboard_bootstrap:");
  }
}

const NO_HIDDEN: ReadonlySet<AlertKey> = new Set();
const SIMPLE_HIDDEN: ReadonlySet<AlertKey> = new Set(PROGRESSION_KEYS);

export function NotificationsSettingsScreen() {
  const { simple } = useSuperSimple();
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [isLoading, setIsLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const mountedRef = useRef(true);
  const requestGenRef = useRef(0);
  const prefsRef = useRef<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const inFlightRef = useRef(false);
  const pendingPatchRef = useRef<Partial<NotificationPreferences>>({});
  const committedPrefsRef = useRef<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const applyPreferences = useCallback((next: NotificationPreferences) => {
    prefsRef.current = next;
    setPreferences(next);
  }, []);

  const fetchPreferences = useCallback(async (quiet = false) => {
    const gen = ++requestGenRef.current;
    if (!quiet) setIsLoading(true);
    try {
      const data = await fetchCachedJSON<{ preferences?: NotificationPreferences }>(
        ENDPOINT,
        { credentials: "include" },
        {
          ttlMs: 20_000,
          staleMs: 120_000,
          onUpdate: (updated) => {
            if (!mountedRef.current || requestGenRef.current !== gen) return;
            if (inFlightRef.current || Object.keys(pendingPatchRef.current).length > 0) return;
            if (updated?.preferences) {
              const sanitized = sanitizeNotificationPreferences(updated.preferences);
              committedPrefsRef.current = sanitized;
              applyPreferences(sanitized);
              setLoaded(true);
            }
          },
        }
      );
      if (!mountedRef.current || requestGenRef.current !== gen) return;
      if (data?.preferences) {
        if (!inFlightRef.current && Object.keys(pendingPatchRef.current).length === 0) {
          const sanitized = sanitizeNotificationPreferences(data.preferences);
          committedPrefsRef.current = sanitized;
          applyPreferences(sanitized);
        }
        setLoaded(true);
      } else {
        throw new Error("No preferences in response");
      }
    } catch (e) {
      if (mountedRef.current && requestGenRef.current === gen) {
        console.error("Failed to load notification preferences:", e);
        const cached = readCachedJSON<{ preferences?: NotificationPreferences }>(ENDPOINT, { staleMs: 120_000 });
        if (cached?.preferences) {
          const sanitized = sanitizeNotificationPreferences(cached.preferences);
          committedPrefsRef.current = sanitized;
          applyPreferences(sanitized);
          setLoaded(true);
          setErrorMessage("Showing saved alerts. Couldn't refresh.");
        } else {
          setErrorMessage(null);
        }
      }
    } finally {
      if (mountedRef.current && requestGenRef.current === gen) setIsLoading(false);
    }
  }, [applyPreferences]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => void fetchPreferences());
    return () => cancelAnimationFrame(frame);
  }, [fetchPreferences]);

  const flushPendingPatches = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      while (Object.keys(pendingPatchRef.current).length > 0) {
        const batch = pendingPatchRef.current;
        pendingPatchRef.current = {};

        try {
          const res = await fetch(ENDPOINT, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(batch),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || "Failed to save alert preference");
          }
          const json = (await res.json().catch(() => ({}))) as { preferences?: NotificationPreferences };
          if (json.preferences) {
            committedPrefsRef.current = sanitizeNotificationPreferences(json.preferences);
          } else {
            committedPrefsRef.current = sanitizeNotificationPreferences({ ...committedPrefsRef.current, ...batch });
          }

          // Reconcile optimistic view with server truth + any newer queued edits
          if (mountedRef.current) {
            applyPreferences(
              sanitizeNotificationPreferences({
                ...committedPrefsRef.current,
                ...pendingPatchRef.current,
              })
            );
          }

          invalidateAlertCaches();
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("notification-preferences-updated"));
          }

          if (mountedRef.current && Object.keys(pendingPatchRef.current).length === 0) {
            setSaved(true);
            if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
            savedTimerRef.current = setTimeout(() => {
              if (mountedRef.current) setSaved(false);
            }, 2000);
          }
        } catch (e: unknown) {
          console.error(e);
          // Roll back only keys from the failed batch that were not overridden by a newer queued click
          if (mountedRef.current) {
            const reverted = { ...committedPrefsRef.current, ...pendingPatchRef.current };
            applyPreferences(sanitizeNotificationPreferences(reverted));
            setErrorMessage(e instanceof Error ? e.message : "Failed to save changes. Please try again.");
          }
          invalidateAlertCaches();
          if (Object.keys(pendingPatchRef.current).length === 0) {
            void fetchPreferences(true);
          }
        }
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [applyPreferences, fetchPreferences]);

  /** Queued latest-wins PATCH saving so rapid taps are never silently dropped. */
  const savePatch = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      const keys = Object.keys(patch) as (keyof NotificationPreferences)[];
      if (keys.length === 0 || isLoading) return;

      const optimistic = sanitizeNotificationPreferences({ ...prefsRef.current, ...patch });
      applyPreferences(optimistic);
      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      setErrorMessage(null);
      setSaved(false);

      void flushPendingPatches();
    },
    [applyPreferences, flushPendingPatches, isLoading]
  );

  const hidden = simple ? SIMPLE_HIDDEN : NO_HIDDEN;
  const level = useMemo(() => detectLevel(preferences, hidden), [preferences, hidden]);
  const [count, total] = alertShare(preferences, hidden);
  const off = !preferences.masterEnabled;
  const groups = simple ? GROUPS.filter((g) => g.id !== "progression") : GROUPS;

  if (isLoading) {
    return (
      <HubPage title="Alerts">
        <HubSkeleton variant="hero" />
      </HubPage>
    );
  }

  if (!loaded) {
    return (
      <HubPage title="Alerts">
        <HubState title="Couldn't load alerts" onRetry={() => void fetchPreferences()} />
      </HubPage>
    );
  }

  return (
    <HubPage title="Alerts">
      <div className={styles.body}>
        {errorMessage && (
          <div className={styles.msg} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <section className={styles.hero} aria-label="Alert level">
          <AlertDial count={count} total={total} off={off} saved={saved} />
          <div className={styles.levels}>
            <Segmented<AlertLevelState>
              key={level === "custom" ? "custom" : "level"}
              label="Alert level"
              value={level}
              options={LEVEL_OPTIONS}
              onChange={(next) => {
                if (next !== level && next !== "custom") savePatch(levelToPatch(next, prefsRef.current, hidden));
              }}
            />
          </div>
          {level === "custom" && (
            <span className={styles.custom}>
              <SlidersHorizontal size={14} aria-hidden="true" />
              Custom
            </span>
          )}
          <span className={styles.sr} role="status" aria-live="polite">
            {saved ? "Saved" : ""}
          </span>
        </section>

        <div className={styles.groups}>
          {groups.map((group) => (
            <div key={group.id} className={styles.group} role="group" aria-label={group.label}>
              <span className={styles.groupHead} aria-hidden="true">
                {group.icon}
                {group.short}
              </span>
              <div className={styles.grid} data-count={group.tiles.length}>
                {group.tiles.map((tile) => (
                  <AlertTile
                    key={tile.key}
                    icon={tile.icon}
                    name={tile.name}
                    meaning={tile.meaning}
                    checked={preferences[tile.key]}
                    disabled={off}
                    onToggle={() => savePatch(flip(tile.key, prefsRef.current))}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </HubPage>
  );
}

export default NotificationsSettingsScreen;
