import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GoalsPane } from "@/app/goals/board/GoalsPane";
import { GoalDetailPane } from "@/app/goals/board/GoalDetailPane";
import { QuestTrack } from "@/app/goals/board/QuestTrack";
import type { BoardQuest, GoalWithQuests, Selection } from "@/app/goals/board/types";

vi.mock("@/app/goals/board/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/goals/board/model")>()),
  formatMinutes: (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`,
  questDueLabel: () => "",
}));
vi.mock("@/app/goals/board/QuestList", () => ({
  QuestList: ({ quests }: { quests: BoardQuest[] }) => <ul data-testid="quest-list">{quests.map((q) => <li key={q.id}>{q.title}</li>)}</ul>,
}));
vi.mock("@/app/goals/board/QuickAdd", () => ({
  QuickAdd: ({ placeholder, disabledReason }: { placeholder: string; disabledReason?: string }) =>
    disabledReason ? <p>{disabledReason}</p> : <input aria-label={placeholder} />,
}));

const quest = (id: number, status: BoardQuest["status"]): BoardQuest => ({
  id, goalId: 1, title: `Quest ${id}`, description: null, status, difficulty: "NORMAL", requiredMinutes: 30, elapsedSeconds: 0,
  scheduledFor: "2026-12-20", xpReward: 10, sylphReward: 1, createdAt: "", completedAt: null, isPlanned: false,
});

function goal(id: number, over: Partial<GoalWithQuests> = {}): GoalWithQuests {
  const quests = over.quests ?? [quest(id * 10 + 1, "COMPLETED"), quest(id * 10 + 2, "PENDING")];
  return {
    id, title: `Goal ${id}`, description: null, targetWeeks: 4, targetDate: null, effortLevel: "NORMAL", status: "ACTIVE",
    color: "EMERALD", createdAt: "", isPlanned: false, quests, total: quests.length,
    completed: quests.filter((q) => q.status === "COMPLETED").length, open: quests.filter((q) => q.status !== "COMPLETED").length,
    percent: 50, minutesLeft: 135, isOverdue: false, ...over,
  };
}

const none: Selection = { goalIds: new Set(), questIds: new Set() };
const paneProps = (over = {}) => ({
  goals: [goal(1), goal(2)], openGoalId: 1, onOpenGoal: vi.fn(), onNewGoal: vi.fn(), onDropQuests: vi.fn(),
  selecting: false, selection: none, onToggleGoal: vi.fn(), onToggleQuest: vi.fn(), ...over,
});

describe("GoalsPane", () => {
  it("opens a goal and marks the open one", () => {
    const props = paneProps();
    render(<GoalsPane today="2026-12-20" {...props} />);
    expect(screen.getByRole("button", { name: /Goal 1/ })).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: /Goal 2/ }));
    expect(props.onOpenGoal).toHaveBeenCalledWith(2);
  });

  it("turns cards into checkboxes in select mode", () => {
    const props = paneProps({ selecting: true, selection: { goalIds: new Set([2]), questIds: new Set() } });
    render(<GoalsPane today="2026-12-20" {...props} />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    expect(boxes[1]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(boxes[0]);
    expect(props.onToggleGoal).toHaveBeenCalledWith(1);
    expect(props.onOpenGoal).not.toHaveBeenCalled();
  });

  it("keeps finished goals under a disclosure", () => {
    render(<GoalsPane today="2026-12-20" {...paneProps({ goals: [goal(1), goal(2, { status: "COMPLETED" })] })} />);
    const toggle = screen.getByRole("button", { name: /Finished \(1\)/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("invites the user to create a first goal", () => {
    const props = paneProps({ goals: [], openGoalId: null });
    render(<GoalsPane today="2026-12-20" {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Create a goal" }));
    expect(props.onNewGoal).toHaveBeenCalled();
  });
});

describe("GoalsPane creation", () => {
  it("leaves creating a goal to the board header", () => {
    render(<GoalsPane today="2026-12-20" {...paneProps()} />);
    expect(screen.queryByRole("button", { name: "New goal" })).toBeNull();
  });
});

describe("QuestTrack", () => {
  it("orders segments completed, failed, then open", () => {
    const { container } = render(<QuestTrack quests={[quest(1, "PENDING"), quest(2, "COMPLETED"), quest(3, "FAILED")]} />);
    const classes = [...container.querySelectorAll("span")].map((s) => s.className);
    expect(classes[0]).toMatch(/done/);
    expect(classes[1]).toMatch(/failed/);
    expect(classes[2]).not.toMatch(/done|failed/);
  });

  it("labels the progress in words", () => {
    const quests = [quest(1, "COMPLETED"), quest(2, "COMPLETED"), quest(3, "COMPLETED"), ...[4, 5, 6, 7].map((i) => quest(i, "PENDING"))];
    render(<QuestTrack quests={quests} size="large" />);
    expect(screen.getByRole("meter", { name: "3 of 7 quests done" })).toBeInTheDocument();
  });
});

describe("GoalDetailPane", () => {
  const detail = (g: GoalWithQuests | null, over = {}) => ({
    goal: g, today: "2026-12-20", busyQuestIds: new Set<number>(), onComplete: vi.fn(), onEditQuest: vi.fn(),
    selecting: false, selection: none, onToggleGoal: vi.fn(), onToggleQuest: vi.fn(), onEditGoal: vi.fn(), onDeleteGoal: vi.fn(),
    onFinishGoal: vi.fn(), onQuickAdd: vi.fn(), onNewQuest: vi.fn(), ...over,
  });

  it("shows time left and quick add for an active goal", () => {
    render(<GoalDetailPane {...detail(goal(1))} />);
    expect(screen.getByRole("heading", { name: "Goal 1" })).toBeInTheDocument();
    expect(screen.getByText("2h 15m left")).toBeInTheDocument();
    expect(screen.getByText("1 open")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit goal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete goal" })).toBeInTheDocument();
    expect(screen.getByLabelText("Add a quest to this goal")).toBeInTheDocument();
  });

  it("disables adding on a planned goal", () => {
    render(<GoalDetailPane {...detail(goal(1, { isPlanned: true }))} />);
    expect(screen.getAllByText("This goal belongs to a study plan. Add quests in the Planner.")).toHaveLength(1);
  });

  it("offers no edit or delete on a planned goal", () => {
    render(<GoalDetailPane {...detail(goal(1, { isPlanned: true }))} />);
    expect(screen.queryByRole("button", { name: "Edit goal" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete goal" })).toBeNull();
  });

  it("offers to finish a goal when every quest is done", () => {
    const g = goal(1, { quests: [quest(11, "COMPLETED")] });
    const props = detail(g);
    render(<GoalDetailPane {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark goal finished" }));
    expect(props.onFinishGoal).toHaveBeenCalledWith(g);
  });

  it("has no quick add on a finished goal", () => {
    render(<GoalDetailPane {...detail(goal(1, { status: "COMPLETED" }))} />);
    expect(screen.queryByLabelText("Add a quest to this goal")).toBeNull();
  });

  it("says so when a goal has no quests", () => {
    render(<GoalDetailPane {...detail(goal(1, { quests: [] }))} />);
    expect(screen.getByText("No quests yet. Add the first one above.")).toBeInTheDocument();
  });

  it("prompts to pick a goal when none is open", () => {
    render(<GoalDetailPane {...detail(null)} />);
    expect(screen.getByText(/Pick a goal/)).toBeInTheDocument();
  });
});
