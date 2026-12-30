import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SuperSimpleCard } from "@/app/settings/appearance/components/SuperSimpleCard";
import { getSuperSimple, setSuperSimple } from "@/app/components/super-simple/SuperSimple";
import { hrefForSpace, rememberPath, type SpacesMemory } from "@/lib/spaces-navigation";
import { simpleDestinationsFor } from "@/lib/super-simple";
import { SettingsProvider } from "@/app/components/SettingsContext";
import { ProfileModalProvider } from "@/app/components/ProfileModalContext";
import SidebarWrapper from "@/app/components/SidebarWrapper";
import SimpleCalendar from "@/app/calendar/components/SimpleCalendar";
import GoalsScreen from "@/app/goals/components/GoalsScreen";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { ThemeStudio } from "@/app/settings/appearance/components/ThemeStudio";
import { StudioActions } from "@/app/settings/appearance/components/StudioActions";
import type { BoardQuest, GoalWithQuests } from "@/app/goals/board/types";

const navMocks = vi.hoisted(() => ({
  pathname: "/calendar",
  params: new URLSearchParams(),
  push: vi.fn(),
  replace: vi.fn(),
  prefetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navMocks.push, replace: navMocks.replace, prefetch: navMocks.prefetch }),
  usePathname: () => navMocks.pathname,
  useSearchParams: () => navMocks.params,
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: 42, username: "dark", name: "DARK", isAdmin: false, resources: "approved", timezone: "UTC" },
    isLoading: false,
    logout: vi.fn(),
  }),
}));

vi.mock("@/app/components/Sidebar", () => ({
  default: () => null,
  NotificationCard: () => null,
  DESTINATION_ICONS: new Proxy(
    {},
    {
      get: () => <span aria-hidden="true" />,
    }
  ),
}));

vi.mock("@/app/components/ImmersiveModeButton", () => ({
  ImmersiveModeButton: () => <button type="button">Immersive</button>,
}));

vi.mock("@/lib/client-prefetch", () => ({ prefetchRouteData: vi.fn() }));
vi.mock("@/app/hooks/useSocialUnreadIndicator", () => ({
  useSocialUnreadIndicator: () => ({ hasUnread: false }),
}));

const calendarMock = vi.hoisted(() => ({
  data: {
    study: [],
    personal: {
      events: [
        {
          id: "ev-1",
          title: "Physics exam",
          allDay: true,
          startDate: "2026-12-26",
          endDate: "2026-12-27",
          startsAt: null,
          endsAt: null,
          color: "EMERALD",
        },
      ],
      notes: [],
    },
    loading: false,
    errors: [],
    days: new Map([
      ["2026-12-26", { date: "2026-12-26", totalMinutes: 95, isRestDay: false }],
    ]),
    milestones: [
      { id: 3, title: "Finish Mechanics", date: "2026-12-26", targetDate: "2026-12-26T00:00:00.000Z", color: "AMBER" },
    ],
    floating: new Set<string>(),
    reload: vi.fn(),
  },
}));

vi.mock("@/app/calendar/components/useCalendarWorkspace", () => ({
  useCalendarWorkspace: () => calendarMock.data,
  calendarRequest: vi.fn(),
}));

vi.mock("@/app/calendar/components/CalendarEditor", () => ({
  default: ({ selection, onClose }: { selection: { date: string }; onClose: () => void }) => (
    <div role="dialog" aria-label="Event editor">
      <span>Editing {selection.date}</span>
      <button type="button" onClick={onClose}>Close editor</button>
    </div>
  ),
}));

const sampleQuest = (id: number, goalId: number | null, title: string): BoardQuest => ({
  id,
  goalId,
  title,
  description: null,
  status: "PENDING",
  difficulty: "NORMAL",
  requiredMinutes: 30,
  elapsedSeconds: 0,
  scheduledFor: "2026-12-26",
  xpReward: 10,
  sylphReward: 1,
  createdAt: "",
  completedAt: null,
  isPlanned: false,
});

