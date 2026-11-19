// The reads several surfaces share: who this person is, and their subjects. Anything a single screen needs lives with that screen's adapter.
import { useMemo } from "react";
import type { Subject, UserStats } from "@sylf/backend";
import { useLiveBackend, useOptionalResource } from "./backend";
import { subjectColour } from "./subjectColour";

export { subjectColour };

/** The person, as the server sees them. Null with nobody signed in, and until the first answer. */
export function useStats(): UserStats | null {
  const backend = useLiveBackend();
  const resource = useMemo(() => backend?.resources.resource({ key: "user-stats", load: (signal) => backend.reads.stats(signal), tags: ["progress", "traveller"], ttlMs: 30_000 }) ?? null, [backend]);
  return useOptionalResource(resource)?.data ?? null;
}

export function useSubjects(): Subject[] {
  const backend = useLiveBackend();
  const resource = useMemo(() => backend?.resources.resource({ key: "subjects", load: (signal) => backend.reads.subjects(signal), tags: ["subjects"], ttlMs: 5 * 60_000 }) ?? null, [backend]);
  return useOptionalResource(resource)?.data ?? [];
}

/** Subjects with today's + all-time totals for the Timer dashboard. */
export function useSubjectsWithTotals(): Subject[] {
  const backend = useLiveBackend();
  const resource = useMemo(() => backend?.resources.resource({ key: "subjects-totals", load: (signal) => backend.reads.subjects(signal, true), tags: ["subjects", "sessions"], ttlMs: 60_000 }) ?? null, [backend]);
  return useOptionalResource(resource)?.data ?? [];
}

/** The colour for a subject id, from the person's own subjects. Null for a quest with no subject. */
export function useSubjectColour(): (id: number | null | undefined) => string | null {
  const subjects = useSubjects();
  return useMemo(() => { const byId = new Map(subjects.map((subject) => [subject.id, subjectColour(subject)])); return (id) => (id == null ? null : byId.get(id) ?? subjectColour({ id })); }, [subjects]);
}
