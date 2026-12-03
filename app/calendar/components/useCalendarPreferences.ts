"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { calendarRequest } from "./useCalendarWorkspace";
import {
  defaultCalendarPreferences,
  preferencesSchema,
  type CalendarPreferences,
} from "@/lib/calendar/preferences";
import {
  getClientSessionEpoch,
  invalidateClientKeys,
  readCachedJSON,
  seedClientCache,
} from "@/lib/client-data-cache";
import { runOptimisticMutation } from "@/lib/client-optimistic-queue";

interface CalendarPreferencesResponse {
  revision: number;
  settings: CalendarPreferences;
}

export function useCalendarPreferences(owner: number) {
  const [settings, setSettings] = useState(defaultCalendarPreferences);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0),
    pending = useRef<Partial<CalendarPreferences>>({});
  const committedSettings = useRef<CalendarPreferences>(
    defaultCalendarPreferences
  );
  const saving = useRef(false),
    live = useRef(false);
  const load = useCallback(async () => {
    const cached = readCachedJSON<CalendarPreferencesResponse>(
      "/api/calendar/preferences",
      { staleMs: 60_000 }
    );
    if (cached && typeof cached.revision === "number" && cached.settings && live.current) {
      const parsed = preferencesSchema.parse(cached.settings);
      revision.current = cached.revision;
      committedSettings.current = parsed;
      setSettings({ ...parsed, ...pending.current });
      setLoaded(true);
    }

    const response = await calendarRequest("/api/calendar/preferences", {
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Calendar settings could not load.");
    const result = await response.json();
    if (!live.current) return;
    const parsed = preferencesSchema.parse(result.settings);
    revision.current = result.revision;
    committedSettings.current = parsed;
    seedClientCache(
      "/api/calendar/preferences",
      { revision: result.revision, settings: parsed },
      { url: "/api/calendar/preferences" }
    );
    setSettings({
      ...parsed,
      ...pending.current,
    });
    setLoaded(true);
  }, []);
  useEffect(() => {
    live.current = true;
    void load().catch(() => {
      if (live.current)
        setError(
          "Calendar preferences could not load. Retry before changing settings."
        );
    });
    return () => {
      live.current = false;
    };
  }, [load, owner]);
  const flush = useCallback(async () => {
    if (saving.current || !live.current) return;
    const epoch = getClientSessionEpoch();
    saving.current = true;
    try {
      let conflicts = 0;
      while (
        Object.keys(pending.current).length &&
        live.current &&
        epoch === getClientSessionEpoch()
      ) {
        const patch = pending.current;
        pending.current = {};
        const outcome = await runOptimisticMutation<
          CalendarPreferencesResponse,
          CalendarPreferencesResponse
        >({
          kind: "update_preferences",
          ownerId: owner,
          cacheKey: "/api/calendar/preferences",
          patch: (current) => ({
            revision: current?.revision ?? revision.current,
            settings: {
              ...(current?.settings ?? committedSettings.current),
              ...patch,
            },
          }),
          execute: async () => {
            while (true) {
              const response = await calendarRequest("/api/calendar/preferences", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ revision: revision.current, patch }),
              });
              if (response.status === 409 && conflicts++ < 2) {
                await load();
                continue;
              }
              if (!response.ok) {
                throw new Error(
                  "Your display preferences are not synced yet. Retry when connected."
                );
              }
              return (await response.json()) as CalendarPreferencesResponse;
            }
          },
        });

        if (!live.current || epoch !== getClientSessionEpoch()) return;

        if (!outcome.ok || !outcome.result) {
          pending.current = { ...patch, ...pending.current };
          if (outcome.rolledBack) {
            setSettings({ ...committedSettings.current });
          }
          throw outcome.error instanceof Error
            ? outcome.error
            : new Error("Preferences could not sync.");
        }

        const result = outcome.result;
        revision.current = result.revision;
        committedSettings.current = result.settings;
        invalidateClientKeys(["/api/calendar/preferences"]);
        seedClientCache("/api/calendar/preferences", result, {
          url: "/api/calendar/preferences",
        });
        setSettings({ ...result.settings, ...pending.current });
        setError("");
      }
    } catch (err) {
      if (live.current)
        setError(
          err instanceof Error ? err.message : "Preferences could not sync."
        );
    } finally {
      saving.current = false;
    }
  }, [load, owner]);
  const retry = useCallback(() => {
    void (loaded ? flush() : load().then(flush)).catch(() =>
      setError("Preferences could not sync. Try again.")
    );
  }, [loaded, flush, load]);
  useEffect(() => {
    const online = () => retry();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [retry]);
  const update = (patch: Partial<CalendarPreferences>) => {
    pending.current = { ...pending.current, ...patch };
    setSettings((value) => ({ ...value, ...patch }));
    if (loaded) void flush();
  };
  return { settings, loaded, error, update, retry };
}