const sampleGoal: GoalWithQuests = {
  id: 1,
  title: "Master Calculus",
  description: null,
  targetWeeks: 4,
  targetDate: null,
  effortLevel: "NORMAL",
  status: "ACTIVE",
  color: "EMERALD",
  createdAt: "",
  isPlanned: false,
  quests: [sampleQuest(10, 1, "Integration practice")],
  total: 1,
  completed: 0,
  open: 1,
  percent: 0,
  minutesLeft: 30,
  isOverdue: false,
};

const boardMock = vi.hoisted(() => ({
  board: {
    status: "ready" as const,
    stale: false,
    today: "2026-12-26",
    goals: [] as GoalWithQuests[],
    quests: [] as BoardQuest[],
    standalone: [] as BoardQuest[],
    weekly: null,
    busyQuestIds: new Set<number>(),
    refresh: vi.fn(),
    completeQuest: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
    createGoal: vi.fn().mockResolvedValue({ ok: true, value: { goalId: 2 } }),
    updateGoal: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
    createQuest: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
    updateQuest: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
    quickAddQuest: vi.fn().mockResolvedValue({ ok: true, value: { scheduledFor: "2026-12-26" } }),
    moveQuests: vi.fn().mockResolvedValue({ ok: true, value: { quests: 1, skipped: { goalIds: [], questIds: [] } } }),
    remove: vi.fn().mockResolvedValue({ ok: true, value: { goals: 1, quests: 0, skipped: { goalIds: [], questIds: [] } } }),
  },
}));

vi.mock("@/app/goals/board/useObjectivesBoard", () => ({
  useObjectivesBoard: () => boardMock.board,
}));

function mockMatchMedia(isMobile: boolean) {
  const listeners = new Set<() => void>();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes("max-width: 767px") ? isMobile : false,
      media: query,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  navMocks.pathname = "/calendar";
  navMocks.params = new URLSearchParams();
  boardMock.board.goals = [sampleGoal];
  boardMock.board.standalone = [sampleQuest(20, null, "Read chapter 3")];
  boardMock.board.quests = [...sampleGoal.quests, ...boardMock.board.standalone];
  mockMatchMedia(false);
  act(() => setSuperSimple(false));
});

afterEach(() => {
  cleanup();
  mockMatchMedia(false);
  act(() => setSuperSimple(false));
  window.localStorage.clear();
});

