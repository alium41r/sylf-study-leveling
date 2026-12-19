import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AchievementsSettingsScreen } from "@/app/settings/achievements/components/AchievementsSettingsScreen";
import {
  ACHIEVEMENTS_CATALOG,
  type EnrichedAchievement,
} from "@/lib/achievements-catalog";

const auth = vi.hoisted(() => ({
  mutateUser: vi.fn(),
  user: { id: 1, level: 9, characterConfig: { outfit: "form_deadpool" } },
}));
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("@/app/components/BackToSettings", () => ({
  default: () => <button>Back to System Hub</button>,
}));
vi.mock("@/lib/client-data-cache", () => ({ invalidateClientCaches: vi.fn() }));

const milestone = (
  id: string,
  currentProgress: number,
  isClaimed = false
): EnrichedAchievement => ({
  ...ACHIEVEMENTS_CATALOG.find((entry) => entry.id === id)!,
  currentProgress,
  isClaimed,
});
const response = (achievements: EnrichedAchievement[]) =>
  new Response(JSON.stringify({ achievements, retiredClaimedCount: 0 }));
beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Achievements medallions", () => {
  it("refreshes eligibility after an XP claim and preserves the user's character configuration", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response([milestone("study_first_session", 1), milestone("rank_d", 9)])
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            user: { id: 1, level: 10, hunterRank: "D" },
          })
        )
      )
      .mockResolvedValueOnce(
        response([
          milestone("study_first_session", 1, true),
          milestone("rank_d", 10),
        ])
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<AchievementsSettingsScreen />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Claim First Session" })
    );
    await screen.findByRole("button", { name: "Claim Reach D-Rank" });
    expect(
      screen.queryByRole("button", { name: "Claim First Session" })
    ).not.toBeInTheDocument();
    expect(auth.mutateUser).toHaveBeenCalledWith({
      ...auth.user,
      level: 10,
      hunterRank: "D",
    });
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/achievements", {
      cache: "no-store",
    });
    expect(screen.getByRole("status")).toHaveTextContent("claimed");
  });

  it("filters milestones by category and search", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          response([
            milestone("study_first_session", 1),
            milestone("rank_d", 9),
          ])
        )
    );
    render(<AchievementsSettingsScreen />);
    const grid = await screen.findByRole("list", { name: "Achievements" });
    expect(within(grid).getByRole("button", { name: /First Session/ })).toBeVisible();
    const rail = screen.getByRole("group", { name: "Category" });
    fireEvent.click(within(rail).getByRole("button", { name: /Rank/ }));
    expect(
      within(grid).queryByRole("button", { name: /First Session/ })
    ).not.toBeInTheDocument();
    expect(within(grid).getByRole("button", { name: /Reach D-Rank/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Search achievements" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search achievements" }),
      { target: { value: "missing" } }
    );
    expect(screen.getByRole("heading", { name: "No matches" })).toBeVisible();
  });

  it("shows 18 medallions at a time and resets when filtering", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response(ACHIEVEMENTS_CATALOG.map((entry) => ({ ...entry, currentProgress: 0, isClaimed: false }))))
    );
    render(<AchievementsSettingsScreen />);
    const grid = await screen.findByRole("list", { name: "Achievements" });
    expect(within(grid).getAllByRole("button")).toHaveLength(18);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(within(grid).getAllByRole("button")).toHaveLength(Math.min(36, ACHIEVEMENTS_CATALOG.length));
    fireEvent.click(
      within(screen.getByRole("group", { name: "Category" })).getByRole("button", { name: /Rank/ })
    );
    expect(within(grid).getAllByRole("button").length).toBeLessThanOrEqual(18);
  });

  it("claims all ready milestones one after another and stops on the first failure", async () => {
    const posts: string[] = [];
    let release: (value: Response) => void = () => {};
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)).achievementId);
        if (posts.length === 1)
          return new Response(JSON.stringify({ success: true }));
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      }
      return response([
        milestone("study_first_session", 1),
        milestone("rank_d", 10),
      ]);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<AchievementsSettingsScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Claim all 2" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(
      screen.getByRole("button", { name: "Claim Reach D-Rank" })
    ).toBeDisabled();
    expect(posts).toHaveLength(2);
    release(
      new Response(JSON.stringify({ error: "Already claimed." }), { status: 409 })
    );
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Already claimed.")
    );
  });

  it("allows a failed register to be retried without treating it as zero progress", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("unavailable", { status: 500 }))
        .mockResolvedValueOnce(response([milestone("study_first_session", 1)]))
    );
    render(<AchievementsSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded")
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("button", { name: "Claim First Session" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
