/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { QuickAddBoard } from "@/app/goals/board/useObjectivesBoard";
import type {
  BoardQuest,
  DeleteSheetProps,
  GoalDetailPaneProps,
  GoalWithQuests,
  GoalsPaneProps,
  SelectionBarProps,
  StandalonePaneProps,
} from "@/app/goals/board/types";

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => "/goals",
  useSearchParams: () => nav.params,
}));

const hook = vi.hoisted(() => ({ board: null as unknown }));
vi.mock("@/app/goals/board/useObjectivesBoard", () => ({
  useObjectivesBoard: () => hook.board,
}));
vi.mock("@/app/components/super-simple/SuperSimple", () => ({ useSuperSimple: () => ({ simple: false }) }));
vi.mock("@/app/hooks/useDeferredLoading", () => ({
  useDeferredLoading: () => ({ showSkeleton: true }),
}));
vi.mock("@/app/settings/components/hub/HubSheet", () => ({
  HubSheet: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
    open ? <div role="dialog" aria-label={title}>{children}</div> : null,
}));

vi.mock("@/app/goals/board/GoalsPane", () => ({
  GoalsPane: ({ goals, openGoalId, onOpenGoal }: GoalsPaneProps) => (
    <div data-testid="goals-pane" data-open={openGoalId}>
      {goals.map((g) => (
        <button key={g.id} onClick={() => onOpenGoal(g.id)}>open {g.title}</button>
      ))}
    </div>
  ),
}));
vi.mock("@/app/goals/board/GoalDetailPane", () => ({
  GoalDetailPane: ({ goal, onDeleteGoal }: GoalDetailPaneProps) => (
    <div data-testid="detail-pane">
      {goal?.title}
      {goal ? <button onClick={() => onDeleteGoal(goal)}>delete this goal</button> : null}
    </div>
  ),
}));
vi.mock("@/app/goals/board/StandalonePane", () => ({
  StandalonePane: ({ quests, onDropQuests, onQuickAdd }: StandalonePaneProps) => (
    <section id="standalone" data-testid="standalone-pane">
      {quests.length}
      <button onClick={() => onDropQuests([21])}>drop to standalone</button>
      <button onClick={() => void onQuickAdd("Fast")}>quick add</button>
    </section>
  ),
}));
vi.mock("@/app/goals/board/GoalSheet", () => ({ GoalSheet: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="goal sheet" /> : null) }));
vi.mock("@/app/goals/board/QuestSheet", () => ({ QuestSheet: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="quest sheet" /> : null) }));
vi.mock("@/app/goals/board/MoveSheet", () => ({ MoveSheet: () => null }));
vi.mock("@/app/goals/board/DeleteSheet", () => ({
  DeleteSheet: ({ open, goals, quests, onConfirm, onClose }: DeleteSheetProps) =>
    open ? (
      <div role="dialog" aria-label="delete sheet">
        <p>{`${goals.length} goals, ${quests.length} quests`}</p>
        <button
          onClick={() => {
            void onConfirm("keep").then((r) => r.ok && onClose());
          }}
        >
          confirm keep
        </button>
      </div>
    ) : null,
}));
vi.mock("@/app/goals/board/SelectionBar", () => ({
  SELECTION_BAR_CLEARANCE: { phone: "11.5rem", wide: "6.5rem" },
  SelectionBar: ({ goalCount, questCount, onSelect, onDelete }: SelectionBarProps) => (
    <div role="toolbar" aria-label="Selection">
      <span data-testid="counts">{`${goalCount}/${questCount}`}</span>
      <button onClick={() => onSelect("everything")}>all</button>
      <button onClick={onDelete}>delete selected</button>
    </div>
  ),
}));

import GoalsScreen from "@/app/goals/components/GoalsScreen";

