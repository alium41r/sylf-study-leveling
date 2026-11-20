import type { Goal, Quest, Subject, UserStats } from "@sylf/backend";
import type { SessionReadout } from "@sylf/spaces";
import { subjectColour } from "../../../shell/subjectColour";

export type QuestFilter = "open" | "today" | "standalone";

export interface FocusSubjectItem {
  id: number;
  name: string;
  code?: string | null;
  color: string;
  todaySeconds: number;
  totalSeconds: number;
}

export interface FocusQuestItem {
  id: number;
  title: string;
  scheduledFor: string | null;
  subjectId: number | null;
  subjectName: string | null;
  subjectColor: string | null;
  goalId: number | null;
  goalTitle: string | null;
  isStandalone: boolean;
  plannedMinutes: number | null;
  elapsedSeconds: number;
  remainingMinutes: number | null;
  isToday: boolean;
}

export function computeTodayTotal(
  stats: UserStats | null | undefined,
  readout: Pick<SessionReadout, "status" | "focusSeconds">,
  activeSessionQuestId: number | null | undefined
): number {
  const baseCompleted = stats?.completedTodaySeconds ?? stats?.todayStudySeconds ?? 0;
  if (readout.status === "idle") {
    return baseCompleted;
  }
  if (stats?.activeSessionId != null && stats.activeSessionQuestId === (activeSessionQuestId ?? null)) {
    const liveLocal = readout.focusSeconds;
    const serverLive = stats.activeSessionStudySeconds ?? 0;
    const delta = Math.max(liveLocal, serverLive);
    return (stats.completedTodaySeconds ?? baseCompleted) + delta;
  }
  return baseCompleted + readout.focusSeconds;
}

export function remainingMinutes(plannedMinutes: number | null | undefined, elapsedSeconds: number): number | null {
  if (!plannedMinutes || plannedMinutes <= 0) return null;
  return Math.max(0, Math.round((plannedMinutes * 60 - elapsedSeconds) / 60));
}

export function buildFocusSubjects(
  subjects: Subject[],
  activeSubjectId: number | null | undefined,
  activeElapsedSeconds: number
): FocusSubjectItem[] {
  return subjects.map((subject) => {
    const baseToday = subject.todaySeconds ?? 0;
    const liveAdd = activeSubjectId === subject.id ? activeElapsedSeconds : 0;
    return {
      id: subject.id,
      name: subject.name,
      code: subject.code ?? null,
      color: subjectColour({ id: subject.id, color: subject.color }),
      todaySeconds: baseToday + liveAdd,
      totalSeconds: (subject.totalSeconds ?? 0) + liveAdd,
    };
  });
}

export function buildFocusQuests(
  quests: Quest[],
  goals: Goal[],
  todayKey: string,
  activeQuestId: number | null | undefined,
  activeElapsedSeconds: number
): FocusQuestItem[] {
  const goalMap = new Map(goals.map((g) => [g.id, g]));
  return quests
    .filter((q) => q.status !== "COMPLETED")
    .map((q) => {
      const planned = q.plannedMinutes ?? q.requiredMinutes ?? q.targetMinutes ?? null;
      const elapsed = (q.elapsedSeconds ?? 0) + (activeQuestId === q.id ? activeElapsedSeconds : 0);
      const goalId = q.goalId ?? q.goal?.id ?? null;
      const goal = goalId ? goalMap.get(goalId) ?? q.goal ?? null : q.goal ?? null;
      const subjectId = q.subjectId ?? q.subject?.id ?? null;
      return {
        id: q.id,
        title: q.title,
        scheduledFor: q.scheduledFor ?? null,
        subjectId,
        subjectName: q.subject?.name ?? null,
        subjectColor: subjectId ? subjectColour({ id: subjectId, color: q.subject?.color }) : null,
        goalId,
        goalTitle: goal?.title ?? null,
        isStandalone: !goalId,
        plannedMinutes: planned,
        elapsedSeconds: elapsed,
        remainingMinutes: q.remainingMinutesEstimate ?? remainingMinutes(planned, elapsed),
        isToday: q.scheduledFor === todayKey,
      };
    });
}

export function filterQuests(items: FocusQuestItem[], filter: QuestFilter): FocusQuestItem[] {
  if (filter === "today") return items.filter((q) => q.isToday);
  if (filter === "standalone") return items.filter((q) => q.isStandalone);
  return items;
}
