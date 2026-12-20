/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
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
import { useObjectivesBoard } from "@/app/goals/board/useObjectivesBoard";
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
        React.createElement(Sidebar),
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

  it("invalidates goal/quest/bootstrap caches on goal create and rolls back an optimistic quest on server refusal", async () => {
    authState.mode = "controlled";
    authState.user = SAMPLE_STATS;

    const existingQuest = {
      id: 10,
      title: "Existing Quest",
      status: "PENDING",
      xpReward: 50,
      sylphReward: 10,
      requiredMinutes: 30,
      scheduledFor: "2026-12-03",
      difficulty: "NORMAL",
      goal: null,
    };
    const seedAll = () => {
      seedClientCache("/api/quests", [{ id: 10, title: "Existing Quest" }]);
      seedClientCache("/api/quests?all=true", [existingQuest]);
      seedClientCache("dashboard_bootstrap:42", { quests: [] }, { url: "/api/dashboard/bootstrap" });
      seedClientCache("/api/dashboard/bootstrap", { quests: [] });
    };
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
    seedAll();

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || "GET";
      if (url === "/api/goals" && method === "POST") {
        return new Response(JSON.stringify({ id: 2, title: "New Goal" }), { status: 201 });
      }
      if (url === "/api/goals" && method === "GET") {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url === "/api/quests?all=true" && method === "GET") {
        return new Response(JSON.stringify([existingQuest]), { status: 200 });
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
    const callIndex = (url: string, method: string) =>
      fetchMock.mock.calls.findIndex(([u, o]) => String(u) === url && (o?.method || "GET") === method);
    const lastCallIndex = (url: string, method: string) =>
      fetchMock.mock.calls.reduce(
        (found, [u, o], i) => (String(u) === url && (o?.method || "GET") === method ? i : found),
        -1
      );

    // Seeded caches are fresh, so the first load must not hit the network for goals or quests.
    const { result, unmount } = renderHook(() => useObjectivesBoard());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.goals.some((g) => g.title === "Existing Goal")).toBe(true);
    expect(callIndex("/api/goals", "GET")).toBe(-1);
    expect(callIndex("/api/quests?all=true", "GET")).toBe(-1);

    // 1. Goal create invalidates the goal/quest/bootstrap cache keys
    let created: Awaited<ReturnType<typeof result.current.createGoal>> | undefined;
    await act(async () => {
      created = await result.current.createGoal({
        title: "Physics Mastery",
        description: "",
        targetDate: null,
        effortLevel: "NORMAL",
        color: "EMERALD",
      });
    });
    expect(created?.ok).toBe(true);
    expect(callIndex("/api/goals", "POST")).toBeGreaterThan(-1);
    // The last write to finish refetches fresh goals and quests, replacing the invalidated entries.
    await waitFor(() => {
      expect(lastCallIndex("/api/quests?all=true", "GET")).toBeGreaterThan(callIndex("/api/goals", "POST"));
    });
    expect(readCachedJSON("/api/quests")).toBeNull();
    expect(readCachedJSON("/api/dashboard/bootstrap")).toBeNull();
    expect(
      readCachedJSON("/api/dashboard/bootstrap", { storageKey: "dashboard_bootstrap:42" })
    ).toBeNull();
    unmount();

    // Re-seed for the quest tests
    seedClientCache("/api/goals", []);
    seedAll();
    fetchMock.mockClear();

    // 2. Optimistic quest create rolls back on a 400 refusal
    const second = renderHook(() => useObjectivesBoard());
    await waitFor(() => expect(second.result.current.status).toBe("ready"));
    expect(second.result.current.standalone.some((q) => q.title === "Existing Quest")).toBe(true);

    let refusal: Awaited<ReturnType<typeof second.result.current.createQuest>> | undefined;
    let pending!: Promise<unknown>;
    act(() => {
      pending = second.result.current
        .createQuest({
          title: "Rest Day Quest",
          description: "",
          minutes: 45,
          difficulty: "NORMAL",
          scheduledFor: "2026-12-06",
          goalId: null,
        })
        .then((r) => {
          refusal = r;
        });
    });
    // Visible optimistically before the server answers
    expect(second.result.current.standalone.some((q) => q.title === "Rest Day Quest")).toBe(true);
    await act(async () => {
      await pending;
    });
    expect(refusal?.ok).toBe(false);
    expect(refusal && !refusal.ok ? refusal.message : "").toMatch(/rest day/i);
    // Rolled back from both state and cache
    await waitFor(() => {
      expect(second.result.current.standalone.some((q) => q.title === "Rest Day Quest")).toBe(false);
    });
    await waitFor(() => {
      expect(readCachedJSON<Array<{ title: string }>>("/api/quests?all=true")).toHaveLength(1);
    });
    expect(
      readCachedJSON<Array<{ title: string }>>("/api/quests?all=true")?.some(
        (q) => q.title === "Rest Day Quest"
      )
    ).toBe(false);

    // 3. Completing a quest invalidates caches and calls refreshStats (server-authoritative XP)
    seedClientCache("/api/quests", [{ id: 10, title: "Existing Quest" }]);
    seedClientCache("/api/dashboard/bootstrap", { quests: [] });
    let completion: Awaited<ReturnType<typeof second.result.current.completeQuest>> | undefined;
    await act(async () => {
      completion = await second.result.current.completeQuest(10);
    });
    expect(completion?.ok).toBe(true);
    await waitFor(() => {
      expect(authState.refreshStats).toHaveBeenCalled();
    });
    expect(callIndex("/api/quests/10", "PATCH")).toBeGreaterThan(-1);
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
    await screen.findByRole("listitem", { name: /Scholar 55/ });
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