const quest = (id: number, goalId: number | null): BoardQuest => ({
  id, goalId, title: `Quest ${id}`, description: null, status: "PENDING", difficulty: "NORMAL", requiredMinutes: 30, elapsedSeconds: 0,
  scheduledFor: "2026-12-20", xpReward: 10, sylphReward: 1, createdAt: "", completedAt: null, isPlanned: false,
});
function goal(id: number, quests: BoardQuest[]): GoalWithQuests {
  return {
    id, title: `Goal ${id}`, description: null, targetWeeks: 4, targetDate: null, effortLevel: "NORMAL", status: "ACTIVE", color: "EMERALD",
    createdAt: "", isPlanned: false, quests, total: quests.length, completed: 0, open: quests.length, percent: 0, minutesLeft: 60, isOverdue: false,
  };
}

function makeBoard(over: Partial<QuickAddBoard> = {}): QuickAddBoard {
  const q1 = quest(11, 1);
  const q2 = quest(12, 1);
  const loose = quest(21, null);
  const ok = async () => ({ ok: true as const, value: undefined });
  return {
    goals: [goal(1, [q1, q2]), goal(2, [])],
    standalone: [loose],
    quests: [q1, q2, loose],
    weekly: null,
    status: "ready",
    stale: false,
    today: "2026-12-20",
    busyQuestIds: new Set(),
    refresh: vi.fn(),
    createGoal: vi.fn(async () => ({ ok: true as const, value: { goalId: 3 } })),
    updateGoal: vi.fn(ok),
    createQuest: vi.fn(ok),
    updateQuest: vi.fn(ok),
    completeQuest: vi.fn(ok),
    quickAddQuest: vi.fn<QuickAddBoard["quickAddQuest"]>(async () => ({ ok: true as const, value: { scheduledFor: "2026-12-20" } })),
    moveQuests: vi.fn(async () => ({ ok: true as const, value: { goals: 0, quests: 0, skipped: { goalIds: [], questIds: [] } } })),
    remove: vi.fn(async () => ({ ok: true as const, value: { goals: 2, quests: 1, skipped: { goalIds: [], questIds: [] } } })),
    ...over,
  };
}

beforeEach(() => {
  nav.params = new URLSearchParams();
  nav.replace.mockClear();
  hook.board = makeBoard();
});
afterEach(cleanup);

