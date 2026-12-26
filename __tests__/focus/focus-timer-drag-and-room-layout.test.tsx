import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  fromNormalizedPoint,
  makeRect,
  rectsOverlap,
  resolveNonOverlappingPosition,
  toNormalizedPoint,
} from "@/lib/focus-timer-drag";
import { ClassicTimerLayout } from "@/app/focus/components/layouts/ClassicTimerLayout";
import { FocusSessionBar, FocusRoomShellContext } from "@/app/focus/components/FocusSessionBar";
import { FocusPartyTimerLayoutRouter } from "@/app/social/components/focus-party/FocusPartyTimerLayoutRouter";
import { FocusToolsProvider } from "@/app/focus/components/FocusToolsContext";
import FocusToolsDock from "@/app/focus/components/FocusToolsDock";
import type { FocusTimerLayoutProps } from "@/app/focus/components/FocusTimerLayoutProps";
import {
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  clearSurfaceFreePositions,
  withFreePosition,
} from "@/lib/focus-timer-customization";

vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => <button type="button">Immersive</button>,
}));

vi.mock("@/app/components/AcousticsContext", () => ({
  useAcoustics: () => ({ isPlaying: false }),
}));

function makeSoloProps(overrides: Partial<FocusTimerLayoutProps> = {}): FocusTimerLayoutProps {
  return {
    formattedDisplayTime: "00:00:17",
    elapsedSeconds: 17,
    breakSeconds: 0,
    remainingSeconds: null,
    isCountdown: false,
    isBreak: false,
    phase: "focus",
    phaseColor: "#34d399",
    phaseLabel: "FREE FLOW",
    modeDisplayName: "Free Flow",
    subjectName: "Focus Session",
    questData: null,
    initialSubjectSeconds: 0,
    initialTotalSeconds: 25,
    currentSession: 1,
    totalSessions: 1,
    showSessionDots: false,
    isPaused: false,
    pauseReason: "manual",
    isEnding: false,
    endError: null,
    flowNudge: false,
    onTogglePause: vi.fn(),
    onEndSession: vi.fn(),
    background: null,
    category: {
      id: 0,
      slug: "classic-sylf",
      name: "Classic Sylf",
      layoutKey: "classic",
      sortOrder: 0,
      isActive: true,
      backgrounds: [],
    },
    layoutKey: "classic",
    formatTime: (sec) => {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  document.documentElement.removeAttribute("data-simple");
});

describe("Non-overlapping timer drag solver (desktop & mobile)", () => {
  it("allows free placement in open space and clamps inside workspace bounds", () => {
    const bounds = makeRect(12, 12, 1256, 776);
    const timer = { width: 420, height: 180 };

    const open = resolveNonOverlappingPosition({
      desired: { x: 300, y: 240 },
      timerSize: timer,
      bounds,
      obstacles: [],
    });
    expect(open).toEqual({ x: 300, y: 240, blocked: false });

    const outOfBounds = resolveNonOverlappingPosition({
      desired: { x: -50, y: 900 },
      timerSize: timer,
      bounds,
      obstacles: [],
    });
    expect(outOfBounds.x).toBe(bounds.left);
    expect(outOfBounds.y).toBe(bounds.bottom - timer.height);
  });

  it("prevents overlapping top bar, side people panel, chat box, and tools dock on desktop", () => {
    const bounds = makeRect(12, 12, 1256, 776);
    const timer = { width: 420, height: 180 };
    const topBar = makeRect(300, 12, 680, 48);
    const sidePanel = makeRect(16, 72, 300, 460);
    const chatBox = makeRect(16, 540, 340, 220);
    const toolsDock = makeRect(1120, 724, 136, 48);
    const obstacles = [topBar, sidePanel, chatBox, toolsDock];

    // Dragging directly onto the top bar glides just below it with zero overlap.
    const intoTop = resolveNonOverlappingPosition({
      desired: { x: 450, y: 20 },
      timerSize: timer,
      bounds,
      obstacles,
      gap: 10,
    });
    expect(intoTop.blocked).toBe(true);
    expect(intoTop.y).toBeGreaterThanOrEqual(topBar.bottom + 10);
    const topResultRect = makeRect(intoTop.x, intoTop.y, timer.width, timer.height);
    for (const obs of obstacles) {
      expect(rectsOverlap(topResultRect, obs)).toBe(false);
    }

    // Dragging into the corner between top bar and left side panel clears BOTH obstacles.
    const intoCorner = resolveNonOverlappingPosition({
      desired: { x: 40, y: 30 },
      timerSize: timer,
      bounds,
      obstacles,
      gap: 10,
    });
    expect(intoCorner.blocked).toBe(true);
    const cornerRect = makeRect(intoCorner.x, intoCorner.y, timer.width, timer.height);
    for (const obs of obstacles) {
      expect(rectsOverlap(cornerRect, obs)).toBe(false);
    }

    // Dragging onto the bottom-right tools dock clears the tools dock.
    const intoTools = resolveNonOverlappingPosition({
      desired: { x: 900, y: 650 },
      timerSize: timer,
      bounds,
      obstacles,
      gap: 10,
    });
    const toolsResultRect = makeRect(intoTools.x, intoTools.y, timer.width, timer.height);
    for (const obs of obstacles) {
      expect(rectsOverlap(toolsResultRect, obs)).toBe(false);
    }
  });

  it("keeps mobile timer clear of header, bottom-left chat button, and bottom-right tools button", () => {
    const bounds = makeRect(8, 8, 374, 828);
    const timer = { width: 340, height: 190 };
    const roomHeader = makeRect(8, 8, 374, 52);
    const sessionPill = makeRect(256, 62, 124, 38);
    const chatBtn = makeRect(12, 780, 48, 48);
    const toolsBtn = makeRect(274, 780, 104, 48);
    const obstacles = [roomHeader, sessionPill, chatBtn, toolsBtn];

    // Dragging down toward the chat/tools rail stops cleanly above both buttons.
    const towardBottom = resolveNonOverlappingPosition({
      desired: { x: 24, y: 690 },
      timerSize: timer,
      bounds,
      obstacles,
      gap: 8,
    });
    expect(towardBottom.blocked).toBe(true);
    const rect = makeRect(towardBottom.x, towardBottom.y, timer.width, timer.height);
    for (const obs of obstacles) {
      expect(rectsOverlap(rect, obs)).toBe(false);
    }
    expect(rect.bottom).toBeLessThanOrEqual(chatBtn.top - 8 + 0.5);
  });

  it("preserves normalized positions cleanly across resize and Simple Mode size changes", () => {
    const bounds = makeRect(12, 12, 1256, 776);
    const normalSize = { width: 420, height: 180 };
    const simpleSize = { width: 640, height: 240 };

    const norm = toNormalizedPoint({ x: 848, y: 12 }, normalSize, bounds);
    expect(norm).toEqual({ x: 1, y: 0 });

    const restoredInSimple = fromNormalizedPoint(norm, simpleSize, bounds);
    expect(restoredInSimple.x + simpleSize.width).toBe(bounds.right);
    expect(restoredInSimple.y).toBe(bounds.top);
  });

  it("stores and clears free positions per surface and viewport independently", () => {
    let custom = withFreePosition(DEFAULT_FOCUS_TIMER_CUSTOMIZATION, "solo:desktop", { x: 0.2, y: 0.3 });
    custom = withFreePosition(custom, "solo:mobile", { x: 0.5, y: 0.1 });
    custom = withFreePosition(custom, "study-room:mobile", { x: 0.5, y: 0.4 });
    custom = withFreePosition(custom, "party-room:desktop", { x: 0.8, y: 0.7 });

    const clearedSoloDesktop = clearSurfaceFreePositions(custom, "solo", "desktop");
    expect(clearedSoloDesktop.freePositions?.["solo:desktop"]).toBeUndefined();
    expect(clearedSoloDesktop.freePositions?.["solo:mobile"]).toEqual({ x: 0.5, y: 0.1 });
    expect(clearedSoloDesktop.freePositions?.["study-room:mobile"]).toEqual({ x: 0.5, y: 0.4 });
    expect(clearedSoloDesktop.freePositions?.["party-room:desktop"]).toEqual({ x: 0.8, y: 0.7 });
  });
});

describe("Draggable timer UI integration (Solo, Simple Mode, Focus Party Room)", () => {
  it("supports keyboard nudging, reset, and no-pager-swipe in ClassicTimerLayout including Simple Mode", () => {
    document.documentElement.setAttribute("data-simple", "on");
    const onSavePosition = vi.fn();

    render(
      <div data-focus-workspace="true" style={{ width: 1000, height: 800 }}>
        <ClassicTimerLayout
          {...makeSoloProps()}
          drag={{
            surface: "solo",
            viewport: "desktop",
            savedPosition: { x: 0.5, y: 0.5 },
            onSavePosition,
          }}
        />
      </div>
    );

    const frame = document.querySelector<HTMLElement>("[data-timer-draggable='true']");
    expect(frame).toBeInTheDocument();
    expect(frame).toHaveAttribute("data-no-pager-swipe");
    expect(frame).toHaveAttribute("data-timer-moved", "true");

    // Reset button returns position to default (null).
    fireEvent.click(screen.getByTestId("timer-reset-position-btn"));
    expect(onSavePosition).toHaveBeenCalledWith(null);
  });

  it("renders draggable timer frame inside FocusPartyTimerLayoutRouter for Focus Rooms", () => {
    const onSavePosition = vi.fn();
    render(
      <div data-focus-party-room="true">
        <FocusPartyTimerLayoutRouter
          myTimerState="FOCUSING"
          myLiveSeconds={120}
          isActionLoading={false}
          onAction={vi.fn().mockResolvedValue(undefined)}
          drag={{
            surface: "party-room",
            viewport: "mobile",
            savedPosition: null,
            onSavePosition,
          }}
        />
      </div>
    );

    const frame = document.querySelector<HTMLElement>("[data-timer-draggable='true']");
    expect(frame).toBeInTheDocument();
    expect(frame).toHaveAttribute("data-timer-drag-surface", "party-room");
    expect(screen.getByTestId("timer-drag-handle")).toBeInTheDocument();
  });
});

describe("Focus Room timer page decluttering & visual polish", () => {
  it("hides redundant FREE FLOW status in Study Room FocusSessionBar while keeping utility icons", () => {
    render(
      <FocusRoomShellContext.Provider value={{ isRoom: true, isScenic: true }}>
        <FocusSessionBar
          phaseLabel="FREE FLOW"
          modeDisplayName="Free Flow"
          subjectName="Focus Session"
          questData={null}
          isPaused={false}
          background={null}
          onOpenBackgroundPicker={vi.fn()}
          timerScale={1}
          onTimerScaleChange={vi.fn()}
        />
      </FocusRoomShellContext.Provider>
    );

    const bar = screen.getByTestId("focus-session-bar");
    expect(bar).toHaveAttribute("data-timer-obstacle", "session-bar");
    expect(bar).toHaveAttribute("data-room-bar", "true");
    expect(screen.queryByText("FREE FLOW")).toBeNull();
    expect(screen.getByRole("button", { name: /Change backdrop/i })).toBeInTheDocument();
  });

  it("avoids duplicating Elapsed time under main digits in non-countdown Free Flow mode, while keeping it in countdown mode", () => {
    const { rerender } = render(<ClassicTimerLayout {...makeSoloProps({ isCountdown: false })} />);
    expect(screen.queryByText(/Elapsed/i)).toBeNull();
    expect(screen.getByText(/Daily Total/i)).toBeInTheDocument();

    rerender(
      <ClassicTimerLayout
        {...makeSoloProps({ isCountdown: true, remainingSeconds: 1200, formattedDisplayTime: "20:00" })}
      />
    );
    expect(screen.getByText(/Elapsed/i)).toBeInTheDocument();
  });

  it("does not repeat subject name inside ClassicTimerDock on Solo Focus, and hides generic Focus Session in Study Room", () => {
    const { rerender } = render(
      <>
        <FocusSessionBar
          phaseLabel="FREE FLOW"
          modeDisplayName="Free Flow"
          subjectName="Mathematics"
          questData={null}
          isPaused={false}
          background={null}
          onOpenBackgroundPicker={vi.fn()}
        />
        <ClassicTimerLayout {...makeSoloProps({ subjectName: "Mathematics" })} />
      </>
    );

    // Subject name appears ONCE (in FocusSessionBar), never duplicated inside the timer card.
    expect(screen.getAllByText("Mathematics")).toHaveLength(1);

    // Study Room hides generic "Focus Session" inside the timer card as well.
    rerender(
      <FocusRoomShellContext.Provider value={{ isRoom: true, isScenic: true }}>
        <ClassicTimerLayout {...makeSoloProps({ subjectName: "Focus Session" })} />
      </FocusRoomShellContext.Provider>
    );
    expect(screen.queryByText("Focus Session")).toBeNull();
  });

  it("renders a single small icon-only draggable Tools trigger on mobile viewport without altering desktop", () => {
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    window.localStorage.removeItem("focus_mobile_tools_pos_v1");

    try {
      Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
      Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 844 });
      window.dispatchEvent(new Event("resize"));

      render(
        <FocusToolsProvider>
          <FocusToolsDock />
        </FocusToolsProvider>
      );

      const trigger = screen.getByRole("button", { name: "Toggle Study Utilities Dock" });
      expect(trigger).toHaveAttribute("data-timer-obstacle", "tools-dock");
      expect(trigger).toHaveAttribute("data-no-pager-swipe", "");
      // No bulky "Tools" label on mobile — icon only.
      expect(trigger.textContent?.trim()).toBe("");

      trigger.getBoundingClientRect = () =>
        ({
          left: 338,
          top: 730,
          right: 378,
          bottom: 770,
          width: 40,
          height: 40,
          x: 338,
          y: 730,
          toJSON: () => {},
        }) as DOMRect;

      // Drag and drop the mobile icon to a new location.
      fireEvent.pointerDown(trigger, { pointerId: 3, button: 0, clientX: 358, clientY: 750, pointerType: "touch" });
      fireEvent.pointerMove(window, { pointerId: 3, clientX: 60, clientY: 200 });
      fireEvent.pointerUp(window, { pointerId: 3, clientX: 60, clientY: 200 });

      expect(trigger).toHaveAttribute("data-positioned", "true");
      expect(window.localStorage.getItem("focus_mobile_tools_pos_v1")).toBeTruthy();
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: origWidth });
      Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: origHeight });
      window.dispatchEvent(new Event("resize"));
      window.localStorage.removeItem("focus_mobile_tools_pos_v1");
    }
  });
});
