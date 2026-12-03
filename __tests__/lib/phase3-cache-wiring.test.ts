/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  clearClientCache,
  getClientCacheOwner,
  readCachedJSON,
  seedClientCache,
} from "@/lib/client-data-cache";

const navMocks = vi.hoisted(() => ({
  pathname: "/dashboard",
  push: vi.fn(),
  replace: vi.fn(),
  redirect: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  mode: "real" as "real" | "controlled",
  user: null as unknown,
  isLoading: false,
  refreshStats: vi.fn(),
  mutateUser: vi.fn(),
  logout: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMocks.pathname,
  useRouter: () => ({
    push: navMocks.push,
    replace: navMocks.replace,
    prefetch: vi.fn(),
  }),
  redirect: navMocks.redirect,
}));

vi.mock("@/app/components/SettingsContext", () => ({
  useSettings: () => ({ openSettings: vi.fn() }),
}));

vi.mock("@/app/components/ProfileModalContext", () => ({
  useProfileModal: () => ({ openProfile: vi.fn() }),
}));

vi.mock("@/app/components/system/SystemAIProvider", () => ({
  useSystemAI: () => ({ companionVisible: false, toggleCompanion: vi.fn() }),
}));

vi.mock("@/app/components/AuthProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/components/AuthProvider")>();
  return {
    ...actual,
    useAuth: () =>
      authState.mode === "real"
        ? actual.useAuth()
        : {
            user: authState.user,
            isLoading: authState.isLoading,
            login: vi.fn(),
            logout: authState.logout,
            refreshStats: authState.refreshStats,
            mutateUser: authState.mutateUser,
            seedUser: vi.fn(),
          },
  };
});

import { AuthProvider, useAuth, type UserStats } from "@/app/components/AuthProvider";
import { useDashboardData } from "@/app/hooks/useDashboardData";
import Sidebar from "@/app/components/Sidebar";
import { SessionInviteToast } from "@/app/components/SessionInviteToast";
import { GoalsTab } from "@/app/goals/components/GoalsTab";
import { QuestsTab } from "@/app/goals/components/QuestsTab";
import QuestsPage from "@/app/quests/page";
import { ShopScreen } from "@/app/shop/components/ShopScreen";
import { RankingsSettingsScreen } from "@/app/settings/rankings/components/RankingsSettingsScreen";
import { AchievementsSettingsScreen } from "@/app/settings/achievements/components/AchievementsSettingsScreen";
import { ACHIEVEMENTS_CATALOG } from "@/lib/achievements-catalog";

const SAMPLE_STATS = {
  id: 42,
  email: "scholar@example.com",
  username: "scholar42",
  name: "Scholar 42",
  hunterRank: "C",
  level: 12,
  currentXP: 450,
  xpToNextLevel: 1000,
  hp: 100,
  maxHp: 100,
  streakDays: 3,
  totalStudyMinutes: 240,
  sylph: 320,
  hasCompletedOnboarding: true,
  timezone: "UTC",
  createdAt: "2026-01-01T00:00:00.000Z",
} as UserStats;

const BRIEFING_URL =
  "/api/system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true";