describe("GoalsScreen", () => {
  it("opens the goal from ?goal= and falls back to the first active goal", () => {
    nav.params = new URLSearchParams("goal=2");
    const { unmount } = render(<GoalsScreen />);
    expect(screen.getByTestId("goals-pane").dataset.open).toBe("2");
    unmount();
    nav.params = new URLSearchParams("goal=99");
    render(<GoalsScreen />);
    expect(screen.getByTestId("goals-pane").dataset.open).toBe("1");
  });

  it("opens a goal with router.replace, keeping other params and not scrolling", () => {
    nav.params = new URLSearchParams("source=dash");
    render(<GoalsScreen />);
    fireEvent.click(screen.getByRole("button", { name: "open Goal 2" }));
    expect(nav.replace).toHaveBeenCalledWith("/goals?source=dash&goal=2", { scroll: false });
  });

  it("shows one summary line and the Objectives heading", () => {
    render(<GoalsScreen />);
    expect(screen.getByRole("heading", { level: 1, name: "Objectives" })).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "2 active goals, 3 open quests, 3 due")).toBeTruthy();
  });

  it("select all then delete sends every goal and quest id and leaves select mode", async () => {
    const board = hook.board as QuickAddBoard;
    render(<GoalsScreen />);
    fireEvent.click(screen.getAllByRole("button", { name: /select/i, pressed: false })[0]);
    fireEvent.click(screen.getByRole("button", { name: "all" }));
    fireEvent.click(screen.getByRole("button", { name: "delete selected" }));
    const sheet = screen.getByRole("dialog", { name: "delete sheet" });
    expect(within(sheet).getByText("2 goals, 3 quests")).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "confirm keep" }));
    });
    expect(board.remove).toHaveBeenCalledWith({ goalIds: [1, 2], questIds: [11, 12, 21] }, "keep");
    expect(screen.getByRole("status").textContent).toContain("Deleted 2 goals and 1 quest.");
    expect(screen.getByRole("status").textContent).not.toContain("standalone");
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("deleting only a goal still reports its kept quests as standalone", async () => {
    const board = hook.board as QuickAddBoard;
    render(<GoalsScreen />);
    fireEvent.click(screen.getByRole("button", { name: "delete this goal" }));
    const sheet = screen.getByRole("dialog", { name: "delete sheet" });
    expect(within(sheet).getByText("1 goals, 0 quests")).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(sheet).getByRole("button", { name: "confirm keep" }));
    });
    expect(board.remove).toHaveBeenCalledWith({ goalIds: [1], questIds: [] }, "keep");
    expect(screen.getByRole("status").textContent).toContain("2 quests are now standalone.");
  });

  it("hides the header actions and summary on first run and on error", () => {
    const board = hook.board as QuickAddBoard;
    hook.board = { ...board, goals: [], standalone: [], quests: [] };
    const { unmount } = render(<GoalsScreen />);
    expect(screen.queryByRole("button", { name: "New goal" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^select/i })).toBeNull();
    expect(screen.queryByText(/active goal/)).toBeNull();
    unmount();
    hook.board = makeBoard({ status: "error", goals: [], standalone: [], quests: [] });
    render(<GoalsScreen />);
    expect(screen.queryByRole("button", { name: "New quest" })).toBeNull();
  });

  it("Escape leaves select mode, and Ctrl+A selects everything only there", () => {
    render(<GoalsScreen />);
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.queryByRole("toolbar")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /select/i, pressed: false })[0]);
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    expect(screen.getByTestId("counts").textContent).toBe("2/3");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("Escape inside a text field does not leave select mode", () => {
    render(<GoalsScreen />);
    fireEvent.click(screen.getAllByRole("button", { name: /select/i, pressed: false })[0]);
    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "Escape", bubbles: true });
    expect(screen.getByRole("toolbar")).toBeTruthy();
    field.remove();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("says Already standalone when a move changed nothing and skipped nothing", async () => {
    render(<GoalsScreen />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "drop to standalone" }));
    });
    expect(screen.getByRole("status").textContent).toContain("Already standalone.");
    expect(screen.getByRole("status").textContent).not.toContain("Moved");
  });

  it("names the day when quick add had to skip a rest day", async () => {
    const board = hook.board as QuickAddBoard;
    (board.quickAddQuest as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, value: { scheduledFor: "2026-12-22" } });
    render(<GoalsScreen />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "quick add" }));
    });
    expect(screen.getByRole("status").textContent).toContain("Today is a rest day. Added for Tue 22 Dec.");
  });

  it("shows one inviting empty state on first run", () => {
    const board = hook.board as QuickAddBoard;
    hook.board = { ...board, goals: [], standalone: [], quests: [] };
    render(<GoalsScreen />);
    expect(screen.getByRole("button", { name: "Create a goal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a quest" })).toBeTruthy();
    expect(screen.queryByTestId("goals-pane")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create a goal" }));
    expect(screen.getByRole("dialog", { name: "goal sheet" })).toBeTruthy();
  });

  it("shows an error with Retry", () => {
    const board = makeBoard({ status: "error", goals: [], standalone: [], quests: [] });
    hook.board = board;
    render(<GoalsScreen />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(board.refresh).toHaveBeenCalled();
  });

  it("scrolls to standalone once for ?tab=quests on a narrow board, but not with ?goal", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    nav.params = new URLSearchParams("tab=quests");
    const { unmount, rerender } = render(<GoalsScreen />);
    expect(scroll).toHaveBeenCalledTimes(1);
    rerender(<GoalsScreen />);
    expect(scroll).toHaveBeenCalledTimes(1);
    unmount();
    scroll.mockClear();
    nav.params = new URLSearchParams("tab=quests&goal=1");
    render(<GoalsScreen />);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("sends ?tab=skill-tree back to /goals", () => {
    nav.params = new URLSearchParams("tab=skill-tree");
    render(<GoalsScreen />);
    expect(nav.replace).toHaveBeenCalledWith("/goals", { scroll: false });
  });

  it("has one set of header actions, whatever the width", () => {
    render(<GoalsScreen />);
    for (const name of ["Select", "New quest", "New goal"]) {
      expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    }
  });
});
