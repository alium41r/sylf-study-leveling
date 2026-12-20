import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  allSelected,
  buildBoard,
  canLink,
  clampMinutes,
  countLabel,
  effectiveDelete,
  emptySelection,
  formatMinutes,
  normaliseGoal,
  normaliseQuest,
  pickOpenGoal,
  plannedNote,
  pruneSelection,
  questDueLabel,
  selectScope,
  selectionCounts,
  todayIn,
  toggleId,
} from "@/app/goals/board/model";
import type { BoardGoal, BoardQuest } from "@/app/goals/board/types";

const goal = (over: Partial<BoardGoal> & { id: number }): BoardGoal => ({
  title: `Goal ${over.id}`, description: null, targetWeeks: 4, targetDate: null, effortLevel: "NORMAL",
  status: "ACTIVE", color: "EMERALD", createdAt: "2026-01-01T00:00:00Z", isPlanned: false, ...over,
});
const quest = (over: Partial<BoardQuest> & { id: number }): BoardQuest => ({
  goalId: null, title: `Quest ${over.id}`, description: null, status: "PENDING", difficulty: "NORMAL",
  requiredMinutes: 45, elapsedSeconds: 0, scheduledFor: "2026-12-20", xpReward: 10, sylphReward: 1,
  createdAt: "2026-01-01T00:00:00Z", completedAt: null, isPlanned: false, ...over,
});

describe("normalising", () => {
  it("reads goalId from goalId or goal.id and defaults isPlanned", () => {
    expect(normaliseQuest({ id: 1, goalId: 5 })?.goalId).toBe(5);
    const nested = normaliseQuest({ id: 2, goal: { id: 9, title: "x" }, scheduledFor: "2026-12-20T00:00:00Z" });
    expect(nested?.goalId).toBe(9);
    expect(nested?.scheduledFor).toBe("2026-12-20");
    expect(nested?.isPlanned).toBe(false);
    expect(normaliseQuest({ id: 3 })?.goalId).toBeNull();
    expect(normaliseQuest({ id: 4, plannedMinutes: 30, executionVersion: 2 })).toMatchObject({ isPlanned: true, executionVersion: 2 });
    expect(normaliseQuest({ title: "no id" })).toBeNull();
  });
  it("normalises goals", () => {
    const g = normaliseGoal({ id: 1, title: "A", targetDate: "2026-12-31T00:00:00.000Z", status: "nope", color: "ROSE" });
    expect(g).toMatchObject({ targetDate: "2026-12-31", status: "ACTIVE", color: "ROSE", isPlanned: false });
    expect(normaliseGoal(null)).toBeNull();
  });
});

describe("buildBoard", () => {
  const today = "2026-12-20";
  it("counts completed only, excludes failed from open, and treats unknown goals as standalone", () => {
    const board = buildBoard(
      [goal({ id: 1 })],
      [
        quest({ id: 1, goalId: 1, status: "COMPLETED", completedAt: "2026-12-19T00:00:00Z" }),
        quest({ id: 2, goalId: 1, status: "FAILED" }),
        quest({ id: 3, goalId: 1, requiredMinutes: 60, elapsedSeconds: 600 }),
        quest({ id: 4, goalId: 99 }),
        quest({ id: 5 }),
      ],
      null,
      today,
    );
    const g = board.goals[0];
    expect(g).toMatchObject({ total: 3, completed: 1, open: 1, percent: 33, minutesLeft: 50 });
    expect(g.quests.map((q) => q.id)).toEqual([3, 1, 2]);
    expect(board.standalone.map((q) => q.id).sort()).toEqual([4, 5]);
    expect(board.quests).toHaveLength(5);
  });
  it("percent is 0 for an empty goal", () => {
    expect(buildBoard([goal({ id: 1 })], [], null, today).goals[0].percent).toBe(0);
  });
  it("sorts open quests by date with unscheduled last", () => {
    const board = buildBoard([], [quest({ id: 1, scheduledFor: "" }), quest({ id: 2, scheduledFor: "2026-12-22" }), quest({ id: 3, scheduledFor: "2026-12-21" })], null, today);
    expect(board.standalone.map((q) => q.id)).toEqual([3, 2, 1]);
  });
  it("orders goals: overdue, soonest deadline, newest, then finished; overdue only when active", () => {
    const board = buildBoard(
      [
        goal({ id: 1, targetDate: "2026-12-30" }),
        goal({ id: 2, targetDate: "2026-12-01" }),
        goal({ id: 3, targetDate: null, createdAt: "2026-06-01T00:00:00Z" }),
        goal({ id: 4, targetDate: null, createdAt: "2026-07-01T00:00:00Z" }),
        goal({ id: 5, status: "COMPLETED", targetDate: "2026-11-01" }),
      ],
      [],
      null,
      today,
    );
    expect(board.goals.map((g) => g.id)).toEqual([2, 1, 4, 3, 5]);
    expect(board.goals.find((g) => g.id === 2)?.isOverdue).toBe(true);
    expect(board.goals.find((g) => g.id === 5)?.isOverdue).toBe(false);
    expect(buildBoard([goal({ id: 1, targetDate: "2026-12-01" })], [], null, "").goals[0].isOverdue).toBe(false);
  });
});

