import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import StudioPlannerWorkspace from "@/app/components/planner/studio/StudioPlannerWorkspace";
import type { WebStudio } from "@/app/components/planner/studio/useWebStudio";
import type { StudioState } from "@/lib/planner/studio-client";
import { prepareStructuredPlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";
import {
  DEFAULT_SETTINGS,
  compileStudyPath,
  defaultEnergy,
  diffPlans,
  emptyWorkModel,
  normalizeSyllabus,
  parseTopicList,
  signals,
  syllabusCoverage,
  type PlanningSnapshot,
  type WorkModel,
} from "@/lib/planner/kernel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => <button type="button">Immersive</button>,
}));
vi.mock("@/app/components/super-simple", () => ({
  useSuperSimple: () => ({ simple: false }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function makeSnapshot(overrides: Partial<PlanningSnapshot> = {}): PlanningSnapshot {
  return {
    today: "2026-12-27",
    nowMinute: 540,
    timezone: "UTC",
    days: Array.from({ length: 14 }, (_, i) => ({
      date: `2026-12-${String(27 + i).padStart(2, "0")}`.replace(
        /2026-12-(3[2-9]|4\d)/,
        (_, d) => `2027-01-${String(Number(d) - 31).padStart(2, "0")}`
      ),
      weekday: (i + 0) % 7,
      rest: false,
      windows: [[480, 1320]],
      busy: [],
      allDay: [],
      otherWork: 0,
    })),
    subjects: [],
    topics: [],
    calibration: {
      factors: {},
      energy: defaultEnergy(),
      capacity: 120,
      samples: 0,
    },
    settings: DEFAULT_SETTINGS,
    studiedToday: 0,
    ...overrides,
  };
}

function makeStudio(overrides: Partial<WebStudio> = {}, stateOverrides: Partial<StudioState> = {}): WebStudio {
  const snapshot = makeSnapshot();
  const state: StudioState = {
    readiness: { enabled: true, ai: true, reason: null, model: "deepseek-flash" },
    version: 1,
    settings: DEFAULT_SETTINGS,
    snapshot,
    model: emptyWorkModel(),
    blocks: [],
    plan: {
      blocks: [],
      days: [],
      weekBudgets: [],
      reasons: {},
      shortages: [],
      risks: [],
      unplaced: [],
      health: {
        plannedMinutes: 0,
        capacityMinutes: 1200,
        sustainableMinutes: 900,
        atRisk: [],
        nextExam: null,
      },
      quality: 100,
      critics: [],
    },
    proposal: null,
    signals: [],
    history: [],
    lockedGoals: [],
    facts: { commitments: 0, quests: 0, sessions: 0, calendarComplete: true },
    calibrationNotes: {},
    repaired: null,
    ...stateOverrides,
  };

  return {
    state,
    loading: false,
    error: null,
    setError: vi.fn(),
    notice: null,
    dismissNotice: vi.fn(),
    busy: null,
    activity: null,
    preview: null,
    view: { blocks: state.blocks, source: "plan" },
    open: vi.fn(async () => {}),
    command: vi.fn(async () => null),
    addGoal: vi.fn(async () => null),
    answer: vi.fn(async () => null),
    recheck: vi.fn(async () => null),
    ask: vi.fn(async () => null),
    cancelRun: vi.fn(),
    dismissActivity: vi.fn(),
    accept: vi.fn(async () => {}),
    discard: vi.fn(async () => {}),
    undo: vi.fn(async () => {}),
    direct: vi.fn(async () => true),
    previewMove: vi.fn(() => null),
    commitMove: vi.fn(async () => true),
    previewWhatIf: vi.fn(() => null),
    keepWhatIf: vi.fn(async () => {}),
    clearPreview: vi.fn(),
    editSyllabus: vi.fn(async () => true),
    feedback: vi.fn(async () => {}),
    saveSettings: vi.fn(async () => {}),
    explainSentence: vi.fn(async () => null),
    ...overrides,
  };
}

describe("Web Planning Studio UI", () => {
  it("submits directly on Make plan without any spend or authorization modal", () => {
    const studio = makeStudio();
    render(<StudioPlannerWorkspace studio={studio} embedded />);

    const titleInput = screen.getByLabelText("Subject or exam");
    fireEvent.change(titleInput, { target: { value: "A-Level Physics Paper 2" } });
    fireEvent.click(screen.getByRole("button", { name: /Make plan/i }));

    expect(studio.addGoal).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "A-Level Physics Paper 2",
        preset: "auto",
      })
    );
    expect(screen.queryByText(/Maximum AI spend/i)).toBeNull();
    expect(screen.queryByText(/Authorize & begin/i)).toBeNull();
    expect(screen.queryByText("Immersive")).toBeNull();
  });

  it("supports ported Studio kernel improvements: topic ranges, nested bullets, strong-topic handling, coverage, and wellness recovery", () => {
    // 1. Expanded range nouns + nested bullets
    expect(parseTopicList("units 1-4").map((u) => u.title)).toEqual([
      "Unit 1",
      "Unit 2",
      "Unit 3",
      "Unit 4",
    ]);
    const nested = parseTopicList("Kinematics\n  - Velocity-time graphs\n  - Projectile motion\nDynamics\n  - Newton's laws");
    expect(nested).toEqual([
      { title: "Kinematics", points: ["Velocity-time graphs", "Projectile motion"] },
      { title: "Dynamics", points: ["Newton's laws"] },
    ]);

    // 2. Strong topics in course preset become short retrieval reviews instead of full re-learning
    const snapshot = makeSnapshot();
    const syllabus = normalizeSyllabus({
      source: "student",
      name: "Physics",
      units: [
        { title: "Kinematics", points: ["SUVAT"], confidence: "strong" },
        { title: "Electromagnetism", points: ["Faraday's law"], confidence: "weak" },
      ],
    });
    const baseModel: WorkModel = {
      ...emptyWorkModel(),
      goals: [
        {
          key: "g1",
          ref: null,
          title: "Physics Course",
          type: "general",
          preset: "course",
          due: "2027-01-10",
          priority: 2,
          subject: null,
          status: "active",
          draft: false,
          source: "student",
          syllabus,
        },
      ],
    };
    const { model: compiled } = compileStudyPath(baseModel, "g1", snapshot);
    const strongItem = compiled.items.find((i) => i.details?.units.includes("u1") && i.details.role === "learn");
    expect(strongItem?.kind).toBe("review");
    expect(strongItem?.method).toBe("retrieval");
    expect(strongItem?.est[0]).toBeLessThanOrEqual(30);

    // 3. Honest syllabusCoverage projection
    const goal = compiled.goals[0];
    const cov = syllabusCoverage(goal, compiled, []);
    expect(cov).toHaveLength(2);
    expect(cov.every((c) => c.status === "unscheduled")).toBe(true);

    // 4. Wellness burnout recovery signal with 1-tap WhatIf
    const tiredSnap = makeSnapshot({ wellness: { burnoutRisk: true, struggling: false } });
    const sigs = signals(
      tiredSnap,
      compiled,
      {
        blocks: [],
        days: [],
        weekBudgets: [],
        reasons: {},
        shortages: [],
        risks: [],
        unplaced: [],
        demand: [],
        kept: [],
        stats: { items: 0, placed: 0, ms: 0, iterations: 0 },
        health: {
          plannedMinutes: 0,
          capacityMinutes: 1200,
          sustainableMinutes: 900,
          atRisk: [],
          nextExam: null,
        },
      },
      {},
      []
    );
    const recovery = sigs.find((x) => x.kind === "recovery");
    expect(recovery).toBeDefined();
    expect(recovery?.actions.some((a) => a.kind === "whatif" && a.whatIf?.dailyCap)).toBe(true);
  });

  it("opens Sylf CustomDatePicker from Deadline and uses AloftSelect dropdowns (no native select)", () => {
    const studio = makeStudio();
    const { container } = render(<StudioPlannerWorkspace studio={studio} embedded />);

    // No native <select> elements anywhere in the composer
    expect(container.querySelectorAll("select")).toHaveLength(0);

    // Clicking Deadline opens the CustomDatePicker calendar popover
    const deadlineBtn = screen.getByRole("button", { name: /Deadline/i });
    fireEvent.click(deadlineBtn);
    expect(screen.getByRole("button", { name: "+1 Wk" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "+1 Wk" }));

    // AloftSelect opens a custom listbox for Kind of plan
    const kindTrigger = screen.getByRole("button", { name: "Kind of plan" });
    fireEvent.click(kindTrigger);
    const listbox = screen.getByRole("listbox", { name: "Kind of plan" });
    expect(listbox).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: /Exam/i }));

    // Submit includes chosen preset and deadline
    fireEvent.change(screen.getByLabelText("Subject or exam"), {
      target: { value: "Further Maths Paper 4" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Make plan/i }));

    expect(studio.addGoal).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Further Maths Paper 4",
        preset: "exam",
        due: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      })
    );
  });

  it("lets + New switch back to composer even when a proposal is active, and hides removed clutter", () => {
    const snapshot = makeSnapshot();
    const syllabus = normalizeSyllabus({
      source: "model",
      name: "Further Maths",
      units: [
        { title: "Momentum and impulse", points: ["Impulse-momentum"], confidence: null },
        { title: "Circular motion", points: ["Centripetal force"], confidence: null },
      ],
    });
    const baseModel: WorkModel = {
      ...emptyWorkModel(),
      goals: [
        {
          key: "g-fm",
          ref: null,
          title: "further maths",
          type: "exam",
          preset: "exam",
          due: "2027-01-24",
          priority: 2,
          subject: null,
          status: "active",
          draft: false,
          source: "student",
          syllabus,
        },
      ],
    };
    const { model: compiled } = compileStudyPath(baseModel, "g-fm", snapshot);
    const proposedBlocks = [
      {
        id: "blk-1",
        item: compiled.items[0].key,
        date: "2026-12-28",
        start: 505,
        end: 565,
        pinned: false,
        state: "proposed" as const,
        questId: null,
      },
    ];
    const proposal = {
      id: "prop-1",
      state: "open",
      workflow: "add_goal",
      source: "MODEL",
      baseVersion: 1,
      createdAt: "2026-12-27T10:00:00Z",
      summary: "14 sessions added",
      interpretation: null,
      strategy: "7 topics revised in order",
      notes: [],
      model: compiled,
      result: {
        blocks: proposedBlocks,
        days: [],
        weekBudgets: [],
        reasons: {},
        shortages: [],
        risks: [],
        unplaced: [],
        health: {
          plannedMinutes: 60,
          capacityMinutes: 1200,
          sustainableMinutes: 900,
          atRisk: [],
          nextExam: null,
          quality: 100,
        },
      },
      diff: diffPlans(
        { blocks: [], model: emptyWorkModel() },
        { blocks: proposedBlocks, model: compiled },
        snapshot.today
      ),
      verification: {
        pass: true,
        quality: 100,
        checks: 146,
        failures: 0,
        critics: [],
      },
    };

    const studio = makeStudio(
      {},
      {
        model: compiled,
        proposal,
        signals: [
          {
            kind: "recovery",
            severity: 2,
            title: "Recovery pace recommended",
            detail: "Your HP has taken a hit recently.",
            goal: null,
            date: null,
            actions: [],
          },
        ],
      }
    );

    render(<StudioPlannerWorkspace studio={studio} embedded initialPlanKey="g-fm" />);

    // Removed clutter must not appear
    expect(screen.queryByPlaceholderText(/Tell the planner/i)).toBeNull();
    expect(screen.queryByText(/checks passed/i)).toBeNull();
    expect(screen.queryByText(/quality 100/i)).toBeNull();
    expect(screen.queryByText(/How this was planned/i)).toBeNull();
    expect(screen.queryByText(/Recovery pace recommended/i)).toBeNull();
    expect(screen.queryByText(/Sylf AI/i)).toBeNull();

    // Compact proposal bar is visible and "+ New" returns cleanly to the Study plan composer
    expect(screen.getByRole("button", { name: /Accept/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /New/i }));
    expect(screen.getByLabelText("Subject or exam")).toBeTruthy();
  });

  it("renders Aloft controls in Planning settings without native select elements", () => {
    const studio = makeStudio();
    const { container } = render(<StudioPlannerWorkspace studio={studio} embedded />);

    fireEvent.click(screen.getByRole("button", { name: "Planning settings" }));

    const dialog = screen.getByRole("dialog", { name: "Planning settings" });
    expect(dialog).toBeTruthy();
    expect(container.querySelectorAll("select")).toHaveLength(0);
    expect(screen.getByRole("radiogroup", { name: "Autonomy" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Study day starts" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Study day ends" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Days only" })).toBeTruthy();
  });

  it("auto-fills composer fields from a Sylvie chat handoff and triggers plan generation once", () => {
    vi.useFakeTimers();
    try {
      const studio = makeStudio();
      const handoff = prepareStructuredPlannerHandoff(
        {
          title: "CIE A-Level Maths — first 3 chapters",
          preset: "course",
          due: "2027-01-20",
          minutesPerDay: 90,
          topics: "First 3 chapters",
          weak: "Functions",
          level: "CAIE A-Level 9709",
          notes: "Cover only chapters 1 to 3.",
        },
        { id: "sylvie-chat-auto-1", autoGenerate: true },
      );

      render(<StudioPlannerWorkspace studio={studio} embedded handoff={handoff} />);

      // Composer fields are visibly populated right away
      expect((screen.getByLabelText("Subject or exam") as HTMLInputElement).value).toBe(
        "CIE A-Level Maths — first 3 chapters",
      );
      expect((screen.getByLabelText("Details (optional)") as HTMLTextAreaElement).value).toBe(
        "Cover only chapters 1 to 3.",
      );
      expect(studio.addGoal).not.toHaveBeenCalled();

      // After the brief beat, plan generation triggers automatically once with all structured fields
      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(studio.addGoal).toHaveBeenCalledTimes(1);
      expect(studio.addGoal).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "CIE A-Level Maths — first 3 chapters",
          preset: "course",
          due: "2027-01-20",
          minutesPerDay: 90,
          topics: "First 3 chapters",
          weak: "Functions",
          level: "CAIE A-Level 9709",
          notes: "Cover only chapters 1 to 3.",
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
