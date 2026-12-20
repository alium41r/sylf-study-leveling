import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";
import { GoalSheet } from "@/app/goals/board/GoalSheet";
import { QuestSheet } from "@/app/goals/board/QuestSheet";
import { DeleteSheet } from "@/app/goals/board/DeleteSheet";
import { MoveSheet } from "@/app/goals/board/MoveSheet";
import { SelectionBar } from "@/app/goals/board/SelectionBar";
import type { BoardQuest, GoalWithQuests, SelectionBarProps } from "@/app/goals/board/types";

afterEach(cleanup);

const TODAY = "2026-12-20";

function quest(id: number, over: Partial<BoardQuest> = {}): BoardQuest {
  return {
    id,
    goalId: null,
    title: `Quest ${id}`,
    description: null,
    status: "PENDING",
    difficulty: "NORMAL",
    requiredMinutes: 45,
    elapsedSeconds: 0,
    scheduledFor: TODAY,
    xpReward: 10,
    sylphReward: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    completedAt: null,
    isPlanned: false,
    ...over,
  };
}

function goal(id: number, quests: BoardQuest[] = [], over: Partial<GoalWithQuests> = {}): GoalWithQuests {
  const completed = quests.filter((q) => q.status === "COMPLETED").length;
  return {
    id,
    title: `Goal ${id}`,
    description: null,
    targetWeeks: 4,
    targetDate: null,
    effortLevel: "NORMAL",
    status: "ACTIVE",
    color: "BLUE",
    createdAt: "2026-12-01T00:00:00.000Z",
    isPlanned: false,
    quests,
    total: quests.length,
    completed,
    open: quests.length - completed,
    percent: 0,
    minutesLeft: 0,
    isOverdue: false,
    ...over,
  };
}

const ok = { ok: true as const, value: undefined };

