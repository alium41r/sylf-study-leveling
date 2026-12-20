/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { NavigationProvider, useMobileNavigation } from "@/mobile/src/adapters/navigation/NavigationContext";
import QuestsScreen from "@/app/quests/components/QuestsScreen";
import GoalsScreen from "@/app/goals/components/GoalsScreen";

// Use the mobile navigation adapter for next/navigation
vi.mock("next/navigation", async () => import("@/mobile/src/adapters/navigation/next-navigation"));

// Mock AuthProvider so GoalsScreen / QuestsScreen render without full auth backend
vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: 1, name: "Test Scholar", email: "test@sylf.app" },
    isLoading: false,
  }),
}));

// Mock client-data-cache to avoid network requests during render
vi.mock("@/lib/client-data-cache", () => ({
  fetchCachedJSON: vi.fn().mockResolvedValue([]),
}));

// The board's data hook is covered by its own tests; here it supplies one standalone quest so the quests part renders.
vi.mock("@/app/goals/board/useObjectivesBoard", () => {
  const quest = {
    id: 1, goalId: null, title: "Read chapter 3", description: null, status: "PENDING", difficulty: "NORMAL", requiredMinutes: 30,
    elapsedSeconds: 0, scheduledFor: "2026-12-20", xpReward: 10, sylphReward: 1, createdAt: "", completedAt: null, isPlanned: false,
  };
  const noop = async () => ({ ok: true as const, value: undefined });
  const board = {
    goals: [], standalone: [quest], quests: [quest], weekly: null, status: "ready", stale: false, today: "2026-12-20",
    busyQuestIds: new Set(), refresh: () => {}, createGoal: noop, updateGoal: noop, createQuest: noop, updateQuest: noop,
    completeQuest: noop, moveQuests: noop, remove: noop,
  };
  return { useObjectivesBoard: () => board, quickQuestDraft: () => ({}) };
});

// Test helper component to inspect live navigation state
function NavStateInspector() {
  const { pathname, searchParams } = useMobileNavigation();
  return (
    <div>
      <span data-testid="current-pathname">{pathname}</span>
      <span data-testid="current-tab-param">{searchParams.get("tab") || "none"}</span>
      <span data-testid="current-query-string">{searchParams.toString()}</span>
    </div>
  );
}

describe("Mobile Quests Redirect & Query Parameter Preservation", () => {
  beforeEach(() => {
    window.location.hash = "";
  });

  it("redirects /quests to /goals?tab=quests and preserves the tab search parameter", async () => {
    window.location.hash = "#/quests";

    render(
      <NavigationProvider initialPath="/quests">
        <NavStateInspector />
        <QuestsScreen />
      </NavigationProvider>
    );

    // Initial state before redirect fires
    expect(screen.getByText("Loading Quests...")).toBeDefined();

    // After useEffect runs, router.replace should have updated location and NavigationContext
    await waitFor(() => {
      expect(screen.getByTestId("current-pathname").textContent).toBe("/goals");
      expect(screen.getByTestId("current-tab-param").textContent).toBe("quests");
    });

    expect(window.location.hash).toContain("/goals");
    expect(window.location.hash).toContain("tab=quests");
  });

  it("preserves existing query parameters when redirecting /quests to /goals", async () => {
    window.location.hash = "#/quests?subjectId=42&view=compact";

    render(
      <NavigationProvider initialPath="/quests?subjectId=42&view=compact">
        <NavStateInspector />
        <QuestsScreen />
      </NavigationProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("current-pathname").textContent).toBe("/goals");
      expect(screen.getByTestId("current-tab-param").textContent).toBe("quests");
      const qs = screen.getByTestId("current-query-string").textContent;
      expect(qs).toContain("subjectId=42");
      expect(qs).toContain("view=compact");
      expect(qs).toContain("tab=quests");
    });
  });

  it("renders GoalsScreen with the quests part showing when searchParams has tab=quests", async () => {
    window.location.hash = "#/goals?tab=quests";

    render(
      <NavigationProvider initialPath="/goals?tab=quests">
        <GoalsScreen />
      </NavigationProvider>
    );

    // The merged board shows the standalone quests part, and the tab link stays intact
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Standalone quests" })).toBeDefined();
    });
  });

  it("correctly handles /quests?tab=quests without stalling or creating duplicate tab params", async () => {
    window.location.hash = "#/quests?tab=quests";

    render(
      <NavigationProvider initialPath="/quests?tab=quests">
        <NavStateInspector />
        <QuestsScreen />
      </NavigationProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("current-pathname").textContent).toBe("/goals");
      expect(screen.getByTestId("current-tab-param").textContent).toBe("quests");
      const qs = screen.getByTestId("current-query-string").textContent;
      expect(qs).toBe("tab=quests");
    });
  });

  it("preserves additional parameters on /quests?tab=quests&source=notification", async () => {
    window.location.hash = "#/quests?tab=quests&source=notification";

    render(
      <NavigationProvider initialPath="/quests?tab=quests&source=notification">
        <NavStateInspector />
        <QuestsScreen />
      </NavigationProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("current-pathname").textContent).toBe("/goals");
      expect(screen.getByTestId("current-tab-param").textContent).toBe("quests");
      const qs = screen.getByTestId("current-query-string").textContent;
      expect(qs).toContain("tab=quests");
      expect(qs).toContain("source=notification");
      // Verify no duplicate tab parameters
      const parsed = new URLSearchParams(qs);
      expect(parsed.getAll("tab")).toEqual(["quests"]);
    });
  });
});