describe("selection", () => {
  const board = buildBoard(
    [goal({ id: 1 }), goal({ id: 2, status: "COMPLETED" })],
    [quest({ id: 10, goalId: 1 }), quest({ id: 11, goalId: 1, status: "COMPLETED" }), quest({ id: 12 }), quest({ id: 13, status: "FAILED" })],
    null,
    "2026-12-20",
  );
  it("scopes", () => {
    expect([...selectScope(board, "goal", 1).questIds].sort()).toEqual([10, 11]);
    expect(selectScope(board, "goal", 1).goalIds.size).toBe(0);
    expect(selectScope(board, "goal", null).questIds.size).toBe(0);
    expect(selectScope(board, "goals", null).questIds.size).toBe(0);
    expect(selectScope(board, "goals", null).goalIds.size).toBe(2);
    expect([...selectScope(board, "standalone", null).questIds].sort()).toEqual([12, 13]);
    const fin = selectScope(board, "finished", null);
    expect([...fin.questIds].sort()).toEqual([11, 13]);
    expect([...fin.goalIds]).toEqual([2]);
  });
  it("everything selects all and allSelected agrees", () => {
    const all = selectScope(board, "everything", null);
    expect(selectionCounts(all)).toEqual({ goals: 2, quests: 4, total: 6 });
    expect(allSelected(board, all)).toBe(true);
    expect(allSelected(board, selectScope(board, "goals", null))).toBe(false);
    expect(allSelected(buildBoard([], [], null, ""), emptySelection())).toBe(false);
  });
  it("toggles, prunes and keeps identity when nothing changes", () => {
    const one = { goalIds: toggleId(new Set<number>(), 1), questIds: toggleId(toggleId(new Set<number>(), 10), 777) };
    expect(toggleId(one.goalIds, 1).size).toBe(0);
    const pruned = pruneSelection(one, board);
    expect([...pruned.questIds]).toEqual([10]);
    expect(pruneSelection(pruned, board)).toBe(pruned);
  });
  it("effectiveDelete returns every selected quest, including those inside selected goals", () => {
    const sel = { goalIds: new Set([1]), questIds: new Set([10, 12]) };
    const out = effectiveDelete(board, sel);
    expect(out.goals.map((g) => g.id)).toEqual([1]);
    expect(out.quests.map((q) => q.id)).toEqual([10, 12]);
    expect(effectiveDelete(board, { goalIds: new Set([1]), questIds: new Set() }).quests).toEqual([]);
  });
});

describe("pickOpenGoal", () => {
  const goals = [goal({ id: 1, status: "COMPLETED" }), goal({ id: 2 }), goal({ id: 3 })];
  it("prefers requested, then first active, then first, then null", () => {
    expect(pickOpenGoal(goals, 3)).toBe(3);
    expect(pickOpenGoal(goals, 99)).toBe(2);
    expect(pickOpenGoal([goals[0]], null)).toBe(1);
    expect(pickOpenGoal([], 1)).toBeNull();
  });
});

describe("dates and minutes", () => {
  it("todayIn uses the given zone", () => {
    const instant = new Date("2026-12-20T23:30:00Z");
    expect(todayIn("UTC", instant)).toBe("2026-12-20");
    expect(todayIn("Asia/Karachi", instant)).toBe("2026-12-21");
    expect(todayIn("Not/AZone", instant)).toBe("2026-12-20");
  });
  it("clamps minutes", () => {
    expect([clampMinutes(5), clampMinutes(500), clampMinutes(47.6), clampMinutes(Number.NaN)]).toEqual([15, 240, 48, 45]);
  });
  it("labels due dates", () => {
    const t = "2026-12-20";
    expect(questDueLabel("2026-12-20", t)).toBe("Today");
    expect(questDueLabel("2026-12-21", t)).toBe("Tomorrow");
    expect(questDueLabel("2026-12-19", t)).toBe("Yesterday");
    expect(questDueLabel("2026-12-17", t)).toBe("3 days late");
    expect(questDueLabel("2027-01-04", t)).toBe("4 Jan");
    expect(questDueLabel("", t)).toBe("");
  });
  it("formats minutes", () => {
    expect([formatMinutes(90), formatMinutes(60), formatMinutes(45), formatMinutes(0)]).toEqual(["1h 30m", "1h", "45m", "0m"]);
  });
  it("words counts once for every caller", () => {
    expect(countLabel(2, 1)).toBe("2 goals and 1 quest");
    expect(countLabel(0, 3, ", ")).toBe("3 quests");
    expect(countLabel(0, 0)).toBe("");
    expect(plannedNote(1, "stayed")).toBe("1 belongs to a study plan and stayed.");
    expect(plannedNote(3, "will stay")).toBe("3 belong to a study plan and will stay.");
  });
  it("adds days and calendar months in UTC, clamping to the month end", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    expect(addDays("", 1)).toBe("");
  });
  it("clamps minutes from a number or the raw field text", () => {
    expect([clampMinutes("  "), clampMinutes("500"), clampMinutes("5"), clampMinutes(60)]).toEqual([45, 240, 15, 60]);
  });
  it("links quests only to active goals the Planner does not own", () => {
    expect([canLink(goal({ id: 1 })), canLink(goal({ id: 2, status: "COMPLETED" })), canLink(goal({ id: 3, isPlanned: true }))]).toEqual([true, false, false]);
  });
});