describe("GoalSheet", () => {
  const standalone = [quest(7, { title: "Loose end" }), quest(8, { title: "Done already", status: "COMPLETED" }), quest(9, { title: "Planner owned", isPlanned: true })];

  it("creates a goal with first quests, a pending first quest and adopted standalone quests", async () => {
    const onSubmit = vi.fn().mockResolvedValue(ok);
    const onClose = vi.fn();
    render(<GoalSheet open goal={null} standalone={standalone} today={TODAY} onClose={onClose} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  Pass maths  " } });
    fireEvent.click(screen.getByRole("radio", { name: "1 month" }));
    expect((screen.getByLabelText("Deadline date") as HTMLInputElement).value).toBe("2027-01-20");
    fireEvent.click(screen.getByRole("radio", { name: /Amethyst/ }));

    const first = screen.getByLabelText("First quests (optional)");
    fireEvent.change(first, { target: { value: "Read chapter 1" } });
    fireEvent.keyDown(first, { key: "Enter" });
    expect(screen.getByText("Read chapter 1")).toBeTruthy();
    expect((first as HTMLInputElement).value).toBe("");
    fireEvent.change(first, { target: { value: "Past paper" } });

    expect(screen.getByLabelText("Loose end")).toBeTruthy();
    expect(screen.queryByLabelText("Done already")).toBeNull();
    expect(screen.queryByLabelText("Planner owned")).toBeNull();
    fireEvent.click(screen.getByLabelText("Loose end"));

    fireEvent.click(screen.getByRole("button", { name: "Create goal" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [draft, extras] = onSubmit.mock.calls[0];
    expect(draft).toMatchObject({ title: "Pass maths", targetDate: "2027-01-20", color: "VIOLET", effortLevel: "NORMAL" });
    expect(extras).toEqual({ questTitles: ["Read chapter 1", "Past paper"], adoptQuestIds: [7] });
  });

  it("removes a queued quest and stops at 12", () => {
    render(<GoalSheet open goal={null} standalone={[]} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} />);
    const first = screen.getByLabelText("First quests (optional)");
    for (let i = 1; i <= 12; i++) {
      fireEvent.change(first, { target: { value: `Quest number ${i}` } });
      fireEvent.keyDown(first, { key: "Enter" });
    }
    expect((first as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove Quest number 3" }));
    expect(screen.queryByText("Quest number 3")).toBeNull();
    expect((first as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByText("Bring in standalone quests")).toBeNull();
  });

  it("keeps the form and shows the message when saving fails", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "Could not save the goal." });
    const onClose = vi.fn();
    render(<GoalSheet open goal={null} standalone={[]} today={TODAY} onClose={onClose} onSubmit={onSubmit} />);
    const title = screen.getByLabelText("Title") as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Keep me" } });
    fireEvent.keyDown(title, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toContain("Could not save the goal.");
    expect(onClose).not.toHaveBeenCalled();
    expect(title.value).toBe("Keep me");
    expect((screen.getByRole("button", { name: "Create goal" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("disables submit while saving", async () => {
    let resolve: (value: typeof ok) => void = () => {};
    const onSubmit = vi.fn().mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<GoalSheet open goal={null} standalone={[]} today={TODAY} onClose={vi.fn()} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Slow" } });
    fireEvent.click(screen.getByRole("button", { name: "Create goal" }));
    const busy = await screen.findByRole("button", { name: "Saving" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(busy);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    resolve(ok);
  });

  it("edits without first quests or adoption", async () => {
    const onSubmit = vi.fn().mockResolvedValue(ok);
    const existing = goal(3, [quest(1, { goalId: 3 })], { title: "Old title", targetDate: "2027-02-01", color: "ROSE", effortLevel: "INTENSE" });
    render(<GoalSheet open goal={existing} standalone={standalone} today={TODAY} onClose={vi.fn()} onSubmit={onSubmit} />);
    expect(screen.queryByLabelText("First quests (optional)")).toBeNull();
    expect(screen.queryByText("Bring in standalone quests")).toBeNull();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Old title");
    expect((screen.getByLabelText("Deadline date") as HTMLInputElement).value).toBe("2027-02-01");
    fireEvent.click(screen.getByRole("radio", { name: "No date" }));
    fireEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ title: "Old title", targetDate: null, color: "ROSE", effortLevel: "INTENSE" });
    expect(onSubmit.mock.calls[0][1]).toEqual({ questTitles: [], adoptQuestIds: [] });
  });
});

describe("closing while saving", () => {
  const dialogOf = () => document.querySelector("dialog") as HTMLDialogElement;
  const dismiss = (label: RegExp) => {
    fireEvent(dialogOf(), new Event("cancel", { cancelable: true }));
    fireEvent.click(screen.getByRole("button", { name: label }));
  };

  it("ignores Escape and the close button while a goal saves, then closes once on success", async () => {
    let resolve: (value: typeof ok) => void = () => {};
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<GoalSheet open goal={null} standalone={[]} today={TODAY} onClose={onClose} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Slow" } });
    fireEvent.click(screen.getByRole("button", { name: "Create goal" }));
    await screen.findByRole("button", { name: "Saving" });
    dismiss(/^Close/);
    expect(onClose).not.toHaveBeenCalled();
    resolve(ok);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("ignores Escape while a quest saves", async () => {
    let resolve: (value: typeof ok) => void = () => {};
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<QuestSheet open quest={null} goals={[]} initialGoalId={null} today={TODAY} onClose={onClose} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Slow" } });
    fireEvent.click(screen.getByRole("button", { name: "Add quest" }));
    await screen.findByRole("button", { name: "Saving" });
    dismiss(/^Close/);
    expect(onClose).not.toHaveBeenCalled();
    resolve(ok);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("ignores Escape while a delete runs", async () => {
    let resolve: (value: typeof ok) => void = () => {};
    const onClose = vi.fn();
    const onConfirm = vi.fn().mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<DeleteSheet open goals={[]} quests={[quest(1)]} onClose={onClose} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete 1 quest" }));
    await screen.findByRole("button", { name: "Deleting" });
    dismiss(/^Close/);
    expect(onClose).not.toHaveBeenCalled();
    resolve(ok);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("ignores Escape while a move runs", async () => {
    let resolve: (value: { ok: true; value: { goals: number; quests: number; skipped: { goalIds: number[]; questIds: number[] } } }) => void = () => {};
    const onClose = vi.fn();
    const onMove = vi.fn().mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<MoveSheet open count={1} goals={[goal(1)]} onClose={onClose} onMove={onMove} />);
    fireEvent.click(screen.getByRole("button", { name: /Goal 1/ }));
    await waitFor(() => expect(onMove).toHaveBeenCalled());
    dismiss(/^Close/);
    expect(onClose).not.toHaveBeenCalled();
    resolve({ ok: true, value: { goals: 0, quests: 1, skipped: { goalIds: [], questIds: [] } } });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe("QuestSheet", () => {
  const goals = [goal(1), goal(2), goal(3, [], { status: "COMPLETED" }), goal(4, [], { isPlanned: true })];

  it("relinks a quest to another goal and back to standalone", async () => {
    const onSubmit = vi.fn().mockResolvedValueOnce({ ok: false, message: "Try again." }).mockResolvedValue(ok);
    const existing = quest(5, { goalId: 1, title: "Relink me", requiredMinutes: 60 });
    render(<QuestSheet open quest={existing} goals={goals} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={onSubmit} onDelete={vi.fn()} />);

    const trigger = screen.getByRole("button", { name: "Goal: Goal 1" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("radiogroup", { name: "Goal" })).toBeNull();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const picker = screen.getByRole("radiogroup", { name: "Goal" });
    expect(within(picker).getAllByRole("radio").map((r) => r.textContent)).toEqual(["StandaloneNot part of a goal", "Goal 1", "Goal 2"]);
    expect(within(picker).getByRole("radio", { name: /Goal 1/ }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(within(picker).getByRole("radio", { name: /Goal 2/ }));
    expect(screen.queryByRole("radiogroup", { name: "Goal" })).toBeNull();
    expect(screen.getByRole("button", { name: "Goal: Goal 2" }).getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Save quest" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ title: "Relink me", goalId: 2, minutes: 60, scheduledFor: TODAY });

    fireEvent.click(screen.getByRole("button", { name: "Goal: Goal 2" }));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Goal" })).getByRole("radio", { name: /Standalone/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save quest" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    expect(onSubmit.mock.calls[1][0].goalId).toBeNull();
  });

  it("offers the goal filter only above eight goals", () => {
    const few = Array.from({ length: 8 }, (_, i) => goal(i + 1));
    const many = Array.from({ length: 9 }, (_, i) => goal(i + 1));
    const { unmount } = render(<QuestSheet open quest={null} goals={few} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Goal: Standalone" }));
    expect(screen.queryByLabelText("Filter goals")).toBeNull();
    unmount();
    render(<QuestSheet open quest={null} goals={many} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Goal: Standalone" }));
    expect(screen.getByLabelText("Filter goals")).toBeTruthy();
  });

  it("keeps the quest's current goal listed even when it is finished", () => {
    const existing = quest(5, { goalId: 3 });
    render(<QuestSheet open quest={existing} goals={goals} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Goal: Goal 3" }));
    const picker = screen.getByRole("radiogroup", { name: "Goal" });
    const finished = within(picker).getByRole("radio", { name: /Goal 3/ });
    expect(finished.getAttribute("aria-checked")).toBe("true");
    expect(within(picker).queryByRole("radio", { name: /Goal 4/ })).toBeNull();
  });

  it("starts in the open goal when creating, and offers Delete quest only when editing", () => {
    const { rerender } = render(<QuestSheet open quest={null} goals={goals} initialGoalId={2} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Goal: Goal 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete quest" })).toBeNull();
    rerender(<QuestSheet open quest={quest(1)} goals={goals} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Delete quest" })).toBeTruthy();
  });

  it("calls onDelete with the quest", () => {
    const onDelete = vi.fn();
    const existing = quest(5);
    render(<QuestSheet open quest={existing} goals={goals} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete quest" }));
    expect(onDelete).toHaveBeenCalledWith(existing);
  });

  it("lets minutes be typed freely and clamps on blur", () => {
    render(<QuestSheet open quest={null} goals={goals} initialGoalId={null} today={TODAY} onClose={vi.fn()} onSubmit={vi.fn()} />);
    const minutes = screen.getByLabelText("Minutes") as HTMLInputElement;
    fireEvent.change(minutes, { target: { value: "" } });
    expect(minutes.value).toBe("");
    fireEvent.change(minutes, { target: { value: "5" } });
    expect(minutes.value).toBe("5");
    fireEvent.blur(minutes);
    expect(minutes.value).toBe("15");
    fireEvent.change(minutes, { target: { value: "999" } });
    fireEvent.blur(minutes);
    expect(minutes.value).toBe("240");
    fireEvent.click(screen.getByRole("radio", { name: "90" }));
    expect(minutes.value).toBe("90");
  });

  it("uses date chips and reports a failure without closing", async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: "That date is in the past." });
    const onClose = vi.fn();
    render(<QuestSheet open quest={null} goals={goals} initialGoalId={null} today={TODAY} onClose={onClose} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Flashcards" } });
    fireEvent.click(screen.getByRole("radio", { name: "Tomorrow" }));
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("2026-12-21");
    fireEvent.click(screen.getByRole("button", { name: "Add quest" }));
    expect((await screen.findByRole("alert")).textContent).toContain("That date is in the past.");
    expect(onClose).not.toHaveBeenCalled();
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ title: "Flashcards", scheduledFor: "2026-12-21", minutes: 45, difficulty: "NORMAL" });
  });
});

describe("DeleteSheet", () => {
  it("states exact numbers and defaults to keeping goal quests", async () => {
    const onConfirm = vi.fn().mockResolvedValue(ok);
    const onClose = vi.fn();
    const goals = [goal(1, [quest(1, { goalId: 1 }), quest(2, { goalId: 1 }), quest(3, { goalId: 1 })]), goal(2, [quest(4, { goalId: 2 }), quest(5, { goalId: 2 })])];
    const own = [quest(10), quest(11), quest(12), quest(13), quest(14)];
    render(<DeleteSheet open goals={goals} quests={own} onClose={onClose} onConfirm={onConfirm} />);

    expect(screen.getByRole("heading", { name: "Delete 2 goals and 5 quests?" })).toBeTruthy();
    expect(screen.getByText("Goal 1")).toBeTruthy();
    expect(screen.getByText("Goal 2")).toBeTruthy();
    expect(screen.getByText("Quest 10")).toBeTruthy();
    expect(screen.queryByText("Quest 11")).toBeNull();
    expect(screen.getByText("and 4 more")).toBeTruthy();
    expect(screen.getByText(/cannot be undone/i)).toBeTruthy();

    const keep = screen.getByRole("radio", { name: "Keep their 5 quests as standalone" }) as HTMLInputElement;
    const drop = screen.getByRole("radio", { name: "Delete their 5 quests too" }) as HTMLInputElement;
    expect(keep.checked).toBe(true);
    expect(screen.getByRole("button", { name: "Delete 7 items" })).toBeTruthy();

    fireEvent.click(drop);
    expect(screen.getByRole("heading", { name: "Delete 2 goals and 10 quests?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete 12 items" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("delete"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("asks nothing when every quest inside the goals is selected too", async () => {
    const onConfirm = vi.fn().mockResolvedValue(ok);
    const inside = [quest(1, { goalId: 1 }), quest(2, { goalId: 1 })];
    render(<DeleteSheet open goals={[goal(1, inside)]} quests={inside} onClose={vi.fn()} onConfirm={onConfirm} />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("heading", { name: "Delete 1 goal and 2 quests?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete 3 items" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("keep"));
  });

  it("sends keep when the default is left alone", async () => {
    const onConfirm = vi.fn().mockResolvedValue(ok);
    render(<DeleteSheet open goals={[goal(1, [quest(1, { goalId: 1 }), quest(2, { goalId: 1 })])]} quests={[]} onClose={vi.fn()} onConfirm={onConfirm} />);
    expect(screen.getByRole("heading", { name: "Delete this goal?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete 1 goal" }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("keep"));
  });

  it("uses natural wording for one quest and no radio when goals are empty", () => {
    render(<DeleteSheet open goals={[goal(1)]} quests={[quest(3, { title: "Only one" })]} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Delete 1 goal and 1 quest?" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("shows the failure and stays open", async () => {
    const onClose = vi.fn();
    render(<DeleteSheet open goals={[]} quests={[quest(3)]} onClose={onClose} onConfirm={vi.fn().mockResolvedValue({ ok: false, message: "Network down." })} />);
    expect(screen.getByRole("heading", { name: "Delete this quest?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete 1 quest" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Network down.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves planned items out of the count and says they stay", () => {
    render(
      <DeleteSheet
        open
        goals={[goal(1), goal(2, [], { isPlanned: true })]}
        quests={[quest(3), quest(4, { isPlanned: true }), quest(5, { isPlanned: true })]}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "Delete 1 goal and 1 quest?" })).toBeTruthy();
    expect(screen.getByText("3 belong to a study plan and will stay.")).toBeTruthy();
  });

  it("offers only Close when everything is planned", () => {
    const onClose = vi.fn();
    render(<DeleteSheet open goals={[goal(2, [], { isPlanned: true })]} quests={[quest(4, { isPlanned: true })]} onClose={onClose} onConfirm={vi.fn()} />);
    expect(screen.getByText("2 belong to a study plan and will stay.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("MoveSheet", () => {
  it("moves at once when a goal is tapped, skipping planned and finished goals", async () => {
    const onMove = vi.fn().mockResolvedValue({ ok: true, value: { goals: 0, quests: 4, skipped: { goalIds: [], questIds: [] } } });
    const onClose = vi.fn();
    const goals = [goal(1), goal(2, [], { status: "COMPLETED" }), goal(3, [], { isPlanned: true })];
    render(<MoveSheet open count={4} goals={goals} onClose={onClose} onMove={onMove} />);
    expect(screen.getByRole("heading", { name: "Move 4 quests to" })).toBeTruthy();
    expect(screen.queryByText("Goal 2")).toBeNull();
    expect(screen.queryByText("Goal 3")).toBeNull();
    expect(screen.queryByLabelText("Filter goals")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Goal 1/ }));
    await waitFor(() => expect(onMove).toHaveBeenCalledWith(1));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("shows the error on the row that failed and filters long lists", async () => {
    const onMove = vi.fn().mockResolvedValue({ ok: false, message: "Could not move." });
    const goals = Array.from({ length: 10 }, (_, i) => goal(i + 1));
    render(<MoveSheet open count={1} goals={goals} onClose={vi.fn()} onMove={onMove} />);
    expect(screen.getByRole("heading", { name: "Move 1 quest to" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter goals"), { target: { value: "goal 10" } });
    expect(screen.queryByText("Goal 1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Goal 10/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not move.");
    fireEvent.change(screen.getByLabelText("Filter goals"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Standalone/ }));
    await waitFor(() => expect(onMove).toHaveBeenLastCalledWith(null));
  });
});

describe("SelectionBar", () => {
  function bar(over: Partial<SelectionBarProps> = {}) {
    const props: SelectionBarProps = {
      goalCount: 0,
      questCount: 0,
      openGoalTitle: null,
      allSelected: false,
      onSelect: vi.fn(),
      onClear: vi.fn(),
      onMove: vi.fn(),
      onDelete: vi.fn(),
      onDone: vi.fn(),
      ...over,
    };
    render(<SelectionBar {...props} />);
    return props;
  }

  it("renders on document.body, outside the board's own stacking context", () => {
    const { container } = render(
      <div data-testid="board-root">
        <SelectionBar goalCount={1} questCount={0} openGoalTitle={null} allSelected={false} onSelect={vi.fn()} onClear={vi.fn()} onMove={vi.fn()} onDelete={vi.fn()} onDone={vi.fn()} />
      </div>,
    );
    const toolbar = screen.getByRole("toolbar");
    expect(container.contains(toolbar)).toBe(false);
    expect(toolbar.parentElement).toBe(document.body);
  });

  it("is a toolbar with a live count", () => {
    bar({ goalCount: 2, questCount: 5 });
    expect(screen.getByRole("toolbar")).toBeTruthy();
    const count = screen.getByText("2 goals, 5 quests");
    expect(count.getAttribute("aria-live")).toBe("polite");
  });

  it("offers scopes, swapping Select all for Clear and showing the open goal's scope only when there is one", () => {
    const props = bar({ openGoalTitle: "Physics" });
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    fireEvent.click(screen.getByRole("button", { name: "All goals" }));
    fireEvent.click(screen.getByRole("button", { name: "This goal's quests" }));
    fireEvent.click(screen.getByRole("button", { name: "Standalone" }));
    fireEvent.click(screen.getByRole("button", { name: "Finished" }));
    expect((props.onSelect as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(["everything", "goals", "goal", "standalone", "finished"]);
  });

  it("shows Clear when everything is selected and hides the goal scope without an open goal", () => {
    const props = bar({ allSelected: true, goalCount: 1, questCount: 1 });
    expect(screen.queryByRole("button", { name: "Select all" })).toBeNull();
    expect(screen.queryByRole("button", { name: "This goal's quests" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(props.onClear).toHaveBeenCalled();
  });

  it("disables Move and Delete when nothing is selected", () => {
    bar();
    expect(screen.getByText("Nothing selected")).toBeTruthy();
    const move = screen.getByRole("button", { name: "Move" }) as HTMLButtonElement;
    expect(move.disabled).toBe(true);
    expect(move.title).toMatch(/at least one quest/i);
    expect(document.getElementById(move.getAttribute("aria-describedby") ?? "")?.textContent).toMatch(/at least one quest/i);
    expect((screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables Move while any goal is selected, with the reason", () => {
    bar({ goalCount: 1, questCount: 3 });
    const move = screen.getByRole("button", { name: "Move" }) as HTMLButtonElement;
    expect(move.disabled).toBe(true);
    expect(move.title).toMatch(/goals cannot be moved/i);
    expect((screen.getByRole("button", { name: "Delete 4" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("enables Move for quests only and fires Move, Delete and Done", () => {
    const props = bar({ questCount: 2 });
    const move = screen.getByRole("button", { name: "Move" }) as HTMLButtonElement;
    expect(move.disabled).toBe(false);
    expect(move.getAttribute("aria-describedby")).toBeNull();
    fireEvent.click(move);
    fireEvent.click(screen.getByRole("button", { name: "Delete 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(props.onMove).toHaveBeenCalled();
    expect(props.onDelete).toHaveBeenCalled();
    expect(props.onDone).toHaveBeenCalled();
  });
});
