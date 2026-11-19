import { useMemo } from "react";
import type { StudyReference } from "@sylf/backend";
import type { ActiveSession, SessionPlan } from "@sylf/spaces";
import { useLiveBackend, useOptionalResource } from "../backend";

export function studySubjectId(active: ActiveSession | null, plan: SessionPlan | null): number | null {
  return active ? active.subjectId : plan?.subjectId ?? null;
}

export function studyTitle(active: ActiveSession | null, plan: SessionPlan | null): string {
  return active?.title ?? plan?.title ?? plan?.subject ?? "Study session";
}

export function useStudyReference(
  selection: { questId?: number | null; subjectId?: number | null; goalId?: number | null },
  enabled = true
): { reference: StudyReference | null; loading: boolean; error: string | null } {
  const backend = useLiveBackend();
  const key = `focus-study-ref:${selection.questId ?? "none"}:${selection.subjectId ?? "none"}:${selection.goalId ?? "none"}`;
  const hasSelection = enabled && Boolean(backend) && (selection.questId != null || selection.subjectId != null || selection.goalId != null);

  const resource = useMemo(
    () =>
      hasSelection && backend
        ? backend.resources.resource({
            key,
            ttlMs: 30_000,
            tags: ["today", "plan", "subjects"],
            load: (signal) =>
              backend.reads.focus
                .studyReference(
                  {
                    ...(selection.questId != null ? { questId: selection.questId } : {}),
                    ...(selection.subjectId != null ? { subjectId: selection.subjectId } : {}),
                    ...(selection.goalId != null ? { goalId: selection.goalId } : {}),
                  },
                  signal
                )
                .then((res) => res.reference),
          })
        : null,
    [backend, hasSelection, key, selection.goalId, selection.questId, selection.subjectId]
  );

  const state = useOptionalResource(resource);
  return {
    reference: state?.data ?? null,
    loading: state?.status === "loading",
    error: state?.error?.message ?? null,
  };
}
