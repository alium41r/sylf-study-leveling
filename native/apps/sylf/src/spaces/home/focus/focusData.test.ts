import { describe, expect, it } from "vitest";
import type { Goal, Quest, Subject, UserStats } from "@sylf/backend";
import { buildFocusQuests, buildFocusSubjects, computeTodayTotal, filterQuests, remainingMinutes } from "./focusData";

describe("focusData helpers", () => {
  it("computes today's live total without double-counting server active session", () => {
    const stats: UserStats = {
      hunterRank: "E",
      level: 3,
      currentXP: 40,
      xpToNextLevel: 100,
      streakDays: 2,
      completedTodaySeconds: 1800,
      activeSessionId: 50,
      activeSessionQuestId: 9,
      activeSessionStudySeconds: 300,
    };

    expect(computeTodayTotal(stats, { status: "idle", focusSeconds: 0 }, null)).toBe(1800);
    expect(computeTodayTotal(stats, { status: "running", focusSeconds: 420 }, 9)).toBe(2220);
    expect(computeTodayTotal(stats, { status: "running", focusSeconds: 120 }, 9)).toBe(2100);
  });

  it("includes live study seconds in subjects and filters quests across Open/Today/Standalone", () => {
    const subjects: Subject[] = [
      { id: 1, name: "Physics", color: "BLUE", todaySeconds: 600, totalSeconds: 3600 },
      { id: 2, name: "Math", color: "GREEN", todaySeconds: 0, totalSeconds: 1200 },
    ];
    const builtSubjects = buildFocusSubjects(subjects, 1, 150);
    expect(builtSubjects[0]).toMatchObject({ todaySeconds: 750, totalSeconds: 3750 });
    expect(builtSubjects[1]).toMatchObject({ todaySeconds: 0, totalSeconds: 1200 });

    const goals: Goal[] = [{ id: 10, title: "Finals Prep", status: "ACTIVE" }];
    const quests: Quest[] = [
      { id: 1, title: "Today Goal Quest", status: "PENDING", scheduledFor: "2026-11-19", subjectId: 1, goalId: 10, plannedMinutes: 40, elapsedSeconds: 600 },
      { id: 2, title: "Backlog Standalone Quest", status: "PENDING", scheduledFor: "2026-11-10", subjectId: 2, goalId: null, targetMinutes: 25 },
      { id: 3, title: "Done Quest", status: "COMPLETED", scheduledFor: "2026-11-19", subjectId: 1 },
    ];
    const items = buildFocusQuests(quests, goals, "2026-11-19", null, 0);
    expect(items).toHaveLength(2);
    expect(filterQuests(items, "open")).toHaveLength(2);
    expect(filterQuests(items, "today").map((q) => q.id)).toEqual([1]);
    expect(filterQuests(items, "standalone").map((q) => q.id)).toEqual([2]);
    expect(remainingMinutes(40, 600)).toBe(30);
  });
});
