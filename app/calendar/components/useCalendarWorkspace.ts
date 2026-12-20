"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, fetchWithTimeout } from "@/lib/api-transport";
import {
  fetchCachedJSON,
  getClientSessionEpoch,
} from "@/lib/client-data-cache";
import type {
  MonthCalendarData,
  DayStudySummary,
  GoalMilestone,
} from "@/lib/study-schedule-types";
import type { PersonalCalendarData } from "@/lib/calendar/contracts";
import { addDays } from "@/lib/calendar/dates";

export async function calendarRequest(
  path: string,
  init?: RequestInit
): Promise<Response> {
  return fetchWithTimeout(
    (input, options) => apiFetch(String(input), options),
    path,
    { credentials: "include", ...init }
  );
}
export interface CalendarWorkspaceData {
  study: MonthCalendarData[];
  personal: PersonalCalendarData;
  loading: boolean;
  errors: string[];
  days: Map<string, DayStudySummary>;
  milestones: GoalMilestone[];
  floating: Set<string>;
  reload: () => void;
}
export function resolveVisibleCalendarMonths(dates: string[]): string[] {
  if (!dates.length) return [];
  const counts = new Map<string, number>();
  for (const day of dates) {
    const month = day.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  // A full month grid (28–42 days) includes leading/trailing outside-month padding cells.
  // Fetch only the active month so mounting /calendar does not burst 3x /api/calendar/month calls.
  if (dates.length > 14) {
    let primary = dates[0].slice(0, 7);
    let maxCount = 0;
    for (const [month, count] of counts) {
      if (count > maxCount) {
        maxCount = count;
        primary = month;
      }
    }
    return [primary];
  }
  return [...counts.keys()];
}

export function useCalendarWorkspace(
  userId: number,
  dates: string[],
  extraMonths?: string[]
): CalendarWorkspaceData {
  const start = dates[0],
    end = addDays(dates[dates.length - 1], 1);
  const [revision, setRevision] = useState(0);
  const [personalRevision, setPersonalRevision] = useState(0);
  const lastStudyRevisionRef = useRef(0);
  const lastPersonalRevisionRef = useRef(0);
  const reload = useCallback(() => {
    setRevision((value) => value + 1);
    setPersonalRevision((value) => value + 1);
  }, []);
  const reloadPersonal = useCallback(
    () => setPersonalRevision((value) => value + 1),
    []
  );
  const baseMonths = resolveVisibleCalendarMonths(dates);
  const uniqueMonths = new Set(baseMonths);
  if (extraMonths?.length) {
    for (const month of extraMonths) {
      if (month) uniqueMonths.add(month);
    }
  }
  const visibleMonthsKey = [...uniqueMonths].sort().join(",");
  const studyKey = `${userId}:${visibleMonthsKey}`;
  const key = `${userId}:${start}:${end}`;
  const [studyState, setStudyState] = useState<{
    key: string;
    revision: number;
    data: MonthCalendarData[];
    error: string;
  }>({ key: "", revision: -1, data: [], error: "" });
  const [personalState, setPersonalState] = useState<{
    key: string;
    revision: number;
    data: PersonalCalendarData;
    error: string;
  }>({ key: "", revision: -1, data: { events: [], notes: [] }, error: "" });
  useEffect(() => {
    const controller = new AbortController(),
      epoch = getClientSessionEpoch();
    const forceFresh = revision !== lastStudyRevisionRef.current;
    lastStudyRevisionRef.current = revision;
    const months = visibleMonthsKey ? visibleMonthsKey.split(",") : [];
    void Promise.all(
      months.map(async (month, index) => {
        const url = `/api/calendar/month?year=${Number(month.slice(0, 4))}&month=${Number(month.slice(5)) - 1}`;
        const data = await fetchCachedJSON<MonthCalendarData>(
          url,
          { signal: controller.signal },
          {
            ttlMs: 15_000,
            staleMs: 60_000,
            storageKey: `calendar_month:${userId}:${month}`,
            forceFresh,
            onUpdate: (updated) => {
              if (!updated || controller.signal.aborted || epoch !== getClientSessionEpoch()) return;
              setStudyState((previous) => {
                if (previous.key !== studyKey || previous.revision !== revision || index >= previous.data.length) {
                  return previous;
                }
                const nextData = [...previous.data];
                nextData[index] = updated;
                return { ...previous, data: nextData, error: "" };
              });
            },
          }
        );
        if (!data) {
          throw new Error("Study schedule could not be refreshed.");
        }
        return data;
      })
    )
      .then((data) => {
        if (!controller.signal.aborted && epoch === getClientSessionEpoch())
          setStudyState({ key: studyKey, revision, data, error: "" });
      })
      .catch(() => {
        if (!controller.signal.aborted && epoch === getClientSessionEpoch())
          setStudyState((previous) => ({
            key: studyKey,
            revision,
            data: previous.key === studyKey ? previous.data : [],
            error: "Study schedule could not be refreshed.",
          }));
      });
    return () => controller.abort();
  }, [studyKey, userId, visibleMonthsKey, revision]);
  useEffect(() => {
    const controller = new AbortController(),
      epoch = getClientSessionEpoch();
    const forceFresh = personalRevision !== lastPersonalRevisionRef.current;
    lastPersonalRevisionRef.current = personalRevision;
    void fetchCachedJSON<PersonalCalendarData>(
      `/api/calendar/personal?start=${start}&end=${end}`,
      { signal: controller.signal },
      {
        ttlMs: 15_000,
        staleMs: 60_000,
        storageKey: `calendar_personal:${userId}:${start}:${end}`,
        forceFresh,
        onUpdate: (updated) => {
          if (!updated || controller.signal.aborted || epoch !== getClientSessionEpoch()) return;
          setPersonalState({
            key,
            revision: personalRevision,
            data: updated,
            error: "",
          });
        },
      }
    )
      .then((data) => {
        if (!data) {
          throw new Error("Events and notes could not be refreshed.");
        }
        if (!controller.signal.aborted && epoch === getClientSessionEpoch())
          setPersonalState({
            key,
            revision: personalRevision,
            data,
            error: "",
          });
      })
      .catch(() => {
        if (!controller.signal.aborted && epoch === getClientSessionEpoch())
          setPersonalState((previous) => ({
            key,
            revision: personalRevision,
            data:
              previous.key === key ? previous.data : { events: [], notes: [] },
            error: "Events and notes could not be refreshed.",
          }));
      });
    return () => controller.abort();
  }, [key, userId, start, end, personalRevision]);
  useEffect(() => {
    let lastFocus = Date.now();
    const onVisible = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFocus > 30000
      ) {
        lastFocus = Date.now();
        reload();
      }
    };
    window.addEventListener("focus", onVisible);
    window.addEventListener("calendar-content-updated", reloadPersonal);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("calendar-content-updated", reloadPersonal);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reload, reloadPersonal]);
  const hasConnections =
    !!personalState.data.externalCoverage?.connected ||
    !!personalState.data.sharedCount;
  useEffect(() => {
    if (!hasConnections) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") reloadPersonal();
    }, 30000);
    return () => clearInterval(timer);
  }, [hasConnections, reloadPersonal]);
  const current = {
    study: studyState.key === studyKey ? studyState.data : [],
    personal:
      personalState.key === key
        ? personalState.data
        : { events: [], notes: [] },
    errors: [
      studyState.key === studyKey ? studyState.error : "",
      personalState.key === key ? personalState.error : "",
    ].filter(Boolean),
  };
  const days = useMemo(
    () =>
      new Map(
        current.study.flatMap((month) =>
          month.days.map((day) => [day.date, day] as const)
        )
      ),
    [current.study]
  );
  const milestones = useMemo(
    () => current.study.flatMap((month) => month.milestones || []),
    [current.study]
  );
  const floating = useMemo(
    () =>
      new Set(current.study.flatMap((month) => month.floatingRestDays || [])),
    [current.study]
  );
  return {
    ...current,
    loading:
      studyState.key !== studyKey ||
      studyState.revision !== revision ||
      personalState.key !== key ||
      personalState.revision !== personalRevision,
    days,
    milestones,
    floating,
    reload,
  };
}
