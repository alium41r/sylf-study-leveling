import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StandalonePane } from "@/app/goals/board/StandalonePane";
import { QuestList } from "@/app/goals/board/QuestList";
import { QuestRow } from "@/app/goals/board/QuestRow";
import { QuickAdd } from "@/app/goals/board/QuickAdd";
import { QUEST_DRAG_TYPE, type BoardQuest, type Selection } from "@/app/goals/board/types";

vi.mock("@/app/goals/board/model", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/goals/board/model")>()),
  formatMinutes: (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`),
  questDueLabel: (d: string) => (d === "2026-12-20" ? "Today" : "3 days late"),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

let nextId = 1;
const quest = (over: Partial<BoardQuest> = {}): BoardQuest => ({
  id: nextId++, goalId: null, title: `Quest ${nextId}`, description: null, status: "PENDING", difficulty: "NORMAL",
  requiredMinutes: 45, elapsedSeconds: 0, scheduledFor: "2026-12-20", xpReward: 30, sylphReward: 0, createdAt: "", completedAt: null,
  subject: null, isPlanned: false, ...over,
});

const none: Selection = { goalIds: new Set(), questIds: new Set() };
const base = () => ({
  today: "2026-12-20", busyQuestIds: new Set<number>(), selecting: false, selection: none,
  onComplete: vi.fn(), onEditQuest: vi.fn(), onToggleGoal: vi.fn(), onToggleQuest: vi.fn(),
});

describe("QuestRow", () => {
  it("completes through the ring and edits through the title", () => {
    const props = base();
    const q = quest({ title: "Read chapter" });
    render(<ul><QuestRow quest={q} {...props} /></ul>);
    fireEvent.click(screen.getByRole("button", { name: 'Complete "Read chapter"' }));
    expect(props.onComplete).toHaveBeenCalledWith(q.id);
  });

  it("opens the editor from the middle button", () => {
    const props = base();
    const q = quest({ title: "Essay" });
    render(<ul><QuestRow quest={q} {...props} /></ul>);
    fireEvent.click(screen.getByText("Essay"));
    expect(props.onEditQuest).toHaveBeenCalledWith(q);
  });

  it("links planned quests to the planner and does not edit them", () => {
    const props = base();
    render(<ul><QuestRow quest={quest({ title: "Planned", isPlanned: true })} {...props} /></ul>);
    expect(screen.getByRole("link", { name: /Planned/ }).getAttribute("href")).toBe("/planner");
    expect(screen.getByText("In plan")).toBeTruthy();
    fireEvent.click(screen.getByText("Planned"));
    expect(props.onEditQuest).not.toHaveBeenCalled();
  });

  it("renders finished quests as plain text", () => {
    render(<ul><QuestRow quest={quest({ title: "Old", status: "COMPLETED" })} {...base()} /></ul>);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("is a single checkbox in select mode", () => {
    const props = { ...base(), selecting: true };
    const q = quest({ title: "Pick me" });
    render(<ul><QuestRow quest={q} {...props} /></ul>);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(props.onToggleQuest).toHaveBeenCalledWith(q.id);
  });

  it("drags the whole selection when the row is part of it", () => {
    const a = quest(), b = quest();
    const props = { ...base(), selection: { goalIds: new Set<number>(), questIds: new Set([a.id, b.id]) } };
    const { container } = render(<ul><QuestRow quest={a} draggable {...props} /></ul>);
    const data: Record<string, string> = {};
    fireEvent.dragStart(container.querySelector("li")!, { dataTransfer: { setData: (k: string, v: string) => { data[k] = v; }, effectAllowed: "" } });
    expect(JSON.parse(data[QUEST_DRAG_TYPE])).toEqual([a.id, b.id]);
  });
});

describe("QuestList", () => {
  it("shows the first six then all", () => {
    const quests = Array.from({ length: 9 }, () => quest());
    render(<QuestList quests={quests} {...base()} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: "Show all 9" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(9);
    expect(screen.getByRole("button", { name: "Show less" })).toBeTruthy();
  });

  it("hands focus to the next open quest, then to Done, when a quest is completed", () => {
    const [a, b] = [quest({ title: "First" }), quest({ title: "Second" })];
    const props = base();
    const { rerender } = render(<QuestList quests={[a, b]} {...props} />);
    const complete = (title: string) => {
      const ring = screen.getByRole("button", { name: `Complete "${title}"` });
      ring.focus();
      fireEvent.click(ring);
    };
    complete("First");
    rerender(<QuestList quests={[{ ...a, status: "COMPLETED" }, b]} {...props} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: 'Complete "Second"' }));
    complete("Second");
    rerender(<QuestList quests={[{ ...a, status: "COMPLETED" }, { ...b, status: "COMPLETED" }]} {...props} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /Done \(2\)/ }));
  });

  it("collapses finished quests, and shows every row while selecting", () => {
    const quests = [...Array.from({ length: 8 }, () => quest()), quest({ status: "COMPLETED" })];
    const { rerender } = render(<QuestList quests={quests} {...base()} />);
    const done = screen.getByRole("button", { name: /Done \(1\)/ });
    expect(done.getAttribute("aria-expanded")).toBe("false");
    rerender(<QuestList quests={quests} {...base()} selecting />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(9);
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });
});

describe("QuickAdd", () => {
  const setup = (onAdd: (t: string) => Promise<{ ok: true; value: undefined } | { ok: false; message: string }>) => {
    render(<QuickAdd placeholder="Add" label="Add a quest" onAdd={onAdd} onMore={vi.fn()} />);
    return screen.getByRole("textbox", { name: "Add a quest" }) as HTMLInputElement;
  };

  it("submits with Enter, clears and keeps focus", async () => {
    const onAdd = vi.fn().mockResolvedValue({ ok: true, value: undefined });
    const input = setup(onAdd);
    input.focus();
    fireEvent.change(input, { target: { value: "  Read  " } });
    fireEvent.submit(input.form!);
    expect(onAdd).toHaveBeenCalledWith("Read");
    expect(input.value).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("restores the text and shows the message on failure", async () => {
    const input = setup(vi.fn().mockResolvedValue({ ok: false, message: "No connection" }));
    fireEvent.change(input, { target: { value: "Read" } });
    fireEvent.submit(input.form!);
    await waitFor(() => expect(input.value).toBe("Read"));
    expect(screen.getByRole("status").textContent).toBe("No connection");
  });

  it("shows the reason instead of the form when disabled", () => {
    render(<QuickAdd placeholder="" label="x" disabledReason="Planner owns this goal" onAdd={vi.fn()} onMore={vi.fn()} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Planner owns this goal")).toBeTruthy();
  });
});

describe("StandalonePane", () => {
  it("shows the empty copy and the open count", () => {
    render(<StandalonePane {...base()} quests={[]} weekly={null} onQuickAdd={vi.fn()} onNewQuest={vi.fn()} onDropQuests={vi.fn()} />);
    expect(screen.getByText("Quests that don't belong to a goal live here.")).toBeTruthy();
    expect(document.getElementById("standalone")).toBeTruthy();
  });

  it("unlinks dropped quests but ignores ones already standalone", () => {
    const here = quest();
    const onDropQuests = vi.fn();
    render(<StandalonePane {...base()} quests={[here]} weekly={null} onQuickAdd={vi.fn()} onNewQuest={vi.fn()} onDropQuests={onDropQuests} />);
    const pane = document.getElementById("standalone")!;
    const payload = JSON.stringify([here.id, 9999]);
    fireEvent.drop(pane, { dataTransfer: { types: [QUEST_DRAG_TYPE], getData: () => payload } });
    expect(onDropQuests).toHaveBeenCalledWith([9999]);
    expect(within(pane).getAllByRole("listitem")).toHaveLength(1);
  });
});