describe("Phase 3 cache wiring", () => {
  beforeEach(() => {
    clearClientCache();
    window.localStorage.clear();
    vi.clearAllMocks();
    authState.mode = "controlled";
    authState.user = null;
    authState.isLoading = false;
    navMocks.pathname = "/dashboard";
  });

  afterEach(() => {
    cleanup();
    clearClientCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("collapses /dashboard fetches into /api/dashboard/bootstrap, seeds child caches + AuthProvider, and hydrates Sidebar & SessionInviteToast without duplicate GETs", async () => {
    authState.mode = "real";
    const bootstrapPayload = {
      today: { date: "2026-12-03", timezone: "UTC" },
      stats: SAMPLE_STATS,
      weeklyQuest: {
        progressMinutes: 60,
        progressSeconds: 3600,
        percentComplete: 33,
        isCompleted: false,
        daysRemaining: 4,
        xpReward: 200,
        sylphReward: 50,
      },
      quests: [
        {
          id: 101,
          title: "Algebra Review",
          status: "PENDING",
          difficulty: "NORMAL",
          xpReward: 50,
          requiredMinutes: 30,
          goal: { id: 1, title: "Math" },
        },
      ],
      friends: [
        {
          id: 99,
          name: "Kai",
          username: "kai",
          hunterRank: "B",
          level: 15,
          todayMinutes: 45,
          isOnline: true,
        },
      ],
      briefing: {
        messages: [{ id: 9, content: "Daily System Briefing", type: "DAILY_BRIEFING" }],
      },
      insights: [{ id: 5, category: "trend", content: "Steady pace" }],
      notifications: [
        {
          id: 71,
          content: "Welcome back",
          type: "INFO",
          read: false,
          createdAt: "2026-12-03T10:00:00.000Z",
        },
      ],
      unreadCount: 1,
      invites: [
        {
          id: 81,
          sender: { name: "Kai", username: "kai", hunterRank: "B" },
          subject: { id: 3, title: "Physics" },
          createdAt: "2026-12-03T10:00:00.000Z",
        },
      ],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/user/stats")) {
        return new Response(JSON.stringify(SAMPLE_STATS), { status: 200 });
      }
      if (url.includes("/api/dashboard/bootstrap")) {
        return new Response(JSON.stringify(bootstrapPayload), { status: 200 });
      }
      throw new Error(`Unexpected network GET: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    let latestDashboard: ReturnType<typeof useDashboardData> | null = null;
    let currentAuthUserId: number | undefined;
    function Probe() {
      const auth = useAuth();
      currentAuthUserId = auth.user?.id;
      latestDashboard = useDashboardData();
      return React.createElement(
        "div",
        { "data-testid": "dash-probe" },
        `${latestDashboard.quests.length}:${latestDashboard.briefings.length}:${latestDashboard.friends.length}`
      );
    }

    render(
      React.createElement(
        AuthProvider,
        { initialUser: SAMPLE_STATS } as React.ComponentProps<typeof AuthProvider>,
        React.createElement(Sidebar, { isCollapsed: false, setIsCollapsed: vi.fn() }),
        React.createElement(SessionInviteToast),
        React.createElement(Probe)
      )
    );

    await waitFor(() => {
      expect(screen.getByTestId("dash-probe").textContent).toBe("1:1:1");
    });

    // SessionInviteToast hydrated from seeded /api/invites without fetching /api/invites
    expect(await screen.findByText("SESSION INVITE")).toBeInTheDocument();
    expect(screen.getByText("Kai")).toBeInTheDocument();

    const calledUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(calledUrls.some((u) => u.includes("/api/dashboard/bootstrap"))).toBe(true);
    expect(calledUrls.some((u) => u.includes("/api/notifications"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/api/invites"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/api/quests"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/api/friends"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/api/insights"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/api/system-messages"))).toBe(false);

    // Seeded caches are warm in memory
    expect(readCachedJSON("/api/quests")).toEqual(bootstrapPayload.quests);
    expect(readCachedJSON("/api/quests/weekly")).toEqual(bootstrapPayload.weeklyQuest);
    expect(readCachedJSON("/api/friends")).toEqual(bootstrapPayload.friends);
    expect(readCachedJSON("/api/notifications")).toEqual(bootstrapPayload.notifications);
    expect(readCachedJSON("/api/invites")).toEqual(bootstrapPayload.invites);
    expect(readCachedJSON("/api/insights")).toEqual(bootstrapPayload.insights);
    expect(readCachedJSON(BRIEFING_URL)).toEqual(bootstrapPayload.briefing);
    expect(getClientCacheOwner()).toBe(42);
    expect(currentAuthUserId).toBe(42);
    expect(window.localStorage.getItem("sylf_cached_weekly_quest")).toBeNull();
  });

  it("dismissBriefing invalidates briefing and bootstrap caches on success and rolls back on failure", async () => {
    authState.mode = "controlled";
    authState.user = SAMPLE_STATS;

    const bootstrapData = {
      stats: SAMPLE_STATS,
      quests: [],
      friends: [],
      briefing: { messages: [{ id: 9, content: "Hello" }] },
      insights: [],
      notifications: [],
      invites: [],
    };

    const fetchMock = vi
      .fn()
      // Initial bootstrap GET
      .mockResolvedValueOnce(new Response(JSON.stringify(bootstrapData), { status: 200 }))
      // 1st dismiss attempt fails (500) -> should rollback
      .mockResolvedValueOnce(new Response("error", { status: 500 }))
      // 2nd dismiss attempt succeeds (200) -> should invalidate
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    let hookRef: ReturnType<typeof useDashboardData> | null = null;
    function Probe() {
      hookRef = useDashboardData();
      return React.createElement(
        "div",
        { "data-testid": "briefing-count" },
        String(hookRef.briefings.length)
      );
    }

    render(React.createElement(Probe));
    await waitFor(() => expect(screen.getByTestId("briefing-count").textContent).toBe("1"));

    // Failure triggers rollback
    await act(async () => {
      await hookRef!.dismissBriefing(9);
    });
    expect(screen.getByTestId("briefing-count").textContent).toBe("1");
    expect(readCachedJSON<{ messages: unknown[] }>(BRIEFING_URL)?.messages).toHaveLength(1);

    // Success invalidates briefing & bootstrap caches cleanly
    await act(async () => {
      await hookRef!.dismissBriefing(9);
    });
    expect(screen.getByTestId("briefing-count").textContent).toBe("0");
    expect(readCachedJSON(BRIEFING_URL)).toBeNull();
    expect(
      readCachedJSON("/api/dashboard/bootstrap", { storageKey: "dashboard_bootstrap:42" })
    ).toBeNull();
  });

  it("invalidates goal/quest/bootstrap caches on GoalsTab create and rolls back QuestsTab on server refusal", async () => {
    authState.mode = "controlled";
    authState.user = SAMPLE_STATS;

    seedClientCache("/api/goals", [
      {
        id: 1,
        title: "Existing Goal",
        description: "",
        targetWeeks: 4,
        targetDate: null,
        effortLevel: "NORMAL",
        status: "ACTIVE",
        color: "EMERALD",
        quests: [],
      },
    ]);
    seedClientCache("/api/quests", [{ id: 10, title: "Existing Quest" }]);
    seedClientCache("/api/quests?all=true", [
      {
        id: 10,
        title: "Existing Quest",
        status: "PENDING",
        xpReward: 50,
        sylphReward: 10,
        requiredMinutes: 30,
        scheduledFor: "2026-12-03",
        difficulty: "NORMAL",
        goal: null,
      },
    ]);
    seedClientCache("dashboard_bootstrap:42", { quests: [] }, { url: "/api/dashboard/bootstrap" });
    seedClientCache("/api/dashboard/bootstrap", { quests: [] });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      if (url === "/api/goals" && method === "POST") {
        return new Response(JSON.stringify({ id: 2, title: "New Goal" }), { status: 201 });
      }
      if (url === "/api/goals" && method === "GET") {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url === "/api/quests" && method === "POST") {
        return new Response(
          JSON.stringify({
            error: "REST_DAY_ALLOCATION_PROHIBITED",
            message: "Quests cannot be scheduled on designated rest days.",
          }),
          { status: 400 }
        );
      }
      if (url === "/api/quests/10" && method === "PATCH") {
        return new Response(JSON.stringify({ quest: { id: 10, status: "COMPLETED" } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // 1. GoalsTab invalidation on create
    const { unmount } = render(React.createElement(GoalsTab));
    await screen.findByText("Existing Goal");
    fireEvent.click(screen.getByRole("button", { name: /NEW OBJECTIVE/i }));
    fireEvent.change(
      screen.getByPlaceholderText(/Master CAIE AS Pure Maths/i),
      { target: { value: "Physics Mastery" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /COMMIT OBJECTIVE/i }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([u, opts]) => String(u) === "/api/goals" && opts?.method === "POST"
        )
      ).toBe(true);
    });
    expect(readCachedJSON("/api/quests")).toBeNull();
    expect(readCachedJSON("/api/quests?all=true")).toBeNull();
    expect(readCachedJSON("/api/dashboard/bootstrap")).toBeNull();
    expect(
      readCachedJSON("/api/dashboard/bootstrap", { storageKey: "dashboard_bootstrap:42" })
    ).toBeNull();
    unmount();

    // Re-seed for QuestsTab tests
    seedClientCache("/api/goals", []);
    seedClientCache("/api/quests", [{ id: 10, title: "Existing Quest" }]);
    seedClientCache("/api/quests?all=true", [
      {
        id: 10,
        title: "Existing Quest",
        status: "PENDING",
        xpReward: 50,
        sylphReward: 10,
        requiredMinutes: 30,
        scheduledFor: "2026-12-03",
        difficulty: "NORMAL",
        goal: null,
      },
    ]);
    seedClientCache("/api/dashboard/bootstrap", { quests: [] });

    // 2. QuestsTab optimistic create rollback on 400 refusal + complete_quest invalidation & refreshStats
    render(React.createElement(QuestsTab));
    await screen.findByText("Existing Quest");

    fireEvent.click(screen.getByRole("button", { name: /NEW QUEST/i }));
    fireEvent.change(screen.getByPlaceholderText(/Physics P1 Past Paper/i), {
      target: { value: "Rest Day Quest" },
    });
    fireEvent.click(screen.getByRole("button", { name: /DISPATCH QUEST/i }));

    await screen.findByText(/Quests cannot be scheduled on designated rest days/i);
    // Rolled back from both UI and cache (allow Framer Motion exit animation to settle)
    await waitFor(() => {
      expect(screen.queryByText("Rest Day Quest")).not.toBeInTheDocument();
    });
    expect(readCachedJSON<Array<{ title: string }>>("/api/quests?all=true")).toHaveLength(1);

    // Close modal and complete quest -> invalidates + calls refreshStats (server-authoritative XP)
    fireEvent.click(screen.getByRole("button", { name: "Complete Quest" }));
    await waitFor(() => {
      expect(authState.refreshStats).toHaveBeenCalled();
    });
    expect(readCachedJSON("/api/quests")).toBeNull();
    expect(readCachedJSON("/api/dashboard/bootstrap")).toBeNull();
  });

  it("redirects /quests on the server via next/navigation redirect", () => {
    QuestsPage();
    expect(navMocks.redirect).toHaveBeenCalledWith("/goals?tab=quests");
  });

  it("gates ShopScreen /api/shop fetch on !authLoading && user.id (never using shop:data:0)", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/pixel-creations")) {
        return new Response(JSON.stringify({ creations: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ catalog: [], inventory: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // While auth is loading and user is null -> must NOT fetch /api/shop
    authState.mode = "controlled";
    authState.user = null;
    authState.isLoading = true;

    const { rerender } = render(React.createElement(ShopScreen));
    await act(async () => {
      await Promise.resolve();
    });
    const shopCallsBefore = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/api/shop")
    );
    expect(shopCallsBefore).toHaveLength(0);
    expect(readCachedJSON("/api/shop", { storageKey: "shop:data:0" })).toBeNull();

    // Once user resolves -> single fetch under shop:data:77
    authState.user = { ...SAMPLE_STATS, id: 77 };
    authState.isLoading = false;
    rerender(React.createElement(ShopScreen));

    await waitFor(() => {
      const shopCallsAfter = fetchMock.mock.calls.filter(([u]) =>
        String(u).includes("/api/shop")
      );
      expect(shopCallsAfter).toHaveLength(1);
    });
    expect(readCachedJSON("/api/shop", { storageKey: "shop:data:77" })).toEqual({
      catalog: [],
      inventory: [],
    });
    expect(readCachedJSON("/api/shop", { storageKey: "shop:data:0" })).toBeNull();
  });

  it("scopes rankings cache key by user.id and invalidates /api/user/rankings on achievement claim", async () => {
    authState.mode = "controlled";
    authState.user = { ...SAMPLE_STATS, id: 55 };

    const readyAchievement = {
      ...ACHIEVEMENTS_CATALOG[0],
      currentProgress: ACHIEVEMENTS_CATALOG[0].target,
      isClaimed: false,
    };

    const rankingsPayload = {
      global: [
        {
          id: 55,
          username: "scholar55",
          name: "Scholar 55",
          hunterRank: "C",
          level: 12,
          totalStudyMinutes: 240,
          studyHours: 4,
          streakDays: 3,
          questsCompleted: 5,
          isCurrentUser: true,
          rank: 1,
          friendRank: 1,
        },
      ],
      friends: [],
      currentUserRank: 1,
      totalPlayers: 1,
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/user/rankings")) {
        return new Response(JSON.stringify(rankingsPayload), { status: 200 });
      }
      if (url.includes("/api/achievements") && init?.method === "POST") {
        return new Response(
          JSON.stringify({ success: true, user: { id: 55, sylph: 999 } }),
          { status: 200 }
        );
      }
      if (url.includes("/api/achievements")) {
        return new Response(
          JSON.stringify({
            achievements: [{ ...readyAchievement, isClaimed: false }],
            retiredClaimedCount: 0,
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(React.createElement(RankingsSettingsScreen));
    await screen.findByText("Scholar 55");
    expect(
      readCachedJSON("/api/user/rankings?sortBy=level", {
        storageKey: "rankings:55:level",
      })
    ).toEqual(rankingsPayload);
    unmount();

    render(React.createElement(AchievementsSettingsScreen));
    const claimBtn = await screen.findByRole("button", {
      name: `Claim ${readyAchievement.title}`,
    });
    fireEvent.click(claimBtn);

    await waitFor(() => {
      expect(authState.mutateUser).toHaveBeenCalled();
    });
    expect(
      readCachedJSON("/api/user/rankings?sortBy=level", {
        storageKey: "rankings:55:level",
      })
    ).toBeNull();
  });
});
