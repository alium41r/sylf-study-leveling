// The study schedule in one line, plus optimistic offline-safe schedule updates backed by `backend.mutations`.
// Plan owns editing; Account reads through the same canonical `study-schedule` resource key so both update in <10 ms.
import { useCallback, useMemo } from "react";
import type { Backend, BackendError, SaveScheduleMutationPayload, StudySchedule } from "@sylf/backend";
import { useLiveBackend, useOptionalResource } from "../backend";
import { RESOURCE_KEYS, studyScheduleResource } from "../live";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type TodayTargetPatchShape = {
  target?: { studied: number; goal: number; rest: boolean };
  [key: string]: unknown;
};

type ProgressRecordPatchShape = {
  schedule?: StudySchedule;
  [key: string]: unknown;
};

function normalizeRestDays(restDays: number[]): number[] {
  return Array.from(new Set(restDays)).sort((a, b) => a - b);
}

export function useScheduleLine(): (StudySchedule & { restLine: string }) | null {
  const backend = useLiveBackend();
  const resource = useMemo(() => (backend ? backend.resources.resource(studyScheduleResource(backend)) : null), [backend]);
  const data = useOptionalResource(resource)?.data ?? null;
  if (!data) return null;
  const rest = normalizeRestDays(data.restDays).map((day) => DAYS[day]).filter(Boolean);
  return { ...data, restLine: rest.length ? `Rest on ${rest.join(" and ")}.` : "No fixed rest days." };
}

export interface SaveScheduleOptimisticOptions {
  narrowKeys?: readonly string[];
  onRollback?: (error: BackendError) => void;
}

/**
 * Applies a study schedule update (`dailyGoalMinutes` / `restDays`) optimistically to cached resources
 * (`study-schedule`, `home-today`, `progress-record`) in <10 ms and enqueues a durable coalescing `save_schedule`
 * mutation. Rolls back cleanly and reloads server truth if the server refuses.
 */
export function saveScheduleOptimistic(
  backend: Backend,
  change: SaveScheduleMutationPayload,
  options: SaveScheduleOptimisticOptions = {},
): Promise<unknown> {
  const normalized: SaveScheduleMutationPayload = {
    ...(change.dailyGoalMinutes !== undefined ? { dailyGoalMinutes: change.dailyGoalMinutes } : {}),
    ...(change.restDays !== undefined ? { restDays: normalizeRestDays(change.restDays) } : {}),
  };

  let previousSchedule: StudySchedule | null = null;
  let previousTodayTarget: TodayTargetPatchShape["target"] | undefined;
  let capturedToday = false;
  const todayWeekday = new Date().getDay();

  backend.resources.patch<StudySchedule>(
    RESOURCE_KEYS.studySchedule,
    (current) => {
      if (current) previousSchedule = { dailyGoalMinutes: current.dailyGoalMinutes, restDays: [...current.restDays] };
      if (!current && (normalized.dailyGoalMinutes === undefined || normalized.restDays === undefined)) return current;
      return {
        dailyGoalMinutes: normalized.dailyGoalMinutes ?? current?.dailyGoalMinutes ?? 120,
        restDays: normalized.restDays ?? current?.restDays ?? [],
      };
    },
    { tags: ["plan", "today", "progress"] },
  );

  backend.resources.patch<TodayTargetPatchShape>(
    RESOURCE_KEYS.homeToday,
    (current) => {
      if (!current?.target) return current;
      previousTodayTarget = { ...current.target };
      capturedToday = true;
      const nextGoal = normalized.dailyGoalMinutes ?? current.target.goal;
      const nextRest = normalized.restDays !== undefined ? normalized.restDays.includes(todayWeekday) : current.target.rest;
      return { ...current, target: { ...current.target, goal: nextGoal, rest: nextRest } };
    },
    { tags: ["today", "sessions", "plan"] },
  );

  backend.resources.patch<ProgressRecordPatchShape>(
    RESOURCE_KEYS.progressRecord,
    (current) => {
      if (!current?.schedule) return current;
      return {
        ...current,
        schedule: {
          dailyGoalMinutes: normalized.dailyGoalMinutes ?? current.schedule.dailyGoalMinutes,
          restDays: normalized.restDays ?? current.schedule.restDays,
        },
      };
    },
    { tags: ["progress"] },
  );

  const rollback = (error: BackendError) => {
    if (previousSchedule) {
      const restored = previousSchedule;
      backend.resources.patch<StudySchedule>(RESOURCE_KEYS.studySchedule, () => restored, { tags: ["plan", "today", "progress"] });
      backend.resources.patch<ProgressRecordPatchShape>(
        RESOURCE_KEYS.progressRecord,
        (current) => (current ? { ...current, schedule: restored } : current),
        { tags: ["progress"] },
      );
    }
    if (capturedToday && previousTodayTarget) {
      const restoredTarget = previousTodayTarget;
      backend.resources.patch<TodayTargetPatchShape>(
        RESOURCE_KEYS.homeToday,
        (current) => (current ? { ...current, target: restoredTarget } : current),
        { tags: ["today", "sessions", "plan"] },
      );
    }
    options.onRollback?.(error);
  };

  return backend.mutations.enqueue("save_schedule", normalized, {
    narrowKeys: [RESOURCE_KEYS.progressRecord, ...(options.narrowKeys ?? [])],
    onRollback: rollback,
  });
}

/** Hook returning an instant optimistic schedule saver wired to the active live backend. */
export function useSaveSchedule() {
  const backend = useLiveBackend();
  return useCallback(
    (change: SaveScheduleMutationPayload, options?: SaveScheduleOptimisticOptions) => {
      if (!backend) return Promise.resolve();
      return saveScheduleOptimistic(backend, change, options);
    },
    [backend],
  );
}
