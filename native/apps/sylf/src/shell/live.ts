// The reads several surfaces share: who this person is, their schedule, and their subjects.
// Canonical resource keys & definitions live in `./resources` (React-Native-free) and are re-exported here for screen hooks.
import { useMemo, useSyncExternalStore } from "react";
import type { MutationQueueState, StudySchedule, Subject, UserStats } from "@sylf/backend";
import { useLiveBackend, useOptionalResource } from "./backend";
import {
  studyScheduleResource,
  subjectsResource,
  subjectsTotalsResource,
  userStatsResource,
} from "./resources";
import { subjectColour } from "./subjectColour";

export { subjectColour };
export * from "./resources";

/** The person, as the server sees them. Null with nobody signed in, and until the first answer. */
export function useStats(): UserStats | null {
  const backend = useLiveBackend();
  const resource = useMemo(() => (backend ? backend.resources.resource(userStatsResource(backend)) : null), [backend]);
  return useOptionalResource(resource)?.data ?? null;
}

export function useStudySchedule(): StudySchedule | null {
  const backend = useLiveBackend();
  const resource = useMemo(() => (backend ? backend.resources.resource(studyScheduleResource(backend)) : null), [backend]);
  return useOptionalResource(resource)?.data ?? null;
}

export function useSubjects(): Subject[] {
  const backend = useLiveBackend();
  const resource = useMemo(() => (backend ? backend.resources.resource(subjectsResource(backend)) : null), [backend]);
  return useOptionalResource(resource)?.data ?? [];
}

/** Subjects with today's + all-time totals for the Timer dashboard. */
export function useSubjectsWithTotals(): Subject[] {
  const backend = useLiveBackend();
  const resource = useMemo(() => (backend ? backend.resources.resource(subjectsTotalsResource(backend)) : null), [backend]);
  return useOptionalResource(resource)?.data ?? [];
}

/** The colour for a subject id, from the person's own subjects. Null for a quest with no subject. */
export function useSubjectColour(): (id: number | null | undefined) => string | null {
  const subjects = useSubjects();
  return useMemo(() => {
    const byId = new Map(subjects.map((subject) => [subject.id, subjectColour(subject)]));
    return (id) => (id == null ? null : byId.get(id) ?? subjectColour({ id }));
  }, [subjects]);
}

const NO_MUTATION_SYNC: MutationQueueState = {
  ownerId: null,
  pending: 0,
  syncing: false,
  offline: false,
  lastError: null,
  recentConflict: null,
  items: [],
};
const noSubscribe = () => () => undefined;
const noMutationSync = () => NO_MUTATION_SYNC;

/** Durable offline mutation queue status (pending edits, syncing, offline, recent conflict) for subtle UI indicators. */
export function useMutationSync(): MutationQueueState {
  const backend = useLiveBackend();
  return useSyncExternalStore(
    backend?.mutations.subscribe ?? noSubscribe,
    backend?.mutations.state ?? noMutationSync,
  );
}
