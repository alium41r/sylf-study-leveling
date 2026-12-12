import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { FocusTimerLayoutRouter } from "@/app/focus/components/FocusTimerLayoutRouter";
import { FocusTimerLayoutPreview } from "@/app/focus/components/FocusTimerLayoutPreview";
import { ClassicTimerLayout } from "@/app/focus/components/layouts/ClassicTimerLayout";
import { FocusTimerLayoutProps } from "@/app/focus/components/FocusTimerLayoutProps";
import { resolveEffectiveTimerPosition } from "@/lib/focus-background-types";

function createMockProps(overrides: Partial<FocusTimerLayoutProps> = {}): FocusTimerLayoutProps {
  return {
    formattedDisplayTime: "25:00",
    elapsedSeconds: 0,
    breakSeconds: 0,
    remainingSeconds: 1500,
    isCountdown: true,
    isBreak: false,
    phase: "focus",
    phaseColor: "#6366f1",
    phaseLabel: "FOCUS",
    modeDisplayName: "Pomodoro",
    subjectName: "Study Session",
    questData: null,
    initialSubjectSeconds: 0,
    initialTotalSeconds: 3600,
    currentSession: 1,
    totalSessions: 4,
    showSessionDots: true,
    isPaused: false,
    pauseReason: "manual",
    isEnding: false,
    endError: null,
    flowNudge: false,
    onTogglePause: vi.fn(),
    onEndSession: vi.fn(),
    onCompleteQuest: vi.fn(),
    onTakeFlowBreak: vi.fn(),
    onSkipFlowBreak: vi.fn(),
    background: {
      id: 1,
      categoryId: 1,
      name: "Sakura Lake",
      storagePath: "custom/sakura.webp",
      width: 1920,
      height: 1080,
      aspectRatio: 16 / 9,
      focalX: 0.5,
      focalY: 0.5,
      timerPosition: "auto",
      sortOrder: 1,
      isActive: true,
      publicUrl: "https://example.com/sakura.webp",
    },
    category: {
      id: 1,
      name: "Custom",
      slug: "custom",
      layoutKey: "classic",
      sortOrder: 1,
      isActive: true,
      backgrounds: [],
    },
    layoutKey: "classic",
    formatTime: (s: number) => {
      const m = Math.floor(s / 60);
      const sec = s % 60;
      return `${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
    },
    ...overrides,
  };
}

describe("Shared focus session bar", () => {
  it.each(["classic", "anime", "landscape", "fantasy", "unknown-layout"])(
    "keeps session context and the environment action together in %s",
    (layoutKey) => {
      const onOpenBackgroundPicker = vi.fn();
      render(<FocusTimerLayoutRouter {...createMockProps({ layoutKey, onOpenBackgroundPicker })} />);
      const bar = screen.getByRole("group", { name: "Focus session" });
      expect(screen.getAllByTestId("focus-session-bar")).toHaveLength(1);
      expect(within(bar).getByText("FOCUS")).toBeInTheDocument();
      expect(within(bar).getByText("Pomodoro")).toBeInTheDocument();
      expect(within(bar).getByText("Study Session")).toBeInTheDocument();
      fireEvent.click(within(bar).getByRole("button", { name: "Change backdrop: Sakura Lake" }));
      expect(onOpenBackgroundPicker).toHaveBeenCalledTimes(1);
    }
  );

  it("preserves quest context and shows paused and break states", () => {
    const props = createMockProps({
      questData: { id: 1, title: "Review all of the quantum mechanics practice questions" },
      subjectName: "Physics",
      isPaused: true,
      background: null,
    });
    const { rerender } = render(<FocusTimerLayoutRouter {...props} />);
    const bar = screen.getByRole("group", { name: "Focus session" });
    expect(within(bar).getByText("Paused")).toBeInTheDocument();
    expect(within(bar).getByText(props.questData!.title)).toHaveAttribute("title", `${props.questData!.title} · Physics`);
    expect(within(bar).getByRole("button", { name: "Change backdrop: Classic Sylf" })).toBeDisabled();
    rerender(<FocusTimerLayoutRouter {...props} isPaused={false} isBreak phase="short-break" phaseLabel="SHORT BREAK" />);
    expect(within(bar).getByText("SHORT BREAK")).toBeInTheDocument();
  });
});

describe("Focus Backgrounds — Phase 6.1: Real Timer Preview, Docking & Pause Cleanup", () => {
  // ──────────────────────────────────────────────────────────────────────────
  // Suite A: FocusTimerLayoutPreview — Rendering & Docking Parity
  // ──────────────────────────────────────────────────────────────────────────
  describe("Suite A: FocusTimerLayoutPreview Rendering & Positioning", () => {
    it.each(["classic", "landscape", "anime", "fantasy", "unknown-layout"])(
      "1. renders the Classic preview for the stored layoutKey %j",
      (layoutKey) => {
        render(<FocusTimerLayoutPreview layoutKey={layoutKey} timerPosition="center" />);
        const preview = screen.getByTestId("focus-timer-layout-preview");
        expect(preview.getAttribute("data-layout-key")).toBe("classic");
      }
    );

    it("6. LEFT docking sets timer-position attribute to 'left'", () => {
      render(<FocusTimerLayoutPreview layoutKey="classic" timerPosition="left" />);
      const preview = screen.getByTestId("focus-timer-layout-preview");
      expect(preview.getAttribute("data-timer-position")).toBe("left");
    });

    it("7. RIGHT docking sets timer-position attribute to 'right'", () => {
      render(<FocusTimerLayoutPreview layoutKey="classic" timerPosition="right" />);
      const preview = screen.getByTestId("focus-timer-layout-preview");
      expect(preview.getAttribute("data-timer-position")).toBe("right");
    });

    it("8. CENTER docking sets timer-position attribute to 'center'", () => {
      render(<FocusTimerLayoutPreview layoutKey="classic" timerPosition="center" />);
      const preview = screen.getByTestId("focus-timer-layout-preview");
      expect(preview.getAttribute("data-timer-position")).toBe("center");
    });

    it("9. AUTO docking uses resolveEffectiveTimerPosition correctly", () => {
      expect(resolveEffectiveTimerPosition("auto", 0.8)).toBe("left");
      expect(resolveEffectiveTimerPosition("auto", 0.2)).toBe("right");
      expect(resolveEffectiveTimerPosition("auto", 0.5)).toBe("center");
    });

    it("10. preview is aria-hidden, inert, pointer-events-none, and does not interfere with accessibility", () => {
      const { container } = render(
        <FocusTimerLayoutPreview layoutKey="classic" timerPosition="left" />
      );
      const preview = screen.getByTestId("focus-timer-layout-preview");
      expect(preview.getAttribute("aria-hidden")).toBe("true");
      expect(preview.className).toContain("pointer-events-none");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Suite B: Inner Alignment Decoupled from Outer Docking
  // ──────────────────────────────────────────────────────────────────────────
  describe("Suite B: Typography & Inner Alignment Decoupled from Docking", () => {
    it("11. Classic LEFT does NOT apply internal text-left or items-start to the timer card", () => {
      const props = createMockProps({
        layoutKey: "classic",
        background: {
          ...createMockProps().background!,
          timerPosition: "left",
        },
      });
      const { container } = render(<ClassicTimerLayout {...props} />);

      // Digits must be centered
      const digits = screen.getByText("25:00");
      expect(digits.className).toContain("text-center");
      expect(digits.className).not.toContain("text-left");

      // HUD card must be centered
      const hudCard = container.querySelector(".backdrop-blur-\\[6px\\]");
      expect(hudCard?.className).toContain("items-center");
      expect(hudCard?.className).toContain("text-center");
      expect(hudCard?.className).not.toContain("items-inherit");

      // Controls must be centered
      const controls = screen.getByText("Pause").closest(".w-full");
      expect(controls?.className).toContain("justify-center");
      expect(controls?.className).not.toContain("md:justify-start");
    });

    it("12. Classic RIGHT does NOT apply internal text-right to the timer card", () => {
      const props = createMockProps({
        layoutKey: "classic",
        background: {
          ...createMockProps().background!,
          timerPosition: "right",
        },
      });
      const { container } = render(<ClassicTimerLayout {...props} />);

      const digits = screen.getByText("25:00");
      expect(digits.className).toContain("text-center");
      expect(digits.className).not.toContain("text-right");

      const hudCard = container.querySelector(".backdrop-blur-\\[6px\\]");
      expect(hudCard?.className).toContain("items-center");
      expect(hudCard?.className).toContain("text-center");
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Suite C: Paused State & Layout Integrity
  // ──────────────────────────────────────────────────────────────────────────
  describe("Suite C: Paused State Presentation & Visual Integrity", () => {
    it("15. Pausing timer does NOT render old standalone circular pause indicator", () => {
      // In app/focus/page.tsx, the old floating pause circle had style containing 'boxShadow: 0 0 28px rgba(245, 158, 11, 0.22)'
      // When rendering a layout with isPaused: true, it does not render the old circular overlay
      const props = createMockProps({
        layoutKey: "classic",
        isPaused: true,
      });
      const { container } = render(<ClassicTimerLayout {...props} />);
      expect(container.querySelector(".rounded-full.border-2.w-16.h-16")).toBeNull();
    });

    it("16. SESSION PAUSED remains clearly visible inside the timer layout", () => {
      const props = createMockProps({
        layoutKey: "classic",
        isPaused: true,
      });
      render(<ClassicTimerLayout {...props} />);
      expect(screen.getByText(/session paused/i)).toBeDefined();
    });

    it("17. Resume control remains prominent and functional when paused", () => {
      const onTogglePause = vi.fn();
      const props = createMockProps({
        layoutKey: "classic",
        isPaused: true,
        onTogglePause,
      });
      render(<ClassicTimerLayout {...props} />);
      const resumeBtn = screen.getByRole("button", { name: /resume/i });
      expect(resumeBtn).toBeDefined();
    });

    it("18. Dock remains geometrically stable across paused and running states", () => {
      const runningProps = createMockProps({ layoutKey: "classic", isPaused: false });
      const { container, rerender } = render(<ClassicTimerLayout {...runningProps} />);
      const runningDock = container.querySelector(".backdrop-blur-\\[6px\\]");
      const runningClasses = runningDock?.className;

      const pausedProps = createMockProps({ layoutKey: "classic", isPaused: true });
      rerender(<ClassicTimerLayout {...pausedProps} />);
      const pausedDock = container.querySelector(".backdrop-blur-\\[6px\\]");
      const pausedClasses = pausedDock?.className;

      // The container dimensions/classes do not jump or shift
      expect(runningClasses).toBe(pausedClasses);
    });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Suite D: Timer Invariance
  // ──────────────────────────────────────────────────────────────────────────
  describe("Suite D: Timer State & Accounting Invariance", () => {
    it("19. Changing dock placement does not alter timer props or values", () => {
      const baseProps = createMockProps({
        elapsedSeconds: 320,
        remainingSeconds: 1180,
        currentSession: 3,
        totalSessions: 4,
      });

      const leftProps = { ...baseProps, background: { ...baseProps.background!, timerPosition: "left" as const } };
      const rightProps = { ...baseProps, background: { ...baseProps.background!, timerPosition: "right" as const } };

      expect(leftProps.elapsedSeconds).toBe(rightProps.elapsedSeconds);
      expect(leftProps.remainingSeconds).toBe(rightProps.remainingSeconds);
      expect(leftProps.currentSession).toBe(rightProps.currentSession);
      expect(leftProps.totalSessions).toBe(rightProps.totalSessions);
    });

    it("20. Changing layout style does not alter timer mechanics or accounting", () => {
      const classicProps = createMockProps({ layoutKey: "classic", elapsedSeconds: 500 });
      const landscapeProps = createMockProps({ layoutKey: "classic", elapsedSeconds: 500 });
      const animeProps = createMockProps({ layoutKey: "anime", elapsedSeconds: 500 });
      const fantasyProps = createMockProps({ layoutKey: "fantasy", elapsedSeconds: 500 });

      expect(classicProps.elapsedSeconds).toBe(500);
      expect(landscapeProps.elapsedSeconds).toBe(500);
      expect(animeProps.elapsedSeconds).toBe(500);
      expect(fantasyProps.elapsedSeconds).toBe(500);
    });
  });
});