describe("Mobile forced Simple Mode", () => {
  it("forces Simple Mode on mobile viewport and hides the SuperSimpleCard toggle", () => {
    mockMatchMedia(true);
    expect(getSuperSimple()).toBe(true);

    const { container } = render(<SuperSimpleCard />);
    expect(container.firstChild).toBeNull();
    expect(document.documentElement.getAttribute("data-simple")).toBe("on");
  });

  it("keeps the SuperSimpleCard toggle available on desktop viewport", () => {
    mockMatchMedia(false);
    render(<SuperSimpleCard />);
    expect(screen.getByRole("switch", { name: "Super Simple" })).toBeInTheDocument();
  });

  it("provides full streamlined Appearance customisation (all 5 groups, Save theme, Undo/Redo, sheet tabs) on mobile Simple Mode", () => {
    mockMatchMedia(true);
    render(
      <AloftProvider>
        <StudioActions />
        <ThemeStudio />
      </AloftProvider>
    );

    // Header actions remain available on mobile so customisations are undoable/resettable.
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save theme" })).toBeInTheDocument();

    // All 5 customisation groups are shown cleanly.
    const groups = screen.getByRole("group", { name: "Customise" });
    for (const label of ["Colour", "Shape", "Type", "Motion", "Comfort"]) {
      expect(within(groups).getByText(label)).toBeInTheDocument();
    }

    // Opening any group shows 1-tap section tabs at the top of the sheet.
    fireEvent.click(within(groups).getByText("Colour"));
    const tabs = screen.getByRole("tablist", { name: "Customise sections" });
    expect(within(tabs).getByRole("tab", { name: "Shape" })).toBeInTheDocument();
    fireEvent.click(within(tabs).getByRole("tab", { name: "Shape" }));
    expect(within(tabs).getByRole("tab", { name: "Shape" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("Mobile Social bottom nav & Space switching navigation", () => {
  it("never shows an extra Settings tab on /social in mobile Simple Mode", () => {
    mockMatchMedia(true);
    navMocks.pathname = "/social";

    render(
      <SettingsProvider>
        <ProfileModalProvider>
          <SidebarWrapper />
        </ProfileModalProvider>
      </SettingsProvider>
    );

    const nav = screen.getByTestId("mobile-bottom-nav");
    const destinations = Array.from(nav.querySelectorAll("[data-destination]")).map((el) =>
      el.getAttribute("data-destination")
    );
    expect(destinations).toEqual(["today", "objectives", "calendar", "timer", "social"]);
    expect(destinations).not.toContain("settings");
  });

  it("navigates immediately to the first bar item (or last visited page) when switching spaces", () => {
    mockMatchMedia(true);
    navMocks.pathname = "/calendar";

    render(
      <SettingsProvider>
        <ProfileModalProvider>
          <SidebarWrapper />
        </ProfileModalProvider>
      </SettingsProvider>
    );

    // Open mobile Space Switcher and select Workspace
    fireEvent.click(screen.getByTestId("mobile-space-switcher-btn"));
    const popover = screen.getByTestId("mobile-space-switcher-popover");
    fireEvent.click(within(popover).getByRole("radio", { name: "Workspace" }));

    // In Simple Mode, Workspace's first bar destination is Notes (/notes).
    expect(navMocks.push).toHaveBeenCalledWith("/notes");
  });

  it("remembers the last visited destination per space and restores it on switch", () => {
    let memory: SpacesMemory = {};
    memory = rememberPath(memory, "/calendar");
    memory = rememberPath(memory, "/system");

    const simpleHome = simpleDestinationsFor("home", { resources: true });
    const simpleWorkspace = simpleDestinationsFor("workspace", { resources: true });

    expect(hrefForSpace("home", memory, { allowedDestinations: simpleHome })).toBe("/calendar");
    expect(hrefForSpace("workspace", memory, { allowedDestinations: simpleWorkspace })).toBe("/system");
    expect(hrefForSpace("workspace", {}, { allowedDestinations: simpleWorkspace })).toBe("/notes");
  });
});

describe("Mobile Objectives 2-column vertical resizable layout & goal drill-in", () => {
  it("renders side-by-side vertical Goals (3:1) and minimized Standalone rail with a vertical divider pullable to 1:3, and drills full-page into a tapped goal", () => {
    mockMatchMedia(true);
    render(<GoalsScreen />);

    const split = screen.getByTestId("mobile-objectives-split");
    expect(split).toHaveAttribute("data-orientation", "vertical");
    expect(split).toHaveAttribute("data-split-mode", "goals");

    const goalsSection = screen.getByTestId("mobile-goals-section");
    const standaloneSection = screen.getByTestId("mobile-standalone-section");
    expect(goalsSection).toHaveAttribute("data-ratio", "75");
    expect(standaloneSection).toHaveAttribute("data-ratio", "25");
    expect(screen.getByTestId("mobile-standalone-minimized")).toBeInTheDocument();

    const divider = screen.getByTestId("mobile-objectives-divider");
    expect(divider).toHaveAttribute("aria-orientation", "vertical");
    expect(divider).toHaveAttribute("aria-valuenow", "75");

    // Dragging the vertical divider horizontally to the left shifts 3:1 -> 1:3 so Standalone expands to 75%.
    split.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 360,
        bottom: 600,
        width: 360,
        height: 600,
        x: 0,
        y: 0,
        toJSON: () => {},
      }) as DOMRect;
    fireEvent.pointerDown(divider, { pointerId: 1, button: 0, clientX: 270, clientY: 200, pointerType: "touch" });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 90, clientY: 200 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 90, clientY: 200 });

    expect(split).toHaveAttribute("data-split-mode", "standalone");
    expect(goalsSection).toHaveAttribute("data-ratio", "25");
    expect(standaloneSection).toHaveAttribute("data-ratio", "75");
    expect(divider).toHaveAttribute("aria-valuenow", "25");
    expect(screen.getByTestId("mobile-goals-minimized")).toBeInTheDocument();
    expect(screen.getByText("Read chapter 3")).toBeInTheDocument();

    // Tapping a goal (even from the minimized left vertical rail) opens its quests across the entire Objectives page.
    fireEvent.click(screen.getByText("Master Calculus"));
    expect(screen.getByTestId("mobile-goal-detail-view")).toBeInTheDocument();
    expect(screen.getByText("Integration practice")).toBeInTheDocument();

    // Tapping "All goals" returns to the 2-column vertical split view.
    fireEvent.click(screen.getByTestId("mobile-goals-back-btn"));
    expect(screen.getByTestId("mobile-objectives-split")).toBeInTheDocument();
  });

  it("allows scrolling freely through all quests inside mobile goal detail without a Pane overscroll trap", () => {
    mockMatchMedia(true);
    const manyQuests = Array.from({ length: 12 }, (_, i) => sampleQuest(100 + i, 1, `Quest item ${i + 1}`));
    boardMock.board.goals = [
      {
        ...sampleGoal,
        quests: manyQuests,
        total: manyQuests.length,
        open: manyQuests.length,
      },
    ];
    boardMock.board.quests = [...manyQuests, ...boardMock.board.standalone];

    render(<GoalsScreen />);
    fireEvent.click(screen.getByText("Master Calculus"));

    const detail = screen.getByTestId("mobile-goal-detail-view");
    expect(detail).toBeInTheDocument();
    // Expand all quests via "Show all 12" and confirm the last quest is rendered cleanly.
    fireEvent.click(within(detail).getByRole("button", { name: "Show all 12" }));
    expect(within(detail).getByText("Quest item 12")).toBeInTheDocument();

    // Ensure Pane.module.css base .body does not trap mobile document scrolling with overscroll-behavior: contain.
    const paneCss = readFileSync(join(process.cwd(), "app/goals/board/Pane.module.css"), "utf8");
    const baseSection = paneCss.split("@container board")[0];
    expect(baseSection).not.toContain("overscroll-behavior: contain");
    expect(baseSection).not.toContain("overflow-y: auto");
  });
});

describe("SimpleCalendar for Simple Mode (desktop & mobile)", () => {
  it("shows only essential month grid and selected day agenda without cluttered toolbars", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    try {
      render(<SimpleCalendar userId={42} timezone="UTC" />);

      expect(screen.getByTestId("simple-calendar")).toBeInTheDocument();
      expect(screen.getByText("December 2026")).toBeInTheDocument();

      // No cluttered Writing tools / Week / Day / AI prompt controls.
      expect(screen.queryByText(/Writing tools/i)).toBeNull();
      expect(screen.queryByText("Week")).toBeNull();
      expect(screen.queryByText(/Study stats/i)).toBeNull();

      // Selected day agenda shows important details: study duration, milestone, and event.
      const agenda = screen.getByTestId("simple-calendar-agenda");
      expect(within(agenda).getByText("Physics exam")).toBeInTheDocument();
      expect(within(agenda).getByText("Finish Mechanics")).toBeInTheDocument();
      expect(within(agenda).getByText("1h 35m")).toBeInTheDocument();

      // Adding an event opens CalendarEditor cleanly.
      fireEvent.click(screen.getByTestId("simple-calendar-add-btn"));
      expect(screen.getByRole("dialog", { name: "Event editor" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
